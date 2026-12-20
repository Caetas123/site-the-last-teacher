import { fileTypeFromBuffer } from "file-type";
import type { MediaType } from "@/lib/contracts";

export const mediaSampleSize = 8192;

export async function matchesMedia(data: Uint8Array, type: MediaType, fileSize: number) {
  const value = Buffer.from(data);
  if (value.length < 12) return false;
  try {
    const detected = await fileTypeFromBuffer(value);
    if (detected?.mime !== type) return false;
  } catch {
    return false;
  }
  if (type === "image/png")
    return (
      value.length >= 33 &&
      value.readUInt32BE(8) === 13 &&
      value.toString("latin1", 12, 16) === "IHDR" &&
      value.readUInt32BE(16) > 0 &&
      value.readUInt32BE(20) > 0
    );
  if (type === "image/webp")
    return (
      value.length >= 20 &&
      value.readUInt32LE(4) + 8 === fileSize &&
      ["VP8 ", "VP8L", "VP8X"].includes(value.toString("latin1", 12, 16))
    );
  if (type === "video/mp4") {
    const boxSize = value.readUInt32BE(0);
    return boxSize >= 16 && boxSize % 4 === 0 && boxSize + 8 <= fileSize;
  }
  return true;
}
