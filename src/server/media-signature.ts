import type { MediaType } from "@/lib/contracts";

export function matchesMedia(data: Uint8Array, type: MediaType): boolean {
  const value = Buffer.from(data);
  const has = (head: number[], at = 0) => head.every((byte, index) => value[index + at] === byte);
  switch (type) {
    case "image/png":
      return has([137, 80, 78, 71, 13, 10, 26, 10]) && value.toString("ascii", 12, 16) === "IHDR";
    case "image/jpeg":
      return has([255, 216, 255]);
    case "image/webp":
      return value.toString("ascii", 0, 4) === "RIFF" && value.toString("ascii", 8, 12) === "WEBP";
    case "video/mp4":
      return (
        value.toString("ascii", 4, 8) === "ftyp" &&
        value.length >= 16 &&
        value.readUInt32BE(0) >= 16
      );
    case "video/webm":
      return has([26, 69, 223, 163]) && value.subarray(0, 512).includes(Buffer.from("webm"));
  }
}
