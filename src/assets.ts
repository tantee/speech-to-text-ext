/** Downloads model files once and keeps them in the Cache API, so later visits load offline. */
const CACHE = 'stt-models-v1';

export type Progress = (loaded: number, total: number) => void;

export async function fetchAsset(url: string, onProgress?: Progress): Promise<ArrayBuffer> {
  let cache: Cache | undefined;
  try {
    cache = await caches.open(CACHE);
    const hit = await cache.match(url);
    if (hit) {
      const b = await hit.arrayBuffer();
      onProgress?.(b.byteLength, b.byteLength);
      return b;
    }
  } catch {
    cache = undefined; // no Cache API (e.g. insecure context): just download
  }
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`${url}: HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onProgress?.(loaded, total);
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

/** Download several files with one combined progress callback. */
export async function fetchAll(urls: string[], onProgress?: Progress): Promise<ArrayBuffer[]> {
  const loaded = new Array(urls.length).fill(0), total = new Array(urls.length).fill(0);
  const report = () => onProgress?.(loaded.reduce((a, b) => a + b, 0), total.reduce((a, b) => a + b, 0));
  return Promise.all(urls.map((u, i) => fetchAsset(u, (l, t) => { loaded[i] = l; total[i] = t; report(); })));
}

export async function clearModelCache(): Promise<void> {
  await caches.delete(CACHE);
  await caches.delete('openthai-asr-edge-v1'); // the first prototype's cache
}
