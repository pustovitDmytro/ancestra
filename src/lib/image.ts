const MAX_INPUT_BYTES = 20 * 1024 * 1024;

/** Downscale a picked image so a photo stays small in the tree, its history and IndexedDB */
export async function compressImage(file: File, maxSide = 512): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Not an image');
  if (file.size > MAX_INPUT_BYTES) throw new Error('Image is larger than 20 MB');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const webp = canvas.toDataURL('image/webp', 0.85);
  // Browsers without a WebP encoder silently return PNG.
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.85);
}
