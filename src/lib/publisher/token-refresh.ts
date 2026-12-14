/**
 * Long-lived social token refresh sweep.
 *
 * Instagram Business tokens expire after ~60 days. Every worker boot (and every
 * 6 hours after that) this sweep finds active accounts whose token expires
 * within 7 days and renews them through the Meta Graph API:
 *
 *   GET /{ig-user-id}/refresh_access_token?grant_type=ig_refresh_token
 *
 * The renewed token is re-encrypted with AES-256-GCM before it is written back.
 * Seeded demo accounts (`seed-only:...`) are never sent anywhere, and a single
 * failing account never aborts the sweep.
 */
import { prisma } from "@/lib/prisma";
import {
  decryptAccessToken,
  encryptAccessToken,
  isDemoAccessToken,
} from "@/lib/crypto/tokens";

const GRAPH_VERSION = "v21.0";
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;
const REFRESH_WINDOW_DAYS = 7;
const DEFAULT_EXPIRES_IN_SECONDS = 60 * 24 * 60 * 60;

export type TokenRefreshOutcome =
  | "REFRESHED"
  | "SKIPPED_DEMO"
  | "SKIPPED_UNSUPPORTED"
  | "SKIPPED_INCOMPLETE"
  | "ERROR";

export type TokenRefreshResult = {
  accountId: string;
  clientId: string;
  platform: string;
  accountName: string;
  outcome: TokenRefreshOutcome;
  expiresAt?: string;
  error?: string;
};

export type TokenRefreshSweepResult = {
  scanned: number;
  refreshed: number;
  skipped: number;
  failed: number;
  results: TokenRefreshResult[];
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Kesalahan tidak diketahui";
}

async function refreshInstagramToken(input: {
  igUserId: string;
  accessToken: string;
}): Promise<{ accessToken: string; expiresInSeconds: number }> {
  const url = new URL(`${GRAPH_BASE}/${encodeURIComponent(input.igUserId)}/refresh_access_token`);
  url.searchParams.set("grant_type", "ig_refresh_token");
  url.searchParams.set("access_token", input.accessToken);

  const response = await fetch(url, {
    method: "GET",
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });

  const body = (await response.json().catch(() => null)) as
    | {
        access_token?: string;
        expires_in?: number;
        error?: { message?: string };
      }
    | null;

  if (!response.ok || !body?.access_token) {
    throw new Error(
      body?.error?.message ?? `Meta Graph API membalas ${response.status}`,
    );
  }

  const expiresInSeconds =
    typeof body.expires_in === "number" && body.expires_in > 0
      ? body.expires_in
      : DEFAULT_EXPIRES_IN_SECONDS;

  return { accessToken: body.access_token, expiresInSeconds };
}

/**
 * Refreshes tokens expiring within 7 days. Safe to call repeatedly: an account
 * whose token was renewed no longer matches the window.
 */
export async function runTokenRefreshSweep(
  limit = 25,
): Promise<TokenRefreshSweepResult> {
  const cutoff = new Date(
    Date.now() + REFRESH_WINDOW_DAYS * 24 * 60 * 60 * 1_000,
  );

  const accounts = await prisma.socialAccount.findMany({
    where: {
      isActive: true,
      tokenExpiresAt: { not: null, lte: cutoff },
    },
    orderBy: { tokenExpiresAt: "asc" },
    take: Math.min(100, Math.max(1, limit)),
    select: {
      id: true,
      clientId: true,
      platform: true,
      accountName: true,
      platformAccountId: true,
      encryptedAccessToken: true,
      tokenExpiresAt: true,
    },
  });

  const results: TokenRefreshResult[] = [];

  for (const account of accounts) {
    const base = {
      accountId: account.id,
      clientId: account.clientId,
      platform: account.platform,
      accountName: account.accountName,
    };

    if (isDemoAccessToken(account.encryptedAccessToken)) {
      results.push({ ...base, outcome: "SKIPPED_DEMO" });
      continue;
    }

    if (account.platform !== "INSTAGRAM") {
      results.push({ ...base, outcome: "SKIPPED_UNSUPPORTED" });
      continue;
    }

    if (!account.platformAccountId) {
      results.push({
        ...base,
        outcome: "SKIPPED_INCOMPLETE",
        error: "platformAccountId kosong",
      });
      continue;
    }

    try {
      const currentToken = decryptAccessToken(account.encryptedAccessToken);
      const refreshed = await refreshInstagramToken({
        igUserId: account.platformAccountId,
        accessToken: currentToken,
      });

      const expiresAt = new Date(
        Date.now() + refreshed.expiresInSeconds * 1_000,
      );

      const updated = await prisma.socialAccount.updateMany({
        where: { id: account.id, clientId: account.clientId },
        data: {
          encryptedAccessToken: encryptAccessToken(refreshed.accessToken),
          tokenExpiresAt: expiresAt,
          lastSyncedAt: new Date(),
        },
      });

      if (updated.count !== 1) {
        throw new Error("Akun sosial hilang saat menyimpan token baru");
      }

      results.push({
        ...base,
        outcome: "REFRESHED",
        expiresAt: expiresAt.toISOString(),
      });
    } catch (error) {
      results.push({
        ...base,
        outcome: "ERROR",
        error: errorMessage(error).slice(0, 500),
      });
    }
  }

  const count = (outcome: TokenRefreshOutcome) =>
    results.filter((result) => result.outcome === outcome).length;

  return {
    scanned: accounts.length,
    refreshed: count("REFRESHED"),
    skipped: results.length - count("ERROR") - count("REFRESHED"),
    failed: count("ERROR"),
    results,
  };
}
