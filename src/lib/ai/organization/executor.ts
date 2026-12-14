/**
 * Execution bridge: ACC CEO → Studio Lab.
 *
 * Called once when the CEO approves an `AgencySprint`. For every sprint that
 * contains social deliverables it turns the final room output (strategy →
 * brief/script → copywriter) into a `Campaign` with 3–5 `CampaignSlide` rows,
 * renders the PNGs immediately, and links the campaign back to the sprint.
 * An E-Commerce-only sprint has no social deliverable, so it is closed by
 * marking its deliverables APPROVED instead.
 *
 * The bridge is idempotent: a sprint that already has a `linkedCampaignId`, or
 * is already COMPLETED, never produces a second campaign.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { renderCampaignSlides } from "@/lib/renderer";
import { agentLog, appendAgentLogs } from "../agent-log";
import { pickProduct } from "../brand-rules";
import type { ClientContext } from "../context";
import { loadClientContext } from "../context";
import { SCOPE_LABEL } from "./roster";
import {
  DepartmentStatesSchema,
  ManagerReportSchema,
  type Deliverable,
  type DepartmentStates,
  type ManagerReport,
  type RoomState,
} from "./schemas";

const ECOMMERCE_ROOM_IDS = [
  "seller_optimization",
  "promo",
  "ads",
  "ecom_analytics",
] as const;

const MAX_SLIDES = 5;
const MIN_SLIDES = 3;

export type SprintExecutionResult = {
  ok: boolean;
  sprintId: string;
  clientId: string;
  status: string;
  linkedCampaignId: string | null;
  campaignCreated: boolean;
  slidesRendered: number;
  renderFailures: number;
  idempotent: boolean;
  error?: string;
};

type SlidePlan = {
  headline: string;
  bodyText: string;
  visualPrompt: string;
};

export type BridgeContent = {
  title: string;
  caption: string;
  hashtags: string[];
  briefPrompt: string;
  slides: SlidePlan[];
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Kesalahan tidak diketahui";
}

function clip(value: string, max: number): string {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const sliced = text.slice(0, Math.max(1, max - 1));
  const lastSpace = sliced.lastIndexOf(" ");
  const cut = (lastSpace > max * 0.6 ? sliced.slice(0, lastSpace) : sliced)
    .trim()
    .replace(/[,;:.\u2026\s]+$/, "");
  return `${cut}…`;
}

function sentenceCase(value: string): string {
  const text = value.trim();
  if (!text) return text;
  return `${text.charAt(0).toLocaleUpperCase("id-ID")}${text.slice(1)}`;
}

/** Drop a body sentence that only repeats the slide headline. */
function withoutLeadingHeadline(headline: string, body: string): string {
  const title = headline.trim();
  if (!title) return body;

  const lowerBody = body.trim().toLowerCase();
  if (!lowerBody.startsWith(title.toLowerCase())) return body;

  const rest = body
    .trim()
    .slice(title.length)
    .replace(/^[\s—–:;,.-]+/, "")
    .trim();

  if (rest.length < 40) return body;
  return `${rest.charAt(0).toUpperCase()}${rest.slice(1)}`;
}

