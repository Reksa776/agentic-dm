/**
 * Floorplan metadata for the Virtual Office.
 *
 * Mirrors `src/lib/ai/organization/roster.ts` without importing it, so the
 * client bundle stays free of agent system prompts. Keep room ids and agent
 * ids in sync when the roster changes.
 */

export type Wing = "SOCIAL" | "ECOMMERCE";

export type RoomConfig = {
  id: string;
  name: string;
  wing: Wing;
  icon: string;
  /** Agent ids from the server roster, used to highlight the active avatar. */
  agents: Array<{ id: string; name: string }>;
  /** Short room label used under the name. */
  detail: string;
};

export const WING_LABELS: Record<Wing, string> = {
  SOCIAL: "Divisi Kreatif & Sosmed",
  ECOMMERCE: "Divisi E-Commerce",
};

export const WING_HINTS: Record<Wing, string> = {
  SOCIAL: "Strategi, script, caption, dan kesiapan unggah",
  ECOMMERCE: "Etalase, promo, iklan, dan funnel penjualan",
};

export const OFFICE_ROOMS: RoomConfig[] = [
  {
    id: "strategy",
    name: "Strategi & Ide",
    wing: "SOCIAL",
    icon: "🧭",
    detail: "Debate Triad · sudut kampanye",
    agents: [
      { id: "strategy_ideator", name: "Strategy Ideator" },
      { id: "strategy_challenger", name: "Strategy Challenger" },
      { id: "strategy_synthesizer", name: "Strategy Synthesizer" },
    ],
  },
  {
    id: "social_analytics",
    name: "Tim Analisis Sosmed",
    wing: "SOCIAL",
    icon: "📊",
    detail: "Debate Triad · performa konten",
    agents: [
      { id: "social_analyst_reader", name: "Social Analyst Reader" },
      { id: "social_analyst_skeptic", name: "Social Analyst Skeptic" },
      { id: "social_analyst_decider", name: "Social Analyst Decider" },
    ],
  },
  {
    id: "brief_script",
    name: "Brief & Script",
    wing: "SOCIAL",
    icon: "🎬",
    detail: "Debate Triad · hook & alur",
    agents: [
      { id: "script_drafter", name: "Script Drafter" },
      { id: "script_critic", name: "Script Critic" },
      { id: "script_finalizer", name: "Script Finalizer" },
    ],
  },
  {
    id: "copywriting",
    name: "Copywriter",
    wing: "SOCIAL",
    icon: "✒️",
    detail: "Meja solo · caption & CTA",
    agents: [{ id: "copywriter_solo", name: "Copywriter" }],
  },
  {
    id: "upload",
    name: "Tim Upload",
    wing: "SOCIAL",
    icon: "🚀",
    detail: "Meja solo · gerbang ACC",
    agents: [{ id: "uploader_solo", name: "Uploader" }],
  },
  {
    id: "seller_optimization",
    name: "Optimasi Seller",
    wing: "ECOMMERCE",
    icon: "🏪",
    detail: "Pair · audit etalase",
    agents: [
      { id: "ecom_store_optimizer", name: "Store Optimizer" },
      { id: "ecom_conversion_reviewer", name: "Conversion Reviewer" },
    ],
  },
  {
    id: "promo",
    name: "Marketing & Promo",
    wing: "ECOMMERCE",
    icon: "🎟️",
    detail: "Debate Triad · mekanik promo",
    agents: [
      { id: "ecom_promo_architect", name: "Promo Architect" },
      { id: "ecom_margin_guard", name: "Margin Guard" },
      { id: "ecom_promo_decider", name: "Promo Decider" },
    ],
  },
  {
    id: "ads",
    name: "Tim Iklan (Ads)",
    wing: "ECOMMERCE",
    icon: "📣",
    detail: "Debate Triad · struktur & ROAS",
    agents: [
      { id: "ecom_media_buyer", name: "Media Buyer" },
      { id: "ecom_roas_auditor", name: "ROAS Auditor" },
      { id: "ecom_ads_strategist", name: "Ads Strategist" },
    ],
  },
  {
    id: "ecom_analytics",
    name: "Analisis E-Commerce",
    wing: "ECOMMERCE",
    icon: "🛒",
    detail: "Debate Triad · funnel & bottleneck",
    agents: [
      { id: "ecom_funnel_tracker", name: "Funnel Tracker" },
      { id: "ecom_bottleneck_challenger", name: "Bottleneck Challenger" },
      { id: "ecom_growth_reporter", name: "Growth Reporter" },
    ],
  },
];

export const ROOM_BY_ID: Record<string, RoomConfig> = Object.fromEntries(
  OFFICE_ROOMS.map((room) => [room.id, room]),
);

export function roomsForWing(wing: Wing): RoomConfig[] {
  return OFFICE_ROOMS.filter((room) => room.wing === wing);
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
