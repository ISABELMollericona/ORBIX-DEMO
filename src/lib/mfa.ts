import { createHmac, randomBytes } from "node:crypto";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function createMfaSecret(bytes = 20): string {
  const buffer = randomBytes(bytes);
  let bits = "";
  for (const byte of buffer) bits += byte.toString(2).padStart(8, "0");
  let secret = "";
  for (let index = 0; index + 5 <= bits.length; index += 5) secret += alphabet[parseInt(bits.slice(index, index + 5), 2)];
  return secret;
}

function decodeBase32(secret: string): Buffer {
  const normalized = secret.replace(/=+$/, "").toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = "";
  for (const character of normalized) bits += alphabet.indexOf(character).toString(2).padStart(5, "0");
  const bytes: number[] = [];
  for (let index = 0; index + 8 <= bits.length; index += 8) bytes.push(parseInt(bits.slice(index, index + 8), 2));
  return Buffer.from(bytes);
}

export function verifyTotp(secret: string, code: string, timeStep = 30, window = 1): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  const counter = Math.floor(Date.now() / 1000 / timeStep);
  const key = decodeBase32(secret);
  if (!key.length) return false;
  for (let offset = -window; offset <= window; offset += 1) {
    const value = counter + offset;
    const buffer = Buffer.alloc(8);
    buffer.writeBigUInt64BE(BigInt(value));
    const digest = createHmac("sha1", key).update(buffer).digest();
    const position = digest[digest.length - 1] & 15;
    const binary = ((digest[position] & 127) << 24) |
      ((digest[position + 1] & 255) << 16) |
      ((digest[position + 2] & 255) << 8) |
      (digest[position + 3] & 255);
    const otp = (binary % 1_000_000).toString().padStart(6, "0");
    if (otp === code) return true;
  }
  return false;
}
