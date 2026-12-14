/**
 * Liveness/readiness probe for Nginx, PM2, and uptime monitoring.
 *
 * Returns 200 while MySQL answers `SELECT 1` (Redis/renders problems downgrade
 * the payload to "degraded"), and 503 when the database is unreachable. The
 * response only contains statuses and latencies — never a secret, token, or
 * connection string.
 */
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkRedisStatus } from "@/lib/rate-limit";

type CheckStatus = {
  status: "up" | "down";
  latencyMs: number;
  error?: string;
};

async function checkDatabase(): Promise<CheckStatus> {
  const started = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { status: "up", latencyMs: Date.now() - started };
  } catch {
    return {
      status: "down",
      latencyMs: Date.now() - started,
      error: "Database tidak dapat dijangkau",
    };
  }
}

async function checkRenderDirectory(): Promise<{
  status: "writable" | "unwritable";
  path: string;
  error?: string;
}> {
  const relative = path.posix.join("public", "renders");
  const directory = path.join(process.cwd(), "public", "renders");
  const probe = path.join(directory, `.health-${randomUUID()}`);

  try {
    await mkdir(directory, { recursive: true });
    await writeFile(probe, "ok", "utf8");
    await unlink(probe);
    return { status: "writable", path: relative };
  } catch {
    return {
      status: "unwritable",
      path: relative,
      error: "Direktori render tidak dapat ditulis",
    };
  }
}

export async function GET(): Promise<Response> {
  await connection();

  const [database, redis, renders] = await Promise.all([
    checkDatabase(),
    checkRedisStatus(),
    checkRenderDirectory(),
  ]);

  const healthy = database.status === "up";
  const degraded = redis.status !== "connected" || renders.status !== "writable";

  return Response.json(
    {
      status: healthy ? (degraded ? "degraded" : "ok") : "unavailable",
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      version: process.env.npm_package_version ?? "unknown",
      checks: {
        database,
        redis,
        renders,
      },
    },
    {
      status: healthy ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
