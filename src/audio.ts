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

/** Live microphone as 16 kHz mono chunks of 100 ms. Returns a function that stops it. */
export async function startMic(onChunk: (samples: Float32Array) => void): Promise<() => Promise<void>> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const ctx = new AudioContext();
  await ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}capture-worklet.js`);
  const src = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, 'capture-16k');
  node.port.onmessage = (e: MessageEvent<Float32Array>) => onChunk(e.data);
  src.connect(node);
  // a silent path to the speakers keeps the worklet running in every browser
  const mute = ctx.createGain(); mute.gain.value = 0; node.connect(mute).connect(ctx.destination);
  return async () => {
    node.port.onmessage = null;
    src.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    await ctx.close();
  };
}
