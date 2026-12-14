import crypto from "node:crypto";

const AES_ALGO = "aes-256-gcm";
const BASE62_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

function getEncryptionKey(): Buffer {
  const hex = process.env.DATA_ENCRYPTION_KEY;
  if (!hex || hex.length !== 64) {
    throw new Error("DATA_ENCRYPTION_KEY must be a 64-character hex string (32 bytes).");
  }
  return Buffer.from(hex, "hex");
}

export function encryptSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12); // 96-bit GCM nonce
  const cipher = crypto.createCipheriv(AES_ALGO, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [
    "v1",
    iv.toString("base64"),
    authTag.toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
}

export function decryptSecret(envelope: string): string {
  const parts = envelope.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Unsupported secret envelope format.");
  }
  const [, ivB64, tagB64, cipherB64] = parts as [string, string, string, string];
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv(AES_ALGO, key, Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));

  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(cipherB64, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

// Generate 32-byte base62 deploy webhook bearer token (sg_wh_...)
export function generateDeployWebhookToken(): { rawToken: string; sha256Hash: string } {
  const bytes = crypto.randomBytes(32);
  let encoded = "";
  for (const byte of bytes) {
    encoded += BASE62_ALPHABET[byte % BASE62_ALPHABET.length];
  }
  const rawToken = `sg_wh_${encoded}`;
  return { rawToken, sha256Hash: hashSha256Hex(rawToken) };
}

export function hashSha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

export function constantTimeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// Scrypt hashing for optional 6-char agency client status page passcodes
export function hashStatusPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(passcode.trim(), salt, 32).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function verifyStatusPasscode(passcode: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expectedHex] = parts as [string, string, string];
  const actualHex = crypto.scryptSync(passcode.trim(), salt, 32).toString("hex");
  return constantTimeEqualStrings(actualHex, expectedHex);
}

// 24-hour signed cookie for unlocked status pages
export function signStatusAccessCookie(domainId: string, ttlSeconds = 86_400): string {
  const secret = process.env.STREAM_TOKEN_SECRET;
  if (!secret) throw new Error("Missing STREAM_TOKEN_SECRET");

  const payloadB64 = Buffer.from(
    JSON.stringify({ domain_id: domainId, exp: Date.now() + ttlSeconds * 1000 })
  ).toString("base64url");

  const sig = crypto.createHmac("sha256", secret).update(payloadB64).digest("base64url");
  return `${payloadB64}.${sig}`;
}

export function verifyStatusAccessCookie(
  cookieVal: string | undefined,
  expectedDomainId: string
): boolean {
  const secret = process.env.STREAM_TOKEN_SECRET;
  if (!secret || !cookieVal) return false;

  const [payloadB64, sig] = cookieVal.split(".");
  if (!payloadB64 || !sig) return false;

  const expectedSig = crypto.createHmac("sha256", secret).update(payloadB64).digest("base64url");
  if (!constantTimeEqualStrings(sig, expectedSig)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as {
      domain_id: string;
      exp: number;
    };
    return parsed.domain_id === expectedDomainId && Date.now() < parsed.exp;
  } catch {
    return false;
  }
}
