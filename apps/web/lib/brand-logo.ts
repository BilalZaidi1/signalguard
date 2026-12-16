/** Agency logos live in a public Supabase Storage bucket that only server code writes to. */
export const BRAND_LOGO_BUCKET = "brand-logos";
export const BRAND_LOGO_MAX_BYTES = 512 * 1024;

export type LogoType = { ext: "png" | "jpg" | "webp"; contentType: "image/png" | "image/jpeg" | "image/webp" };

/** Trust the file's bytes, not its name or the browser's claimed type. SVG is refused: it can carry scripts. */
export function sniffLogoType(bytes: Uint8Array): LogoType | null {
  const b = bytes;
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) {
    return { ext: "png", contentType: "image/png" };
  }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", contentType: "image/jpeg" };
  if (
    b.length >= 12 &&
    String.fromCharCode(b[0]!, b[1]!, b[2]!, b[3]!) === "RIFF" &&
    String.fromCharCode(b[8]!, b[9]!, b[10]!, b[11]!) === "WEBP"
  ) {
    return { ext: "webp", contentType: "image/webp" };
  }
  return null;
}

function publicPrefix(): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
  return base ? `${base}/storage/v1/object/public/${BRAND_LOGO_BUCKET}/` : null;
}

/** Only ever render logos from our own bucket, whatever ends up in the database. */
export function safeBrandLogoUrl(url: string | null | undefined): string | null {
  const prefix = publicPrefix();
  if (!url || !prefix || !url.startsWith(prefix)) return null;
  const path = url.slice(prefix.length);
  return /^[0-9a-f-]{36}\/[a-z0-9]{8,32}\.(png|jpg|webp)$/.test(path) ? url : null;
}

/** The object path inside the bucket for a URL produced by safeBrandLogoUrl, for deleting old logos. */
export function brandLogoPath(url: string | null | undefined): string | null {
  const safe = safeBrandLogoUrl(url);
  const prefix = publicPrefix();
  return safe && prefix ? safe.slice(prefix.length) : null;
}
