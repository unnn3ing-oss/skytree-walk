// Fetch the exported scene, reporting progress.
async function fetchBytes(url, onBytes) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader(), chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    if (total) onBytes(Math.min(got / total, 1));
  }
  return new Blob(chunks);
}

// Atlas alpha is a surface code, not transparency: keep the raw bytes.
const image = blob => createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });

export async function loadScene(onProgress) {
  const manifest = await (await fetchBytes('data/manifest.json', () => {})).text().then(JSON.parse);
  let buffer = await fetchBytes('data/scene.bin.gz', f => onProgress(f * 0.85));
  const head = new Uint8Array(await buffer.slice(0, 2).arrayBuffer());
  if (head[0] === 0x1f && head[1] === 0x8b)                     // some hosts unzip on the way; only do it once
    buffer = await new Response(buffer.stream().pipeThrough(new DecompressionStream('gzip'))).blob();
  const [atlas, rooms] = await Promise.all(['atlas', 'rooms'].map(n => fetchBytes(`data/${n}.png`, () => {}).then(image)));
  onProgress(0.9);
  return { manifest, buffer: await buffer.arrayBuffer(), atlas, rooms };
}

const TYPES = { uint8: Uint8Array, int16: Int16Array, uint16: Uint16Array, uint32: Uint32Array, float32: Float32Array };
export const view = (buffer, ref) => new TYPES[ref.dtype](buffer, ref.offset, ref.length);
