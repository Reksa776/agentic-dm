/**
 * Client-side view of the API shapes from Tahap 2.
 *
 * Prisma `Json` columns are normalised here so the UI never has to guess
 * whether a value is an array, a JSON string, or null.
 */

export type CampaignFormat =
  | "IG_CAROUSEL"
  | "SINGLE_POST"
  | "TIKTOK_REELS_SCRIPT";

export type CampaignStatus =
  | "QUEUED"
  | "RESEARCHING"
  | "GENERATING"
  | "QA_REVIEW"
  | "READY"
  | "APPROVED"
  | "SCHEDULED"
  | "PUBLISHED"
  | "FAILED";

export const PIPELINE_POLL_STATUSES: CampaignStatus[] = [
  "QUEUED",
  "RESEARCHING",
  "GENERATING",
  "QA_REVIEW",
];

/** Manual edits are rejected by the API while the pipeline is working. */
export const EDIT_BLOCKING_STATUSES: CampaignStatus[] = [
  "QUEUED",
  "RESEARCHING",
  "GENERATING",
];

export function isPipelinePolling(status: CampaignStatus): boolean {
  return PIPELINE_POLL_STATUSES.includes(status);
}

export function isEditBlocked(status: CampaignStatus): boolean {
  return EDIT_BLOCKING_STATUSES.includes(status);
}

export type AgentLogType = "INFO" | "SUCCESS" | "WARN" | "WARNING" | "ERROR";

export type AgentLog = {
  at: string;
  agent: string;
  type: AgentLogType;
  message: string;
  meta?: Record<string, unknown>;
};

export type Product = {
  name: string;
  description: string;
  priceIdr?: number;
  isHero: boolean;
};

export type ClientSummary = {
  id: string;
  slug: string;
  name: string;
  industry: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  fontFamily: string;
  timezone: string;
  createdAt: string;
  updatedAt: string;
  _count: {
    campaigns: number;
    socialAccounts: number;
    winningPatterns: number;
  };
};

