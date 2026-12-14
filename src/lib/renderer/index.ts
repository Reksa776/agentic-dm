/**
 * Visual renderer: CampaignSlide → PNG 1080×1350 via Satori + resvg.
 *
 * `finalRenderedUrl` always points at a stored PNG. Every database write is
 * scoped by `clientId` through the campaign relation.
 */
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import { prisma } from "@/lib/prisma";
import { loadBackgroundDataUri } from "./background";
import { getRenderFonts, RENDER_FONT_FAMILY } from "./fonts";
import { renderStorage } from "./storage";
import {
  buildSlideTemplate,
  fitBodySize,
  fitHeadlineSize,
} from "./template";

export const RENDER_WIDTH = 1080;
export const RENDER_HEIGHT = 1350;

export type SlideRenderResult = {
  slideNumber: number;
  url: string | null;
  bytes: number;
  background: "PHOTO" | "GRADIENT";
  backgroundReason?: string;
  error?: string;
};

export type CampaignRenderResult = {
  campaignId: string;
  clientId: string;
  rendered: SlideRenderResult[];
  failed: number;
};

export type RenderSlidePngInput = {
  headline: string;
  bodyText: string;
  primaryColor: string;
  secondaryColor: string;
  rawBackgroundUrl: string | null;
  slideNumber: number;
  totalSlides: number;
  clientName: string;
};

export async function renderSlidePng(
  input: RenderSlidePngInput,
): Promise<{ png: Buffer; background: "PHOTO" | "GRADIENT"; backgroundReason?: string }> {
  const [fonts, background] = await Promise.all([
    getRenderFonts(),
    loadBackgroundDataUri(input.rawBackgroundUrl),
  ]);

  const svg = await satori(
    buildSlideTemplate({
      headline: input.headline,
      bodyText: input.bodyText,
      primaryColor: input.primaryColor,
      secondaryColor: input.secondaryColor,
      backgroundDataUri: background.dataUri,
      slideNumber: input.slideNumber,
      totalSlides: input.totalSlides,
      clientName: input.clientName,
      headlineSize: fitHeadlineSize(input.headline),
      bodySize: fitBodySize(input.bodyText),
    }),
    {
      width: RENDER_WIDTH,
      height: RENDER_HEIGHT,
      fonts,
    },
  );

  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: RENDER_WIDTH },
  });

  return {
    png: Buffer.from(resvg.render().asPng()),
    background: background.mode,
    backgroundReason: background.reason,
  };
}

async function renderAndStoreSlide(args: {
  clientId: string;
  campaignId: string;
  clientName: string;
  primaryColor: string;
  secondaryColor: string;
  totalSlides: number;
  slide: {
    id: string;
    slideNumber: number;
    headline: string;
    bodyText: string;
    rawBackgroundUrl: string | null;
  };
}): Promise<SlideRenderResult> {
  try {
    const { png, background, backgroundReason } = await renderSlidePng({
      headline: args.slide.headline,
      bodyText: args.slide.bodyText,
      primaryColor: args.primaryColor,
      secondaryColor: args.secondaryColor,
      rawBackgroundUrl: args.slide.rawBackgroundUrl,
      slideNumber: args.slide.slideNumber,
      totalSlides: args.totalSlides,
      clientName: args.clientName,
    });

    const stored = await renderStorage.save({
      clientId: args.clientId,
      campaignId: args.campaignId,
      slideNumber: args.slide.slideNumber,
      png,
    });

    const updated = await prisma.campaignSlide.updateMany({
      where: {
        id: args.slide.id,
        campaign: { is: { id: args.campaignId, clientId: args.clientId } },
      },
      data: { finalRenderedUrl: stored.url },
    });

    if (updated.count !== 1) {
      throw new Error("Slide tidak ditemukan saat menyimpan hasil render");
    }

    return {
      slideNumber: args.slide.slideNumber,
      url: stored.url,
      bytes: stored.bytes,
      background,
      backgroundReason,
    };
  } catch (error) {
    return {
      slideNumber: args.slide.slideNumber,
      url: null,
      bytes: 0,
      background: "GRADIENT",
      error: error instanceof Error ? error.message : "Render PNG gagal",
    };
  }
}

