/**
 * Background removal in the browser (@imgly/background-removal, an ONNX model run in WebAssembly / WebGPU).
 * The picture never leaves the browser; the model (~40 MB, cached by the browser afterwards) is fetched from
 * IMG.LY's CDN the first time. Loaded only when used, so it adds nothing to the editor's bundle.
 */
export interface CutProgress {
  /** download = the model (first time only), process = the model working on the picture. */
  phase: 'download' | 'process';
  /** 0–1 within the phase, from the library's own counters. */
  share: number;
}

export async function removeBackgroundOf(src: string, onProgress?: (p: CutProgress) => void): Promise<string> {
  const input = await fetch(src).then((r) => {
    if (!r.ok) throw new Error('Could not load the picture');
    return r.blob();
  });
  const { removeBackground } = await import('@imgly/background-removal');
  // The model comes in several files: add them up for one download figure.
  const files = new Map<string, { done: number; total: number }>();
  const out = await removeBackground(input, {
    model: 'isnet_fp16',
    output: { format: 'image/png', quality: 1 },
    progress: (key, current, total) => {
      if (key.startsWith('fetch:')) {
        files.set(key, { done: current, total });
        let done = 0;
        let all = 0;
        for (const f of files.values()) {
          done += f.done;
          all += f.total;
        }
        onProgress?.({ phase: 'download', share: all ? done / all : 0 });
      } else if (key.startsWith('compute:')) {
        onProgress?.({ phase: 'process', share: total ? current / total : 0 });
      }
    },
  });
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error('Could not read the result'));
    r.readAsDataURL(out);
  });
}