/** Read a labelled line ("HOOK (0–3 detik): …") out of a deliverable body. */
function lineValue(body: string, prefixes: string[]): string | null {
  for (const rawLine of body.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;

    const upper = line.toUpperCase();
    for (const prefix of prefixes) {
      if (!upper.startsWith(prefix.toUpperCase())) continue;

      const value = line
        .slice(prefix.length)
        .replace(/^\s*\([^)]*\)/, "")
        .replace(/^[\s:–—-]+/, "")
        .replace(/^["“'‘]+|["”'’]+$/g, "")
        // A quoted phrase followed by a dash reads better without its quote.
        .replace(/["”]\s*[—–-]\s*/g, " — ")
        .trim();

      if (value) return value;
    }
  }

  return null;
}

function roomOf(
  states: DepartmentStates,
  teamId: string,
): RoomState | null {
  return states[teamId] ?? null;
}

function deliverableOf(
  room: RoomState | null,
  type: Deliverable["type"],
): Deliverable | null {
  if (!room) return null;
  return (
    room.deliverables.find((item) => item.type === type) ??
    room.deliverables[0] ??
    null
  );
}

function fallbackHashtags(ctx: ClientContext): string[] {
  const brand = ctx.client.name
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .join("");
  return [`#${brand}`, "#BrandStory", "#Rekomendasi"].filter(
    (tag) => tag.length > 1,
  );
}

function extractHashtags(body: string, ctx: ClientContext): string[] {
  const tags = body
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => /^#[\p{L}\p{N}_]+$/u.test(token));

  const unique = Array.from(new Set(tags)).slice(0, 8);
  return unique.length > 0 ? unique : fallbackHashtags(ctx);
}

function stripHashtagLines(body: string): string {
  return body
    .split("\n")
    .filter((line) => !line.trim().startsWith("#") && line.trim() !== "")
    .join("\n");
}

/**
 * Turn the sprint's final division output into campaign copy + slide plan.
 * Every field falls back to the next best grounded source (transcript →
 * deliverable → executive report → CEO directive) so a partially failed sprint
 * still produces a usable campaign.
 */
export function extractBridgeContent(args: {
  states: DepartmentStates;
  report: ManagerReport | null;
  ctx: ClientContext;
  directive: string;
}): BridgeContent {
  const { states, report, ctx, directive } = args;

  const strategyRoom = roomOf(states, "strategy");
  const strategyTranscript =
    strategyRoom?.transcript?.kind === "TRIAD" ? strategyRoom.transcript : null;
  const concept = deliverableOf(strategyRoom, "CONTENT_CONCEPT");

  const title = clip(
    strategyTranscript?.synthesizer.output.finalTitle ??
      concept?.title ??
      report?.executiveSummary ??
      directive,
    110,
  );

  const summary = clip(
    strategyTranscript?.synthesizer.output.finalSummary ??
      concept?.summary ??
      report?.executiveSummary ??
      directive,
    230,
  );

  const briefRoom = roomOf(states, "brief_script");
  const script = deliverableOf(briefRoom, "SCRIPT");

  const hook = sentenceCase(
    clip(
      lineValue(script?.body ?? "", ["HOOK"]) ??
        concept?.summary ??
        summary,
      230,
    ),
  );

  const value = sentenceCase(
    clip(
      lineValue(script?.body ?? "", ["ISI"]) ??
        lineValue(concept?.body ?? "", ["2."]) ??
        summary,
      230,
    ),
  );

  const cta = sentenceCase(
    clip(
      lineValue(script?.body ?? "", ["CTA"]) ??
        `Buka tautan bio untuk detail ${ctx.client.name}.`,
      200,
    ),
  );

  const copyRoom = roomOf(states, "copywriting");
  const captionDeliverable = deliverableOf(copyRoom, "CAPTION");
  const rawCaption = captionDeliverable?.body ?? `${summary}\n\n${cta}`;
  const hashtags = extractHashtags(rawCaption, ctx);
  const caption = clip(stripHashtagLines(rawCaption) || `${summary}\n\n${cta}`, 2_200);

  const product = pickProduct(ctx.client.products, directive);
  const price = product.priceIdr
    ? `Rp${product.priceIdr.toLocaleString("id-ID")}`
    : null;
  const palette = `${ctx.client.primaryColor}/${ctx.client.secondaryColor}`;

  const visual = (kind: string) =>
    [
      `Editorial ${kind} photograph of ${product.name}`,
      "natural window light, calm composition",
      `brand palette ${palette}`,
      "generous negative space for headline copy, no text in image",
    ].join(", ");

  const slides: SlidePlan[] = [
    {
      headline: title,
      bodyText: withoutLeadingHeadline(title, summary),
      visualPrompt: visual("hero product"),
    },
    {
      headline: "Kenapa ini penting",
      bodyText: hook,
      visualPrompt: visual("behind the scenes"),
    },
    {
      headline: "Yang membedakan",
      bodyText: value,
      visualPrompt: visual("close-up detail and texture"),
    },
    {
      headline: "Ambil langkah berikutnya",
      bodyText: clip(
        [cta, price ? `${product.name} — ${price}.` : product.name].join(" "),
        230,
      ),
      visualPrompt: visual("lifestyle in daily use"),
    },
  ];

  // Keep every slide inside the renderer's comfortable copy budget.
  const usable = slides.filter(
    (slide) => slide.headline.trim() && slide.bodyText.trim(),
  );
  const finalSlides = usable.slice(0, MAX_SLIDES);
  while (finalSlides.length < MIN_SLIDES) {
    finalSlides.push({
      headline: `Langkah ${finalSlides.length + 1}`,
      bodyText: summary,
      visualPrompt: visual("editorial"),
    });
  }

  return {
    title,
    caption,
    hashtags,
    briefPrompt: clip(
      [
        `[Agency Sprint] ${directive}`,
        `${SCOPE_LABEL[report?.scope ?? "FULL_AGENCY_SPRINT"]} · kesimpulan tim: ${title} — ${summary}`,
      ].join("\n\n"),
      4_000,
    ),
    slides: finalSlides,
  };
}

function parseStates(raw: Prisma.JsonValue): DepartmentStates {
  const parsed = DepartmentStatesSchema.safeParse(raw);
  return parsed.success ? parsed.data : {};
}

function parseReport(raw: Prisma.JsonValue | null): ManagerReport | null {
  if (raw === null) return null;
  const parsed = ManagerReportSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function executionSummaryDeliverable(args: {
  campaignId: string;
  slides: number;
  rendered: number;
  failures: number;
}): Deliverable {
  return {
    type: "UPLOAD_PLAN",
    title: `Eksekusi Studio Lab — ${args.rendered} slide PNG siap tayang`,
    summary: `ACC CEO diteruskan ke Studio Lab: campaign ${args.campaignId} dibuat otomatis dengan ${args.slides} slide dan ${args.rendered} PNG 1080×1350. Preview WhatsApp dan publish Instagram menunggu aksi Digital Marketer.`,
    body: [
      "EKSEKUSI OTOMATIS DARI ACC CEO",
      `- Campaign: ${args.campaignId}`,
      `- Slide dibuat: ${args.slides}`,
      `- PNG 1080×1350 dirender: ${args.rendered}`,
      args.failures > 0
        ? `- Render gagal: ${args.failures} slide — cek ulang di Studio Lab.`
        : "- Render gagal: tidak ada.",
      "",
      "LANGKAH BERIKUTNYA",
      "1. Buka campaign di Studio Lab untuk memeriksa visual dan caption.",
      "2. Kirim preview ke WhatsApp untuk persetujuan akhir.",
      "3. Publish ke Instagram hanya setelah CEO menekan tombol publish.",
    ].join("\n"),
    metric: "ketepatan jadwal & kelengkapan aset",
  };
}

/**
 * SOCIAL_SPRINT / FULL_AGENCY_SPRINT: create the campaign, render PNGs and
 * close the sprint. Returns the new campaign id.
 */
async function bridgeToStudio(args: {
  sprintId: string;
  clientId: string;
  directive: string;
  states: DepartmentStates;
  report: ManagerReport | null;
}): Promise<{
  campaignId: string;
  slides: number;
  rendered: number;
  failures: number;
}> {
  const { sprintId, clientId, directive } = args;
  const ctx = await loadClientContext(clientId);
  const content = extractBridgeContent({
    states: args.states,
    report: args.report,
    ctx,
    directive,
  });

  const campaign = await prisma.campaign.create({
    data: {
      clientId,
      briefPrompt: content.briefPrompt,
      format: "IG_CAROUSEL",
      status: "READY",
      qaScore: args.report?.readinessScore ?? null,
      caption: content.caption,
      hashtags: content.hashtags as Prisma.InputJsonValue,
      agentLogs: [
        agentLog(
          "ORCHESTRATOR",
          "SUCCESS",
          `Campaign dibuat otomatis dari ACC CEO pada sprint ${sprintId}: ${content.slides.length} slide, QA ${(args.report?.readinessScore ?? 0).toFixed(1)}/10 (skor kesiapan AI Manager).`,
          { sprintId, readinessScore: args.report?.readinessScore ?? null },
        ),
      ] as unknown as Prisma.InputJsonValue,
      slides: {
        create: content.slides.map((slide, index) => ({
          slideNumber: index + 1,
          headline: clip(slide.headline, 180),
          bodyText: slide.bodyText,
          visualPrompt: slide.visualPrompt,
        })),
      },
    },
    select: { id: true },
  });

  // Link immediately so a retry can never create a second campaign.
  const linked = await prisma.agencySprint.updateMany({
    where: { id: sprintId, clientId, status: "APPROVED_EXECUTING" },
    data: { linkedCampaignId: campaign.id },
  });

  if (linked.count !== 1) {
    await prisma.campaign.deleteMany({ where: { id: campaign.id, clientId } });
    throw new Error(
      "Status sprint berubah saat eksekusi; campaign dibatalkan agar tidak ada tautan ganda.",
    );
  }

  const render = await renderCampaignSlides(campaign.id, clientId);
  const rendered = render.rendered.filter((item) => item.url !== null).length;

  await appendAgentLogs(campaign.id, clientId, [
    agentLog(
      "VISUAL",
      render.failed > 0 ? "WARN" : "SUCCESS",
      render.failed > 0
        ? `${rendered} dari ${render.rendered.length} slide dirender ke PNG 1080×1350; ${render.failed} slide perlu dirender ulang di Studio Lab.`
        : `${rendered} slide dirender ke PNG 1080×1350 dari hasil kerja tim AI.`,
      { rendered, failed: render.failed, width: 1080, height: 1350 },
    ),
  ]);

  return {
    campaignId: campaign.id,
    slides: content.slides.length,
    rendered,
    failures: render.failed,
  };
}

/** ECOMMERCE_SPRINT: no social deliverable, so close it by approving the work. */
function approveEcommerceDeliverables(states: DepartmentStates): number {
  let approved = 0;

  for (const roomId of ECOMMERCE_ROOM_IDS) {
    const current = states[roomId];
    if (!current || current.status !== "COMPLETED") continue;

    states[roomId] = { ...current, approval: "APPROVED" };
    approved += 1;
  }

  return approved;
}

/**
 * Runs the bridge for a sprint the caller has already claimed
 * (AWAITING_CEO_APPROVAL → APPROVED_EXECUTING).
 */
export async function executeSprintDecision(input: {
  sprintId: string;
  clientId: string;
}): Promise<SprintExecutionResult> {
  const { sprintId, clientId } = input;

  const base: Omit<SprintExecutionResult, "ok" | "status"> = {
    sprintId,
    clientId,
    linkedCampaignId: null,
    campaignCreated: false,
    slidesRendered: 0,
    renderFailures: 0,
    idempotent: false,
  };

  const sprint = await prisma.agencySprint.findFirst({
    where: { id: sprintId, clientId },
    select: {
      id: true,
      status: true,
      sprintScope: true,
      ceoDirective: true,
      departmentStates: true,
      managerReport: true,
      linkedCampaignId: true,
    },
  });

  if (!sprint) {
    return {
      ...base,
      ok: false,
      status: "NOT_FOUND",
      error: "Sprint tidak ditemukan untuk client ini",
    };
  }

  // -- Idempotency guard ----------------------------------------------------
  if (sprint.linkedCampaignId || sprint.status === "COMPLETED") {
    return {
      ...base,
      ok: true,
      status: sprint.status,
      linkedCampaignId: sprint.linkedCampaignId,
      idempotent: true,
    };
  }

  const states = parseStates(sprint.departmentStates);
  const report = parseReport(sprint.managerReport);

  try {
    if (sprint.sprintScope === "ECOMMERCE_SPRINT") {
      const approved = approveEcommerceDeliverables(states);

      const closed = await prisma.agencySprint.updateMany({
        where: { id: sprintId, clientId, status: "APPROVED_EXECUTING" },
        data: {
          status: "COMPLETED",
          activeRoom: null,
          departmentStates: states as unknown as Prisma.InputJsonValue,
        },
      });

      if (closed.count !== 1) {
        throw new Error(
          "Status sprint berubah saat eksekusi; deliverable E-Commerce tidak ditandai.",
        );
      }

      return {
        ...base,
        ok: true,
        status: "COMPLETED",
        slidesRendered: 0,
        renderFailures: 0,
        error:
          approved === 0
            ? "Tidak ada ruangan E-Commerce berstatus COMPLETED untuk disetujui."
            : undefined,
      };
    }

    const bridged = await bridgeToStudio({
      sprintId,
      clientId,
      directive: sprint.ceoDirective,
      states,
      report,
    });

    const upload = states.upload;
    if (upload) {
      states.upload = {
        ...upload,
        status: "COMPLETED",
        phase: "DONE",
        activeAgentId: null,
        finishedAt: upload.finishedAt ?? new Date().toISOString(),
        error: null,
        deliverables: [
          ...upload.deliverables,
          executionSummaryDeliverable({
            campaignId: bridged.campaignId,
            slides: bridged.slides,
            rendered: bridged.rendered,
            failures: bridged.failures,
          }),
        ],
      };
    }

    const closed = await prisma.agencySprint.updateMany({
      where: { id: sprintId, clientId, status: "APPROVED_EXECUTING" },
      data: {
        status: "COMPLETED",
        activeRoom: null,
        departmentStates: states as unknown as Prisma.InputJsonValue,
      },
    });

    if (closed.count !== 1) {
      throw new Error(
        "Status sprint berubah setelah campaign dibuat; tautan campaign dipertahankan untuk ditinjau.",
      );
    }

    return {
      ...base,
      ok: true,
      status: "COMPLETED",
      linkedCampaignId: bridged.campaignId,
      campaignCreated: true,
      slidesRendered: bridged.rendered,
      renderFailures: bridged.failures,
    };
  } catch (error) {
    const message = errorMessage(error);

    try {
      await prisma.agencySprint.updateMany({
        where: { id: sprintId, clientId, status: "APPROVED_EXECUTING" },
        data: {
          status: "FAILED",
          activeRoom: null,
          ceoFeedback: `Eksekusi Studio Lab gagal: ${message}`.slice(0, 1_900),
        },
      });
    } catch {
      // The database itself may be unavailable; keep the original error.
    }

    return {
      ...base,
      ok: false,
      status: "FAILED",
      error: message,
    };
  }
}
