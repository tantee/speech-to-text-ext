/** Decode any browser-supported audio (file or recording) to 16 kHz mono float32. */
export async function decodeTo16kMono(data: ArrayBuffer, sampleRate = 16000): Promise<Float32Array> {
  const ctx = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(data);
  } finally {
    void ctx.close();
  }
  const frames = Math.ceil(decoded.duration * sampleRate);
  const off = new OfflineAudioContext(1, Math.max(frames, 1), sampleRate);
  const src = off.createBufferSource();
  src.buffer = decoded; // multi-channel input is down-mixed to the single output channel
  src.connect(off.destination);
  src.start();
  const out = await off.startRendering();
  return out.getChannelData(0);
}
