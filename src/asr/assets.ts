/** Downloads model files once and keeps them in the Cache API, so later visits load offline. */
export const MODEL_REPO = 'iapp/OpenThai2.1-ASR-Edge-20261205';
const BASE = `https://huggingface.co/${MODEL_REPO}/resolve/main/onnx/`;
const CACHE = 'openthai-asr-edge-v1';

export type Progress = (file: string, loaded: number, total: number) => void;

export async function fetchAsset(name: string, onProgress?: Progress): Promise<ArrayBuffer> {
  const url = BASE + name;
  let cache: Cache | undefined;
  try {
    cache = await caches.open(CACHE);
    const hit = await cache.match(url);
    if (hit) {
      const b = await hit.arrayBuffer();
      onProgress?.(name, b.byteLength, b.byteLength);
      return b;
    }
  } catch {
    cache = undefined; // no Cache API (e.g. insecure context): just download
  }
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`${name}: HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onProgress?.(name, loaded, total);
  }
  const out = new Uint8Array(loaded);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.byteLength; }
  try {
    await cache?.put(url, new Response(out.slice().buffer, { headers: { 'content-type': 'application/octet-stream' } }));
  } catch {
    /* quota exceeded: keep working without the cache */
  }
  return out.buffer;
}

export async function clearModelCache(): Promise<void> {
  await caches.delete(CACHE);
}
