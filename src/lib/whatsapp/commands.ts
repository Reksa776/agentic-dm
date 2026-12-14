/**
 * WhatsApp reply grammar used by the approval webhook.
 *
 *   ACC <campaignId>
 *   REVISI <campaignId> <catatan>
 */
export type WhatsAppCommand =
  | { type: "ACC"; campaignId: string }
  | { type: "REVISI"; campaignId: string; note: string };

const ACC_PATTERN = /^ACC\s+(\S+)\s*$/i;
const REVISI_PATTERN = /^REVISI\s+(\S+)\s+([\s\S]+)$/i;

export function parseWhatsAppCommand(raw: string): WhatsAppCommand | null {
  const text = raw.trim();
  if (!text) return null;

  const acc = ACC_PATTERN.exec(text);
  if (acc) {
    return { type: "ACC", campaignId: acc[1] };
  }

  const revisi = REVISI_PATTERN.exec(text);
  if (revisi) {
    const note = revisi[2].trim().slice(0, 1_000);
    if (!note) return null;
    return { type: "REVISI", campaignId: revisi[1], note };
  }

  return null;
}