export type SocialAccount = {
  id: string;
  platform: "INSTAGRAM" | "TIKTOK" | "LINKEDIN";
  accountName: string;
  platformAccountId: string | null;
  isActive: boolean;
  tokenExpiresAt: string | null;
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type WinningPattern = {
  id: string;
  patternSummary: string;
  metricHighlight: string;
  sourceCampaignId: string | null;
  createdAt: string;
};

export type ClientDetail = ClientSummary & {
  toneOfVoice: string;
  targetAudience: string;
  bannedWords: string[];
  products: Product[];
  socialAccounts: SocialAccount[];
  winningPatterns: WinningPattern[];
};

export type CampaignSlide = {
  id: string;
  campaignId: string;
  slideNumber: number;
  headline: string;
  bodyText: string;
  visualPrompt: string;
  rawBackgroundUrl: string | null;
  finalRenderedUrl: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CampaignSummary = {
  id: string;
  clientId: string;
  briefPrompt: string;
  format: CampaignFormat;
  status: CampaignStatus;
  scheduledAt: string | null;
  publishedAt: string | null;
  caption: string | null;
  hashtags: string[] | null;
  qaScore: number | null;
  qaRevisionCount: number;
  externalPostId: string | null;
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
  _count: { slides: number };
};

export type CampaignDetail = Omit<CampaignSummary, "_count"> & {
  researchData: Record<string, unknown> | null;
  agentLogs: AgentLog[];
  slides: CampaignSlide[];
};

// ---------------------------------------------------------------------------
// Json normalisation
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseJsonArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function parseJsonRecord(value: unknown): Record<string, unknown> | null {
  if (isRecord(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return isRecord(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function normalizeStringArray(value: unknown): string[] {
  return parseJsonArray(value).filter(
    (item): item is string => typeof item === "string" && item.trim().length > 0,
  );
}

export function normalizeProducts(value: unknown): Product[] {
  return parseJsonArray(value).flatMap((item) => {
    if (!isRecord(item)) return [];
    const name = typeof item.name === "string" ? item.name.trim() : "";
    if (!name) return [];
    return [
      {
        name,
        description:
          typeof item.description === "string" ? item.description : "",
        ...(typeof item.priceIdr === "number"
          ? { priceIdr: item.priceIdr }
          : {}),
        isHero: item.isHero === true,
      },
    ];
  });
}

export function normalizeAgentLogs(value: unknown): AgentLog[] {
  return parseJsonArray(value).flatMap((item) => {
    if (!isRecord(item) || typeof item.message !== "string") return [];
    const type = item.type;
    return [
      {
        at: typeof item.at === "string" ? item.at : new Date().toISOString(),
        agent: typeof item.agent === "string" ? item.agent : "ORCHESTRATOR",
        type:
          type === "SUCCESS" ||
          type === "WARN" ||
          type === "WARNING" ||
          type === "ERROR"
            ? type
            : "INFO",
        message: item.message,
        ...(isRecord(item.meta) ? { meta: item.meta } : {}),
      },
    ];
  });
}

export function normalizeClientSummary(raw: unknown): ClientSummary | null {
  if (!isRecord(raw) || typeof raw.id !== "string") return null;
  const counts = isRecord(raw._count) ? raw._count : {};
  return {
    id: raw.id,
    slug: typeof raw.slug === "string" ? raw.slug : raw.id,
    name: typeof raw.name === "string" ? raw.name : "Tanpa nama",
    industry: typeof raw.industry === "string" ? raw.industry : "",
    logoUrl: typeof raw.logoUrl === "string" ? raw.logoUrl : null,
    primaryColor:
      typeof raw.primaryColor === "string" ? raw.primaryColor : "#111111",
    secondaryColor:
      typeof raw.secondaryColor === "string" ? raw.secondaryColor : "#F5F5F5",
    fontFamily: typeof raw.fontFamily === "string" ? raw.fontFamily : "Inter",
    timezone:
      typeof raw.timezone === "string" ? raw.timezone : "Asia/Jakarta",
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
    _count: {
      campaigns: countOf(counts.campaigns),
      socialAccounts: countOf(counts.socialAccounts),
      winningPatterns: countOf(counts.winningPatterns),
    },
  };
}

export function normalizeClientDetail(raw: unknown): ClientDetail | null {
  const summary = normalizeClientSummary(raw);
  if (!summary || !isRecord(raw)) return null;

  return {
    ...summary,
    toneOfVoice: typeof raw.toneOfVoice === "string" ? raw.toneOfVoice : "",
    targetAudience:
      typeof raw.targetAudience === "string" ? raw.targetAudience : "",
    bannedWords: normalizeStringArray(raw.bannedWords),
    products: normalizeProducts(raw.products),
    socialAccounts: parseJsonArray(raw.socialAccounts).flatMap((item) => {
      if (!isRecord(item) || typeof item.id !== "string") return [];
      return [
        {
          id: item.id,
          platform:
            item.platform === "TIKTOK" || item.platform === "LINKEDIN"
              ? item.platform
              : "INSTAGRAM",
          accountName:
            typeof item.accountName === "string" ? item.accountName : "",
          platformAccountId:
            typeof item.platformAccountId === "string"
              ? item.platformAccountId
              : null,
          isActive: item.isActive === true,
          tokenExpiresAt:
            typeof item.tokenExpiresAt === "string"
              ? item.tokenExpiresAt
              : null,
          lastSyncedAt:
            typeof item.lastSyncedAt === "string" ? item.lastSyncedAt : null,
          createdAt: typeof item.createdAt === "string" ? item.createdAt : "",
          updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : "",
        },
      ];
    }),
    winningPatterns: parseJsonArray(raw.winningPatterns).flatMap((item) => {
      if (!isRecord(item) || typeof item.id !== "string") return [];
      return [
        {
          id: item.id,
          patternSummary:
            typeof item.patternSummary === "string" ? item.patternSummary : "",
          metricHighlight:
            typeof item.metricHighlight === "string"
              ? item.metricHighlight
              : "",
          sourceCampaignId:
            typeof item.sourceCampaignId === "string"
              ? item.sourceCampaignId
              : null,
          createdAt: typeof item.createdAt === "string" ? item.createdAt : "",
        },
      ];
    }),
  };
}

export function normalizeCampaignSummary(raw: unknown): CampaignSummary | null {
  if (!isRecord(raw) || typeof raw.id !== "string") return null;
  const counts = isRecord(raw._count) ? raw._count : {};
  return {
    id: raw.id,
    clientId: typeof raw.clientId === "string" ? raw.clientId : "",
    briefPrompt: typeof raw.briefPrompt === "string" ? raw.briefPrompt : "",
    format: normalizeFormat(raw.format),
    status: normalizeStatus(raw.status),
    scheduledAt: typeof raw.scheduledAt === "string" ? raw.scheduledAt : null,
    publishedAt: typeof raw.publishedAt === "string" ? raw.publishedAt : null,
    caption: typeof raw.caption === "string" ? raw.caption : null,
    hashtags:
      raw.hashtags === null || raw.hashtags === undefined
        ? null
        : normalizeStringArray(raw.hashtags),
    qaScore: typeof raw.qaScore === "number" ? raw.qaScore : null,
    qaRevisionCount: countOf(raw.qaRevisionCount),
    externalPostId:
      typeof raw.externalPostId === "string" ? raw.externalPostId : null,
    failureReason:
      typeof raw.failureReason === "string" ? raw.failureReason : null,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
    _count: { slides: countOf(counts.slides) },
  };
}

export function normalizeCampaignDetail(raw: unknown): CampaignDetail | null {
  const summary = normalizeCampaignSummary(raw);
  if (!summary || !isRecord(raw)) return null;
  const { _count: _ignored, ...rest } = summary;

  return {
    ...rest,
    researchData: parseJsonRecord(raw.researchData),
    agentLogs: normalizeAgentLogs(raw.agentLogs),
    slides: parseJsonArray(raw.slides)
      .flatMap((item) => (normalizeSlide(item) ? [normalizeSlide(item)!] : []))
      .sort((a, b) => a.slideNumber - b.slideNumber),
  };
}

export function normalizeSlide(raw: unknown): CampaignSlide | null {
  if (!isRecord(raw) || typeof raw.id !== "string") return null;
  return {
    id: raw.id,
    campaignId: typeof raw.campaignId === "string" ? raw.campaignId : "",
    slideNumber: countOf(raw.slideNumber),
    headline: typeof raw.headline === "string" ? raw.headline : "",
    bodyText: typeof raw.bodyText === "string" ? raw.bodyText : "",
    visualPrompt: typeof raw.visualPrompt === "string" ? raw.visualPrompt : "",
    rawBackgroundUrl:
      typeof raw.rawBackgroundUrl === "string" ? raw.rawBackgroundUrl : null,
    finalRenderedUrl:
      typeof raw.finalRenderedUrl === "string" ? raw.finalRenderedUrl : null,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
  };
}

function countOf(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function normalizeFormat(value: unknown): CampaignFormat {
  return value === "SINGLE_POST" || value === "TIKTOK_REELS_SCRIPT"
    ? value
    : "IG_CAROUSEL";
}

function normalizeStatus(value: unknown): CampaignStatus {
  const statuses: CampaignStatus[] = [
    "QUEUED",
    "RESEARCHING",
    "GENERATING",
    "QA_REVIEW",
    "READY",
    "APPROVED",
    "SCHEDULED",
    "PUBLISHED",
    "FAILED",
  ];
  return statuses.find((status) => status === value) ?? "QUEUED";
}
