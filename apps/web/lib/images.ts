import { api } from './api';

const MAX_WIDTH = 2560;

function readDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Could not read the file'));
    r.readAsDataURL(file);
  });
}

/**
 * Shrink large photos and mockups before upload: at most 2560px wide, WebP (keeps
 * transparency). SVG, GIF and small images go up untouched.
 */
export async function prepareImage(file: File): Promise<string> {
  const original = await readDataUrl(file);
  if (!/^image\/(png|jpeg|webp|avif)$/.test(file.type)) return original;
  const img = new Image();
  img.src = original;
  await img.decode();
  const scale = Math.min(1, MAX_WIDTH / img.naturalWidth);
  if (scale === 1 && file.size < 1.5 * 1024 * 1024) return original;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  const out = canvas.toDataURL('image/webp', 0.86);
  // Browsers without WebP encoding return PNG; keep whichever is smaller.
  return out.length < original.length ? out : original;
}

/** Prepare and upload one image; returns its public URL. */
export async function uploadFile(file: File): Promise<string> {
  return (await api.uploadImage(await prepareImage(file))).url;
}

/** Open the system file picker for one picture (undefined when cancelled). */
export function pickImage(): Promise<File | undefined> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.addEventListener('change', () => resolve(input.files?.[0]), { once: true });
    input.addEventListener('cancel', () => resolve(undefined), { once: true });
    input.click();
  });
}

/** A picked / dropped picture's src: uploaded to Storage, or kept inline when there is none (API offline). */
export async function imageSrc(file: File): Promise<string> {
  const data = await prepareImage(file);
  try {
    return (await api.uploadImage(data)).url;
  } catch {
    return data;
  }
}

/** Largest video clip the upload takes (the API's JSON limit is 25 MB, base64 adds a third). */
export const MAX_VIDEO_BYTES = 18 * 1024 * 1024;

/** Upload a short video clip (MP4 / WebM); returns its public URL. */
export async function uploadVideo(file: File): Promise<string> {
  if (!/^video\/(mp4|webm)$/.test(file.type)) throw new Error('Use an MP4 or WebM video');
  if (file.size > MAX_VIDEO_BYTES) throw new Error('The video is larger than 18 MB: paste a YouTube, Vimeo or Loom link instead');
  return (await api.uploadImage(await readDataUrl(file))).url;
}
