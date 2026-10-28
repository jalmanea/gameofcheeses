// Pictures on questions. A picture is either a web link or a file the host picked, shrunk
// and stored inside the board as a data URL (so it travels with exports and works offline).

/** Longest side of a stored picture, in pixels. Big enough for a TV, small enough for browser storage. */
export const MAX_IMAGE_SIDE = 1000;
/** Longest picture link or stored picture kept from an imported board file. */
export const MAX_IMAGE_URL = 2_000_000;

/** Only web links and embedded pictures are allowed as a question's picture. */
export function isImageUrl(url: string): boolean {
  return /^https?:\/\/\S+$/i.test(url) || /^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=]+$/i.test(url);
}

/** The size to draw a picture at so that neither side is over `max`. */
export function fitWithin(width: number, height: number, max = MAX_IMAGE_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Shrinks a picked or pasted image file to a JPEG data URL. Rejects if it isn't a readable image. */
export async function imageFileToDataUrl(file: Blob): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const { width, height } = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  // JPEG has no transparency: put see-through pictures on white rather than black.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.8);
}
