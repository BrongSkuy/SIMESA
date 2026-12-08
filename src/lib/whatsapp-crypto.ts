import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

const PREFIX = "v1";
const ALGORITHM = "aes-256-gcm";
const FALLBACK_DEV_SECRET = "simesa-local-dev-whatsapp-auth-secret-32";

function deriveKey(secretOverride?: string): Buffer {
  const configured = secretOverride || process.env.BETTER_AUTH_SECRET;
  if (!configured && process.env.NODE_ENV === "production") {
    throw new Error("BETTER_AUTH_SECRET wajib dikonfigurasi pada lingkungan produksi");
  }
  const secret = configured || FALLBACK_DEV_SECRET;
  return createHash("sha256").update(secret, "utf8").digest();
}

/**
 * Menghasilkan token HMAC-SHA256 terikat-server untuk memverifikasi callback Vercel Schedules.
 */
export function computeScheduleCallbackToken(
  kind: string,
  secretOverride?: string
): string {
  const key = deriveKey(secretOverride);
  return createHmac("sha256", key)
    .update(`simesa-wa-schedule:${kind}`, "utf8")
    .digest("hex");
}

/**
 * Memverifikasi token callback Vercel Schedules secara constant-time.
 */
export function verifyScheduleCallbackToken(
  kind: string,
  token: unknown,
  secretOverride?: string
): boolean {
  if (typeof token !== "string" || token.length === 0) {
    return false;
  }
  const expected = computeScheduleCallbackToken(kind, secretOverride);
  const actualBuf = Buffer.from(token, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Mengenkripsi payload sesi Baileys menggunakan AES-256-GCM sebelum disimpan ke Turso.
 */
export function encryptAuthPayload(
  plaintext: string,
  secretOverride?: string
): string {
  const key = deriveKey(secretOverride);
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `${PREFIX}:${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

/**
 * Mendekripsi payload sesi Baileys dari Turso dengan verifikasi auth tag GCM.
 */
export function decryptAuthPayload(
  encoded: string,
  secretOverride?: string
): string {
  const parts = encoded.split(":");
  if (parts.length !== 4 || parts[0] !== PREFIX) {
    throw new Error("Format payload sesi terenkripsi tidak valid");
  }
  const [, ivHex, tagHex, dataHex] = parts;
  const key = deriveKey(secretOverride);
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(tagHex, "hex");
  const ciphertext = Buffer.from(dataHex, "hex");

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}
