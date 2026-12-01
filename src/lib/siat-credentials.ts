import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

const prefix = "orbix-siat:v1:";

function deriveKey(salt: Buffer) {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("Configura AUTH_SECRET con al menos 32 caracteres para proteger credenciales SIAT.");
  }
  return Buffer.from(
    hkdfSync("sha256", secret, salt, Buffer.from("orbix-siat-credentials"), 32),
  );
}

export function encryptSiatCredential(value: string) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(salt), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${prefix}${[salt, iv, tag, ciphertext].map((part) => part.toString("base64url")).join(":")}`;
}

export function decryptSiatCredential(value: string) {
  if (!value.startsWith(prefix)) return value;
  const [saltEncoded, ivEncoded, tagEncoded, ciphertextEncoded] = value.slice(prefix.length).split(":");
  if (
    saltEncoded === undefined ||
    ivEncoded === undefined ||
    tagEncoded === undefined ||
    ciphertextEncoded === undefined
  ) {
    throw new Error("La credencial SIAT almacenada tiene un formato inválido.");
  }
  const salt = Buffer.from(saltEncoded, "base64url");
  const iv = Buffer.from(ivEncoded, "base64url");
  const tag = Buffer.from(tagEncoded, "base64url");
  const ciphertext = Buffer.from(ciphertextEncoded, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", deriveKey(salt), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

export function isSiatCredentialEncrypted(value: string | null | undefined) {
  return Boolean(value?.startsWith(prefix));
}
