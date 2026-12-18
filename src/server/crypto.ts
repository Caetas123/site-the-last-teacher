import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

function key(name: string): Buffer {
  const value = process.env[name];
  if (!value || !/^[a-f0-9]{64}$/i.test(value))
    throw new Error("Missing support encryption configuration");
  return Buffer.from(value, "hex");
}
export const token = () => randomBytes(32).toString("base64url");
export const fingerprint = (value: string) =>
  createHmac("sha256", key("SUPPORT_HMAC_KEY")).update(value).digest("hex");
export function safeEqual(left: string, right: string) {
  const a = Buffer.from(left),
    b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}
export function encrypt(id: string, value: unknown) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key("SUPPORT_ENCRYPTION_KEY"), iv);
  cipher.setAAD(Buffer.from("support:v1:" + id));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}
export function decrypt<T>(id: string, value: string): T {
  const [version, iv, tag, body] = value.split(".");
  if (version !== "v1" || !iv || !tag || !body)
    throw new Error("Unrecognized encrypted data format");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key("SUPPORT_ENCRYPTION_KEY"),
    Buffer.from(iv, "base64url"),
  );
  decipher.setAAD(Buffer.from("support:v1:" + id));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return JSON.parse(
    Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString(
      "utf8",
    ),
  ) as T;
}