export async function renderCampaignSlides(
  campaignId: string,
  clientId: string,
): Promise<CampaignRenderResult> {
  const campaign = await prisma.campaign.findFirst({
    where: { id: campaignId, clientId },
    select: {
      id: true,
      clientId: true,
      client: {
        select: {
          name: true,
          primaryColor: true,
          secondaryColor: true,
        },
      },
      slides: {
        orderBy: { slideNumber: "asc" },
        select: {
          id: true,
          slideNumber: true,
          headline: true,
          bodyText: true,
          rawBackgroundUrl: true,
        },
      },
    },
  });

  if (!campaign) {
    throw new Error(
      `Campaign ${campaignId} tidak ditemukan untuk client ${clientId}`,
    );
  }

  const rendered: SlideRenderResult[] = [];
  for (const slide of campaign.slides) {
    rendered.push(
      await renderAndStoreSlide({
        clientId,
        campaignId,
        clientName: campaign.client.name,
        primaryColor: campaign.client.primaryColor,
        secondaryColor: campaign.client.secondaryColor,
        totalSlides: campaign.slides.length,
        slide,
      }),
    );
  }

  return {
    campaignId,
    clientId,
    rendered,
    failed: rendered.filter((item) => item.error).length,
  };
}

export async function renderCampaignSlide(
  campaignId: string,
  clientId: string,
  slideNumber: number,
): Promise<SlideRenderResult> {
  const campaign = await prisma.campaign.findFirst({
    where: { id: campaignId, clientId },
    select: {
      id: true,
      clientId: true,
      client: {
        select: {
          name: true,
          primaryColor: true,
          secondaryColor: true,
        },
      },
      slides: {
        orderBy: { slideNumber: "asc" },
        select: {
          id: true,
          slideNumber: true,
          headline: true,
          bodyText: true,
          rawBackgroundUrl: true,
        },
      },
    },
  });

  if (!campaign) {
    throw new Error(
      `Campaign ${campaignId} tidak ditemukan untuk client ${clientId}`,
    );
  }

  const slide = campaign.slides.find(
    (item) => item.slideNumber === slideNumber,
  );
  if (!slide) {
    throw new Error(`Slide ${slideNumber} tidak ditemukan pada campaign ini`);
  }

  return renderAndStoreSlide({
    clientId,
    campaignId,
    clientName: campaign.client.name,
    primaryColor: campaign.client.primaryColor,
    secondaryColor: campaign.client.secondaryColor,
    totalSlides: campaign.slides.length,
    slide,
  });
}

/** Render every slide that has no PNG yet; used before WhatsApp preview. */
export async function ensureCampaignRendered(
  campaignId: string,
  clientId: string,
): Promise<CampaignRenderResult> {
  const campaign = await prisma.campaign.findFirst({
    where: { id: campaignId, clientId },
    select: {
      id: true,
      clientId: true,
      client: {
        select: {
          name: true,
          primaryColor: true,
          secondaryColor: true,
        },
      },
      slides: {
        orderBy: { slideNumber: "asc" },
        select: {
          id: true,
          slideNumber: true,
          headline: true,
          bodyText: true,
          rawBackgroundUrl: true,
          finalRenderedUrl: true,
        },
      },
    },
  });

  if (!campaign) {
    throw new Error(
      `Campaign ${campaignId} tidak ditemukan untuk client ${clientId}`,
    );
  }

  const rendered: SlideRenderResult[] = [];
  for (const slide of campaign.slides) {
    if (slide.finalRenderedUrl) {
      rendered.push({
        slideNumber: slide.slideNumber,
        url: slide.finalRenderedUrl,
        bytes: 0,
        background: slide.rawBackgroundUrl ? "PHOTO" : "GRADIENT",
      });
      continue;
    }

    rendered.push(
      await renderAndStoreSlide({
        clientId,
        campaignId,
        clientName: campaign.client.name,
        primaryColor: campaign.client.primaryColor,
        secondaryColor: campaign.client.secondaryColor,
        totalSlides: campaign.slides.length,
        slide,
      }),
    );
  }

  return {
    campaignId,
    clientId,
    rendered,
    failed: rendered.filter((item) => item.error).length,
  };
}

export { RENDER_FONT_FAMILY };
