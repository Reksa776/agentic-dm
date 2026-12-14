/**
 * Server-only helpers for `SocialAccount.encryptedAccessToken`.
 *
 * Ciphertext format: `v1:<iv base64>:<authTag base64>:<payload base64>`
 * (AES-256-GCM). Seeded demo tokens are deliberately not decryptable and are
 * detected before any crypto call so the publisher can run in dry-run mode.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const CIPHERTEXT_VERSION = "v1";
const DEMO_TOKEN_MARKER = "seed-only";

export function isDemoAccessToken(ciphertext: string): boolean {
  return ciphertext.includes(DEMO_TOKEN_MARKER);
}

function resolveKey(): Buffer {
  const raw = process.env.TOKEN_ENCRYPTION_KEY?.trim();
  if (!raw) {
    throw new Error("TOKEN_ENCRYPTION_KEY belum dikonfigurasi");
  }

  const key = /^[0-9a-fA-F]{64}$/.test(raw)
    ? Buffer.from(raw, "hex")
    : Buffer.from(raw, "base64");

  if (key.byteLength !== 32) {
    throw new Error("TOKEN_ENCRYPTION_KEY harus 32 byte (base64 atau hex 64)");
  }

  return key;
}

export function encryptAccessToken(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", resolveKey(), iv);
  const payload = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);

  return [
    CIPHERTEXT_VERSION,
    iv.toString("base64"),
    cipher.getAuthTag().toString("base64"),
    payload.toString("base64"),
  ].join(":");
}

export function decryptAccessToken(ciphertext: string): string {
  const parts = ciphertext.split(":");
  if (parts.length !== 4 || parts[0] !== CIPHERTEXT_VERSION) {
    throw new Error("Format token terenkripsi tidak dikenal");
  }

  const [, ivEncoded, authTagEncoded, payloadEncoded] = parts;
  const iv = Buffer.from(ivEncoded, "base64");
  const authTag = Buffer.from(authTagEncoded, "base64");
  const payload = Buffer.from(payloadEncoded, "base64");

  if (iv.byteLength !== 12 || authTag.byteLength !== 16 || payload.byteLength === 0) {
    throw new Error("Payload token terenkripsi tidak valid");
  }

  const decipher = createDecipheriv("aes-256-gcm", resolveKey(), iv);
  decipher.setAuthTag(authTag);

  return Buffer.concat([
    decipher.update(payload),
    decipher.final(),
  ]).toString("utf8");
}
