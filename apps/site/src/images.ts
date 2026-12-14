/** What image uploads share, as in core's apps/worker/src/images.ts (copied, trimmed to the types stills use). */
import { HttpError } from "./http.ts";

export type ImageType = "image/jpeg" | "image/png" | "image/webp";

/** Refuses a body whose declared length is above `max` before it is read into memory. */
export function assertBodySize(request: Request, max: number): void {
  const raw = request.headers.get("content-length");
  if (raw === null) return;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) throw new HttpError(400, "bad content-length");
  if (n > max) throw new HttpError(413, `request too large (at most ${Math.floor(max / (1024 * 1024))} MB)`);
}

/** JPEG, PNG or WebP by its magic bytes, else null. The type a client declares is never trusted. */
export function sniffImageType(head: Uint8Array): ImageType | null {
  const at = (i: number, ...bytes: number[]) => bytes.every((b, k) => head[i + k] === b);
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp"; // RIFF....WEBP
  return null;
}
