/**
 * WhatsApp gateway adapter.
 *
 * With no gateway configured the adapter is a dry-run: it never calls an
 * external service, and the caller records the attempt in `Campaign.agentLogs`.
 */
export type WhatsAppSendResult = {
  mode: "LIVE" | "DRY_RUN";
  messageId: string | null;
  recipient: string | null;
  reason?: string;
  error?: string;
};

export type WhatsAppPreviewInput = {
  text: string;
  mediaUrls: string[];
  recipient?: string | null;
};

type GatewayResponse = {
  messageId?: string;
  id?: string;
};

function gatewayConfig(): {
  url: string | null;
  token: string | null;
  defaultRecipient: string | null;
} {
  return {
    url:
      process.env.WHATSAPP_GATEWAY_URL?.trim() ||
      process.env.WHATSAPP_WEBHOOK_URL?.trim() ||
      null,
    token: process.env.WHATSAPP_GATEWAY_TOKEN?.trim() || null,
    defaultRecipient: process.env.WHATSAPP_PREVIEW_TO?.trim() || null,
  };
}

export function isWhatsAppConfigured(): boolean {
  const { url, token } = gatewayConfig();
  return Boolean(url && token);
}

export async function sendWhatsAppPreview(
  input: WhatsAppPreviewInput,
): Promise<WhatsAppSendResult> {
  const { url, token, defaultRecipient } = gatewayConfig();
  const recipient = input.recipient?.trim() || defaultRecipient;

  const missing: string[] = [];
  if (!url) missing.push("WHATSAPP_GATEWAY_URL");
  if (!token) missing.push("WHATSAPP_GATEWAY_TOKEN");
  if (!recipient) missing.push("WHATSAPP_PREVIEW_TO");

  if (missing.length > 0 || !url || !token || !recipient) {
    return {
      mode: "DRY_RUN",
      messageId: null,
      recipient,
      reason: `Gateway WA belum aktif (${missing.join(", ")} kosong)`,
    };
  }

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        to: recipient,
        type: "campaign_preview",
        text: input.text,
        mediaUrls: input.mediaUrls,
      }),
      signal: AbortSignal.timeout(20_000),
    });

    if (!response.ok) {
      throw new Error(`Gateway WA membalas ${response.status}`);
    }

    const body = (await response.json().catch(() => ({}))) as GatewayResponse;
    return {
      mode: "LIVE",
      messageId: body.messageId ?? body.id ?? null,
      recipient,
    };
  } catch (error) {
    return {
      mode: "LIVE",
      messageId: null,
      recipient,
      error: error instanceof Error ? error.message : "Pengiriman WA gagal",
    };
  }
}
