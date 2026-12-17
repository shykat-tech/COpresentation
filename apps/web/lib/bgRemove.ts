/**
 * Background removal in the browser (@imgly/background-removal, an ONNX model run in WebAssembly / WebGPU).
 * The picture never leaves the browser; the model (~40 MB, cached by the browser afterwards) is fetched from
 * IMG.LY's CDN the first time. Loaded only when used, so it adds nothing to the editor's bundle.
 */
export async function removeBackgroundOf(src: string, onProgress?: (share: number) => void): Promise<string> {
  const input = await fetch(src).then((r) => {
    if (!r.ok) throw new Error('Could not load the picture');
    return r.blob();
  });
  const { removeBackground } = await import('@imgly/background-removal');
  const out = await removeBackground(input, {
    model: 'isnet_fp16',
    output: { format: 'image/png', quality: 1 },
    progress: (key, current, total) => {
      if (key.startsWith('fetch') && total) onProgress?.(Math.min(0.95, current / total));
    },
  });
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error('Could not read the result'));
    r.readAsDataURL(out);
  });
}
