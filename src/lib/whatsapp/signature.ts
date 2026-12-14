/**
 * HMAC-SHA256 verification for the WhatsApp webhook.
 *
 * Accepts `sha256=<hex>` (Meta style) or a bare hex digest, and fails closed
 * when the secret is missing.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export function signWhatsAppPayload(rawBody: string, secret: string): string {
  return createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

export function verifyWhatsAppSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secret: string | null | undefined,
): boolean {
  const trimmedSecret = secret?.trim();
  if (!trimmedSecret || !signatureHeader) return false;

  const provided = signatureHeader.trim().replace(/^sha256=/i, "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(provided)) return false;

  const expected = signWhatsAppPayload(rawBody, trimmedSecret);
  const providedBuffer = Buffer.from(provided, "hex");
  const expectedBuffer = Buffer.from(expected, "hex");

  if (providedBuffer.byteLength !== expectedBuffer.byteLength) return false;
  return timingSafeEqual(providedBuffer, expectedBuffer);
}
