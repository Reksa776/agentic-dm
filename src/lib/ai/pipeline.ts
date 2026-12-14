/**
 * Campaign orchestration: Researcher → Copywriter → Visual → Critic loop.
 *
 * Every database mutation is scoped by `clientId`. The pipeline claims a job by
 * moving QUEUED → RESEARCHING atomically, so a duplicate BullMQ delivery and an
 * in-process fallback cannot run the same campaign twice.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { appendAgentLogs, agentLog } from "./agent-log";
import { sanitizeBannedWords } from "./brand-rules";
import { loadClientContext } from "./context";
import { runCopywriter, runSlideRevision } from "./copywriter";
import { runCritic } from "./critic";
import { runResearcher } from "./researcher";
import {
  MAX_QA_REVISIONS,
  QA_PASS_THRESHOLD,
  ResearchOutputSchema,
  SlideRevisionOutputSchema,
  type CopywriterOutput,
  type ResearchOutput,
} from "./schemas";
import { generateBackground } from "./visual";
import { renderCampaignSlide, renderCampaignSlides } from "@/lib/renderer";

export type DispatchInfo = {
  mode: "bullmq" | "in-process";
  reason?: string;
};

export type CampaignPipelineResult = {
  ok: boolean;
  campaignId: string;
  clientId: string;
  status: string;
  skipped?: boolean;
  qaScore?: number;
  qaRevisionCount?: number;
  error?: string;
};

export type SlideRevisionJobResult = {
  ok: boolean;
  campaignId: string;
  clientId: string;
  slideNumber: number;
  mode?: "LLM" | "FALLBACK";
  error?: string;
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Kesalahan tidak diketahui";
}

function violationSummary(violations: Array<{ rule: string; severity: string }>): string {
  if (violations.length === 0) return "tidak ada pelanggaran";
  return violations
    .slice(0, 5)
    .map((violation) => `${violation.rule} (${violation.severity})`)
    .join(", ");
}

async function setStatus(
  campaignId: string,
  clientId: string,
  status:
    | "QUEUED"
    | "RESEARCHING"
    | "GENERATING"
    | "QA_REVIEW"
    | "READY"
    | "FAILED",
  extra: Prisma.CampaignUpdateManyMutationInput = {},
): Promise<void> {
  await prisma.campaign.updateMany({
    where: { id: campaignId, clientId },
    data: { status, ...extra },
  });
}

async function loadScopedCampaign(campaignId: string, clientId: string) {
  const campaign = await prisma.campaign.findFirst({
    where: { id: campaignId, clientId },
    select: {
      id: true,
      clientId: true,
      briefPrompt: true,
      format: true,
      qaRevisionCount: true,
      researchData: true,
      agentLogs: true,
    },
  });

  if (!campaign) {
    throw new Error(`Campaign ${campaignId} tidak ditemukan untuk client ${clientId}`);
  }

  return campaign;
}

async function persistCopy(
  campaignId: string,
  clientId: string,
  copy: CopywriterOutput,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const campaign = await tx.campaign.findFirst({
      where: { id: campaignId, clientId },
      select: { id: true },
    });
    if (!campaign) throw new Error("Campaign hilang saat menyimpan copy");

    await tx.campaign.updateMany({
      where: { id: campaignId, clientId },
      data: {
        caption: copy.caption,
        hashtags: copy.hashtags as Prisma.InputJsonValue,
      },
    });

    // A generation or an automatic revision replaces the full slide set.
    await tx.campaignSlide.deleteMany({ where: { campaignId } });
    await tx.campaignSlide.createMany({
      data: copy.slides.map((slide) => ({
        campaignId,
        slideNumber: slide.slideNumber,
        headline: slide.headline,
        bodyText: slide.bodyText,
        visualPrompt: slide.visualPrompt,
      })),
    });
  });
}

async function renderBackgrounds(
  campaignId: string,
  clientId: string,
): Promise<{
  falCount: number;
  placeholderCount: number;
  placeholderReason?: string;
}> {
  const slides = await prisma.campaignSlide.findMany({
    where: {
      campaignId,
      campaign: { is: { id: campaignId, clientId } },
    },
    orderBy: { slideNumber: "asc" },
    select: { id: true, slideNumber: true, visualPrompt: true },
  });

  let falCount = 0;
  let placeholderCount = 0;
  let placeholderReason: string | undefined;

  for (const slide of slides) {
    const visual = await generateBackground(slide.visualPrompt, slide.slideNumber);
    await prisma.campaignSlide.updateMany({
      where: {
        id: slide.id,
        campaign: { is: { id: campaignId, clientId } },
      },
      data: {
        rawBackgroundUrl: visual.url,
        finalRenderedUrl: null,
      },
    });

    if (visual.mode === "FAL") falCount += 1;
    else {
      placeholderCount += 1;
      if (visual.fallbackReason && !placeholderReason) {
        placeholderReason = visual.fallbackReason;
      }
    }
  }

  if (falCount > 0) {
    await appendAgentLogs(campaignId, clientId, [
      agentLog(
        "VISUAL",
        "SUCCESS",
        `${falCount} background dihasilkan via Fal.ai/Flux${placeholderCount > 0 ? `, ${placeholderCount} slide memakai placeholder lokal` : ""}.`,
        { falCount, placeholderCount },
      ),
    ]);
  } else if (slides.length > 0) {
    await appendAgentLogs(campaignId, clientId, [
      agentLog(
        "VISUAL",
        "WARN",
        `Semua ${slides.length} slide memakai placeholder lokal. finalRenderedUrl dibiarkan null untuk Tahap 4.`,
        { fallbackReason: placeholderReason ?? "FAL_KEY kosong" },
      ),
    ]);
  }

  return { falCount, placeholderCount, placeholderReason };
}

async function evaluateCopy(args: {
  campaignId: string;
  clientId: string;
  ctx: Awaited<ReturnType<typeof loadClientContext>>;
  research: ResearchOutput;
  briefPrompt: string;
  format: Awaited<ReturnType<typeof loadScopedCampaign>>["format"];
  copy: CopywriterOutput;
}) {
  const critic = await runCritic({
    ctx: args.ctx,
    research: args.research,
    briefPrompt: args.briefPrompt,
    format: args.format,
    copy: args.copy,
  });

  await setStatus(args.campaignId, args.clientId, "QA_REVIEW", {
    qaScore: critic.qaScore,
  });

  await appendAgentLogs(args.campaignId, args.clientId, [
    agentLog(
      "CRITIC",
      critic.passed ? "SUCCESS" : "WARN",
      `QA ${critic.qaScore.toFixed(1)}/10 — ${critic.passed ? "lulus" : "belum lulus"} (ambang ${QA_PASS_THRESHOLD.toFixed(1)}). ${violationSummary(critic.violations)}.`,
      {
        mode: critic.mode,
        llm: critic.llm,
        fallbackReason: critic.fallbackReason,
        violations: critic.violations,
        revisionInstructions: critic.revisionInstructions,
      },
    ),
  ]);

  return critic;
}

export async function runCampaignPipeline(input: {
  campaignId: string;
  clientId: string;
  dispatch?: DispatchInfo;
}): Promise<CampaignPipelineResult> {
  const { campaignId, clientId } = input;
  const dispatch = input.dispatch ?? { mode: "in-process" as const };

  const claimed = await prisma.campaign.updateMany({
    where: { id: campaignId, clientId, status: "QUEUED" },
    data: { status: "RESEARCHING", failureReason: null },
  });

  if (claimed.count === 0) {
    const existing = await prisma.campaign.findFirst({
      where: { id: campaignId, clientId },
      select: { status: true },
    });

    return {
      ok: Boolean(existing),
      campaignId,
      clientId,
      status: existing?.status ?? "NOT_FOUND",
      skipped: true,
      error: existing ? undefined : "Campaign tidak ditemukan untuk client ini",
    };
  }

  let finished = false;

  try {
    const campaign = await loadScopedCampaign(campaignId, clientId);
    const ctx = await loadClientContext(clientId);

    await appendAgentLogs(campaignId, clientId, [
      agentLog(
        "QUEUE",
        "INFO",
        dispatch.mode === "bullmq"
          ? "Job diterima dari BullMQ (Redis)."
          : `Queue fallback in-process aktif. Alasan: ${(dispatch.reason ?? "tanpa detail").replace(/\.$/, "")}. Job dijalankan di proses aplikasi.`,
        { dispatch },
      ),
      agentLog(
        "STRATEGIST",
        "INFO",
        `Brand DNA dimuat: ${ctx.client.products.length} produk, ${ctx.client.bannedWords.length} banned words, ${ctx.winningPatterns.length} winning patterns.`,
      ),
    ]);

    // -- Research ----------------------------------------------------------
    const research = await runResearcher(ctx, campaign.briefPrompt);

    await prisma.campaign.updateMany({
      where: { id: campaignId, clientId },
      data: {
        researchData: research as unknown as Prisma.InputJsonValue,
      },
    });

    await appendAgentLogs(campaignId, clientId, [
      research.mode === "FALLBACK"
        ? agentLog(
            "RESEARCHER",
            "WARN",
            `Research memakai fallback deterministik. ${research.fallbackReason ?? "LLM/search key kosong."}`,
            { mode: research.mode, searchProvider: research.searchProvider },
          )
        : agentLog(
            "RESEARCHER",
            "SUCCESS",
            `${research.trends.length} tren, ${research.contentAngles.length} sudut konten, ${research.sources.length} sumber (${research.searchProvider}).`,
            { mode: research.mode, searchProvider: research.searchProvider },
          ),
    ]);

    // -- First draft -------------------------------------------------------
    await setStatus(campaignId, clientId, "GENERATING");

    let copyResult = await runCopywriter({
      ctx,
      research,
      briefPrompt: campaign.briefPrompt,
      format: campaign.format,
    });
    let copy = copyResult.output;

    await persistCopy(campaignId, clientId, copy);
    const initialVisuals = await renderBackgrounds(campaignId, clientId);

    await appendAgentLogs(campaignId, clientId, [
      copyResult.mode === "FALLBACK"
        ? agentLog(
            "COPYWRITER",
            "WARN",
            `Draft ${copy.slides.length} slide memakai fallback deterministik. ${copyResult.fallbackReason ?? "LLM key kosong."}`,
            { mode: copyResult.mode, llm: copyResult.llm },
          )
        : agentLog(
            "COPYWRITER",
            "SUCCESS",
            `Draft ${copy.slides.length} slide + caption selesai via ${copyResult.llm}.`,
            { mode: copyResult.mode, llm: copyResult.llm },
          ),
      ...(copyResult.bannedWordFromBrief
        ? [
            agentLog(
              "COPYWRITER",
              "WARN",
              `Brief meminta frasa terlarang "${copyResult.bannedWordFromBrief}"; draft deterministik mengikutinya agar Critic dapat menilai dan memicu revisi.`,
              { bannedWord: copyResult.bannedWordFromBrief },
            ),
          ]
        : []),
      ...(initialVisuals.placeholderCount > 0
        ? [
            agentLog(
              "ORCHESTRATOR",
              "INFO",
              `${initialVisuals.placeholderCount} background memakai placeholder lokal; ini bukan render final.`,
            ),
          ]
        : []),
    ]);

    // -- Critic loop (max 2 revisions) ------------------------------------
    let revisionCount = campaign.qaRevisionCount;
    let critic = await evaluateCopy({
      campaignId,
      clientId,
      ctx,
      research,
      briefPrompt: campaign.briefPrompt,
      format: campaign.format,
      copy,
    });

    while (!critic.passed && revisionCount < MAX_QA_REVISIONS) {
      revisionCount += 1;

      await setStatus(campaignId, clientId, "GENERATING", {
        qaRevisionCount: revisionCount,
        qaScore: critic.qaScore,
      });

      await appendAgentLogs(campaignId, clientId, [
        agentLog(
          "CRITIC",
          "WARN",
          `Revisi ${revisionCount}/${MAX_QA_REVISIONS} diminta. Instruksi: ${critic.revisionInstructions.slice(0, 3).join(" | ")}`,
          {
            revisionCount,
            violations: critic.violations,
            revisionInstructions: critic.revisionInstructions,
          },
        ),
      ]);

      copyResult = await runCopywriter({
        ctx,
        research,
        briefPrompt: campaign.briefPrompt,
        format: campaign.format,
        previous: copy,
        revisionInstructions: critic.revisionInstructions,
      });
      copy = copyResult.output;

      await persistCopy(campaignId, clientId, copy);
      await renderBackgrounds(campaignId, clientId);

      await appendAgentLogs(campaignId, clientId, [
        agentLog(
          "COPYWRITER",
          copyResult.mode === "FALLBACK" ? "WARN" : "SUCCESS",
          `Revisi ${revisionCount} selesai (${copyResult.mode.toLowerCase()})${copyResult.fallbackReason ? ` — ${copyResult.fallbackReason}` : "."}`,
          { mode: copyResult.mode, llm: copyResult.llm },
        ),
      ]);

      critic = await evaluateCopy({
        campaignId,
        clientId,
        ctx,
        research,
        briefPrompt: campaign.briefPrompt,
        format: campaign.format,
        copy,
      });
    }

    if (critic.passed) {
      // Final PNG must exist before a human can approve/send the preview.
      let renderSummary: Awaited<ReturnType<typeof renderCampaignSlides>> | null = null;
      let renderError: string | null = null;
      try {
        renderSummary = await renderCampaignSlides(campaignId, clientId);
      } catch (error) {
        renderError = errorMessage(error);
      }

      await setStatus(campaignId, clientId, "READY", {
        qaScore: critic.qaScore,
        qaRevisionCount: revisionCount,
        failureReason: null,
      });
      await appendAgentLogs(campaignId, clientId, [
        agentLog(
          "ORCHESTRATOR",
          "SUCCESS",
          `Campaign READY dengan QA ${critic.qaScore.toFixed(1)}/10 setelah ${revisionCount} revisi. Menunggu approval manusia.`,
          {
            qaScore: critic.qaScore,
            qaRevisionCount: revisionCount,
            copyMode: copyResult.mode,
            criticMode: critic.mode,
          },
        ),
        renderError
          ? agentLog(
              "VISUAL",
              "WARN",
              `Render PNG final gagal: ${renderError}. finalRenderedUrl tetap kosong.`,
            )
          : renderSummary && renderSummary.failed > 0
            ? agentLog(
                "VISUAL",
                "WARN",
                `${renderSummary.rendered.length - renderSummary.failed} slide dirender ke PNG 1080×1350, ${renderSummary.failed} gagal.`,
                { failed: renderSummary.failed },
              )
            : agentLog(
                "VISUAL",
                "SUCCESS",
                `${renderSummary?.rendered.length ?? 0} slide dirender ke PNG 1080×1350 dan finalRenderedUrl terisi.`,
                {
                  rendered: renderSummary?.rendered.length ?? 0,
                  width: 1080,
                  height: 1350,
                },
              ),
      ]);
      finished = true;

      return {
        ok: true,
        campaignId,
        clientId,
        status: "READY",
        qaScore: critic.qaScore,
        qaRevisionCount: revisionCount,
      };
    }

    const failureReason = `QA belum lulus setelah ${revisionCount} revisi (skor ${critic.qaScore.toFixed(1)}/10). ${critic.revisionInstructions.slice(0, 3).join(" | ")}`;

    await setStatus(campaignId, clientId, "FAILED", {
      qaScore: critic.qaScore,
      qaRevisionCount: revisionCount,
      failureReason: failureReason.slice(0, 1_000),
    });
    await appendAgentLogs(campaignId, clientId, [
      agentLog("ORCHESTRATOR", "ERROR", failureReason, {
        qaScore: critic.qaScore,
        qaRevisionCount: revisionCount,
        violations: critic.violations,
      }),
    ]);
    finished = true;

    return {
      ok: false,
      campaignId,
      clientId,
      status: "FAILED",
      qaScore: critic.qaScore,
      qaRevisionCount: revisionCount,
      error: failureReason,
    };
  } catch (error) {
    const message = errorMessage(error);

    if (!finished) {
      try {
        await setStatus(campaignId, clientId, "FAILED", {
          failureReason: `Pipeline error: ${message}`.slice(0, 1_000),
        });
        await appendAgentLogs(campaignId, clientId, [
          agentLog("ORCHESTRATOR", "ERROR", `Pipeline gagal: ${message}`),
        ]);
      } catch {
        // The database itself may be unavailable; the original error stands.
      }
    }

    return {
      ok: false,
      campaignId,
      clientId,
      status: "FAILED",
      error: message,
    };
  }
}

// ---------------------------------------------------------------------------
// Single-slide micro revision
// ---------------------------------------------------------------------------

export async function runSlideRevisionJob(input: {
  campaignId: string;
  clientId: string;
  slideNumber: number;
  instruction: string;
  dispatch?: DispatchInfo;
}): Promise<SlideRevisionJobResult> {
  const { campaignId, clientId, slideNumber, instruction } = input;
  const dispatch = input.dispatch ?? { mode: "in-process" as const };

  try {
    const campaign = await prisma.campaign.findFirst({
      where: { id: campaignId, clientId },
      select: {
        id: true,
        briefPrompt: true,
        format: true,
        status: true,
        researchData: true,
        slides: {
          where: { slideNumber },
          select: {
            id: true,
            slideNumber: true,
            headline: true,
            bodyText: true,
            visualPrompt: true,
          },
        },
      },
    });

    if (!campaign) {
      throw new Error(`Campaign ${campaignId} tidak ditemukan untuk client ${clientId}`);
    }

    if (["QUEUED", "RESEARCHING", "GENERATING"].includes(campaign.status)) {
      throw new Error(
        `Campaign sedang diproses (${campaign.status}); revisi slide ditolak agar tidak tertimpa.`,
      );
    }

    const currentSlide = campaign.slides[0];
    if (!currentSlide) {
      throw new Error(`Slide ${slideNumber} tidak ditemukan pada campaign ini`);
    }

    const ctx = await loadClientContext(clientId);
    const existingResearch = ResearchOutputSchema.safeParse(campaign.researchData);
    const research = existingResearch.success
      ? existingResearch.data
      : await runResearcher(ctx, campaign.briefPrompt);

    const result = await runSlideRevision({
      ctx,
      research,
      briefPrompt: campaign.briefPrompt,
      currentSlide: {
        slideNumber: currentSlide.slideNumber,
        headline: currentSlide.headline,
        bodyText: currentSlide.bodyText,
        visualPrompt: currentSlide.visualPrompt,
      },
      instruction,
    });

    // Even an LLM revision is passed through the deterministic brand guard.
    const safeOutput = SlideRevisionOutputSchema.parse({
      headline: sanitizeBannedWords(result.output.headline, ctx.client.bannedWords),
      bodyText: sanitizeBannedWords(result.output.bodyText, ctx.client.bannedWords),
      visualPrompt: sanitizeBannedWords(
        result.output.visualPrompt,
        ctx.client.bannedWords,
      ),
    });

    const visual = await generateBackground(
      safeOutput.visualPrompt,
      slideNumber,
    );

    const updated = await prisma.campaignSlide.updateMany({
      where: {
        campaignId,
        slideNumber,
        campaign: { is: { id: campaignId, clientId } },
      },
      data: {
        headline: safeOutput.headline,
        bodyText: safeOutput.bodyText,
        visualPrompt: safeOutput.visualPrompt,
        rawBackgroundUrl: visual.url,
        finalRenderedUrl: null,
      },
    });

    if (updated.count !== 1) {
      throw new Error(`Slide ${slideNumber} gagal diperbarui`);
    }

    const renderResult = await renderCampaignSlide(
      campaignId,
      clientId,
      slideNumber,
    ).catch((error: unknown) => ({
      slideNumber,
      url: null,
      bytes: 0,
      background: "GRADIENT" as const,
      error: errorMessage(error),
    }));

    await appendAgentLogs(campaignId, clientId, [
      agentLog(
        "ORCHESTRATOR",
        "INFO",
        `Micro-revision slide ${slideNumber} diminta: "${instruction}"${dispatch.mode === "bullmq" ? " (BullMQ)." : " (fallback in-process)."}`,
        { dispatch },
      ),
      agentLog(
        "COPYWRITER",
        result.mode === "FALLBACK" ? "WARN" : "SUCCESS",
        result.mode === "FALLBACK"
          ? `Revisi slide ${slideNumber} memakai fallback deterministik. ${result.fallbackReason ?? ""}`.trim()
          : `Revisi slide ${slideNumber} selesai via ${result.llm}.`,
        { mode: result.mode, llm: result.llm },
      ),
      agentLog(
        "VISUAL",
        visual.mode === "FAL" ? "SUCCESS" : "WARN",
        visual.mode === "FAL"
          ? `Background slide ${slideNumber} diperbarui via Fal.ai/Flux.`
          : `Background slide ${slideNumber} memakai placeholder lokal. ${visual.fallbackReason ?? ""}`.trim(),
      ),
      renderResult.error
        ? agentLog(
            "VISUAL",
            "WARN",
            `Render PNG slide ${slideNumber} gagal: ${renderResult.error}.`,
          )
        : agentLog(
            "VISUAL",
            "SUCCESS",
            `Slide ${slideNumber} dirender ulang ke PNG 1080×1350 (${renderResult.bytes} byte).`,
            { finalRenderedUrl: renderResult.url },
          ),
    ]);

    return {
      ok: true,
      campaignId,
      clientId,
      slideNumber,
      mode: result.mode,
    };
  } catch (error) {
    const message = errorMessage(error);

    try {
      await appendAgentLogs(campaignId, clientId, [
        agentLog(
          "EDITOR",
          "ERROR",
          `Micro-revision slide ${slideNumber} gagal: ${message}`,
        ),
      ]);
    } catch {
      // Campaign may not exist; keep the original error.
    }

    return {
      ok: false,
      campaignId,
      clientId,
      slideNumber,
      error: message,
    };
  }
}
