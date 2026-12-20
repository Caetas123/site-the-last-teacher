import { mkdir, open, rm, stat, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { Fault, qa, supabase } from "./infrastructure";
import { fingerprint, safeEqual } from "./crypto";
import { matchesMedia, mediaSampleSize } from "./media-signature";
import type { MediaType } from "@/lib/contracts";
export const bucket = "support-media";
export type StoredFile = {
  id: string;
  object_key: string;
  media_type: MediaType;
  size_bytes: number;
  ready: boolean;
  rejected: boolean;
};
type Validation = "ready" | "pending" | "rejected";

function fixturePath(key: string) {
  if (
    !qa() ||
    !process.env.TLT_QA_STORAGE ||
    !/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(png|jpg|webp|mp4|webm)$/.test(key)
  )
    throw new Fault("invalid_file", 404);
  return resolve(process.env.TLT_QA_STORAGE, key);
}
function fixtureSig(mode: string, key: string, expiry: number) {
  return fingerprint(`fixture:${mode}:${key}:${expiry}`);
}
function fixtureUrl(mode: string, key: string) {
  const expiry = Date.now() + 300000;
  return `/api/fixture/${mode}?key=${encodeURIComponent(key)}&expiry=${expiry}&proof=${fixtureSig(mode, key, expiry)}`;
}
export async function fixtureAccess(request: Request, mode: string) {
  if (!qa()) throw new Fault("not_found", 404);
  const params = new URL(request.url).searchParams;
  const key = params.get("key") ?? "",
    expiry = Number(params.get("expiry")),
    proof = params.get("proof") ?? "";
  if (!(expiry > Date.now()) || !safeEqual(proof, fixtureSig(mode, key, expiry)))
    throw new Fault("invalid_file", 403);
  const file = fixturePath(key);
  if (mode === "put") {
    if (request.method !== "PUT" || Number(request.headers.get("content-length")) > 25000000)
      throw new Fault("size", 413);
    const bytes = Buffer.from(await request.arrayBuffer());
    if (bytes.length > 25000000) throw new Fault("size", 413);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, bytes, { flag: "wx" });
    return new Response(null, { status: 204 });
  }
  if (mode === "get" && request.method === "GET") {
    const { readFile } = await import("node:fs/promises");
    return new Response(new Uint8Array(await readFile(file)), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": "attachment",
        "Cache-Control": "private, no-store",
      },
    });
  }
  throw new Fault("not_found", 404);
}

export async function signUpload(objectKey: string) {
  if (qa()) return fixtureUrl("put", objectKey);
  const { data, error } = await supabase()
    .storage.from(bucket)
    .createSignedUploadUrl(objectKey, { upsert: false });
  if (error || !data) throw new Fault("upload_unavailable", 503);
  return data.signedUrl;
}
export async function signDownload(objectKey: string) {
  if (qa()) return fixtureUrl("get", objectKey);
  const { data, error } = await supabase()
    .storage.from(bucket)
    .createSignedUrl(objectKey, 60, { download: true });
  if (error || !data) throw new Fault("attachment_unavailable", 404);
  return data.signedUrl;
}
export async function validateStored(file: StoredFile): Promise<Validation> {
  if (qa()) {
    const path = fixturePath(file.object_key);
    try {
      if ((await stat(path)).size !== file.size_bytes) return "rejected";
      const handle = await open(path, "r");
      try {
        const sample = Buffer.alloc(mediaSampleSize);
        const { bytesRead } = await handle.read(sample);
        return (await matchesMedia(sample.subarray(0, bytesRead), file.media_type, file.size_bytes))
          ? "ready"
          : "rejected";
      } finally {
        await handle.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return "pending";
      throw error;
    }
  }
  const storage = supabase().storage.from(bucket);
  const { data: info, error } = await storage.info(file.object_key);
  if (error || !info) return "pending";
  if (Number(info.size) !== file.size_bytes || info.contentType?.split(";")[0] !== file.media_type)
    return "rejected";
  const { data, error: signing } = await storage.createSignedUrl(file.object_key, 45);
  if (signing || !data) throw new Fault("upload_unavailable", 503);
  const result = await fetch(data.signedUrl, {
    headers: { Range: `bytes=0-${Math.min(file.size_bytes, mediaSampleSize) - 1}` },
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!result.ok || !result.body) return "pending";
  const reader = result.body.getReader();
  const samples: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (bytes < mediaSampleSize) {
      const chunk = await reader.read();
      if (chunk.done) break;
      const sample = chunk.value.subarray(0, mediaSampleSize - bytes);
      samples.push(sample);
      bytes += sample.length;
    }
  } finally {
    await reader.cancel();
  }
  return (await matchesMedia(Buffer.concat(samples), file.media_type, file.size_bytes))
    ? "ready"
    : "rejected";
}
export async function removeFiles(paths: string[]) {
  if (!paths.length) return;
  if (qa()) {
    await Promise.all(paths.map((path) => rm(fixturePath(path), { force: true })));
    return;
  }
  const { error } = await supabase().storage.from(bucket).remove(paths);
  if (error) throw new Fault("attachment_unavailable", 503);
}
