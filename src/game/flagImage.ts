/** Only self-contained raster data is allowed inside exported flag SVGs. */
export const isFlagImage = (src: string): boolean => /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(src);

export interface UploadedFlagImage { src: string; aspect: number }

/** Browser-only decoding rasterizes SVGs too, stripping scripts and external references. */
export async function readFlagImage(file: File): Promise<UploadedFlagImage> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("Empty image");
    const scale = Math.min(1, 1024 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Image processing unavailable");
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { src: canvas.toDataURL("image/png"), aspect: image.naturalWidth / image.naturalHeight };
  } catch {
    throw new Error("Could not open this image. Try PNG, JPG, WebP, GIF or SVG.");
  } finally { URL.revokeObjectURL(url); }
}