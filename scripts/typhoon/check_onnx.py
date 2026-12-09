"""Typhoon streaming: NeMo (reference) vs the exported graphs, on live-style input.

    python check_onnx.py MODEL.nemo ONNX_DIR clip.wav [...] [--int8] [--ref-out ref.json]

Both sides get audio in 100 ms pieces, as a microphone would; at each piece the features of all audio so far are
recomputed (per-feature normalisation over everything heard, as in typhoon-asr-streaming's live demo) and every
newly complete 1040 ms chunk goes through the encoder with the carried caches, then greedy RNN-T decoding.
The NeMo side uses CacheAwareStreamingAudioBuffer(pad_and_drop_preencoded=True) + conformer_stream_step.
"""
import json, logging, sys, warnings
import numpy as np, soundfile as sf, torch, onnxruntime as ort
warnings.filterwarnings("ignore"); logging.disable(logging.WARNING)
from nemo.collections.asr.models import ASRModel
from nemo.collections.asr.parts.utils.streaming_utils import CacheAwareStreamingAudioBuffer

src, d, *rest = sys.argv[1:]
int8 = "--int8" in rest
ref_out = rest[rest.index("--ref-out") + 1] if "--ref-out" in rest else None
clips = [c for c in rest if c.endswith(".wav")]
meta = json.load(open(f"{d}/meta.json"))
m = ASRModel.restore_from(src, map_location="cpu").eval()
m.preprocessor.featurizer.dither = 0.0
m.encoder.set_default_att_context_size([70, meta["latency_ms"] // 80])
m.encoder.setup_streaming_params(chunk_size=meta["latency_ms"] // 80, shift_size=meta["latency_ms"] // 80)
sfx = ".int8.onnx" if int8 else ".onnx"
enc = ort.InferenceSession(f"{d}/encoder{sfx}", providers=["CPUExecutionProvider"])
dec = ort.InferenceSession(f"{d}/decoder_joint{sfx}", providers=["CPUExecutionProvider"])
BLANK, MAXS, H = meta["blank_id"], meta["max_symbols"], meta["pred_hidden"]
CH, PRE, VALID = meta["chunk_frames"], meta["pre_encode_cache"], meta["valid_out_len"]


def nemo_live(x):
    """typhoon-asr-streaming demo StreamingSession, pad_and_drop_preencoded mode"""
    buf = CacheAwareStreamingAudioBuffer(model=m, online_normalization=False, pad_and_drop_preencoded=True)
    lc, lt, ln = m.encoder.get_initial_cache_state(batch_size=1)
    idx, step, hyp, pred, text, n = 0, 0, None, None, "", 0
    for end in list(range(1600, len(x), 1600)) + [len(x)]:
        final = end == len(x)
        buf.reset_buffer(); buf.append_audio(x[:end], stream_id=-1); total = buf.buffer.size(-1)
        buf.buffer_idx, buf.step = idx, step
        for ca, cl in buf:
            if not final and buf.buffer_idx > total: break
            with torch.no_grad():
                pred, texts, lc, lt, ln, hyp = m.conformer_stream_step(
                    processed_signal=ca, processed_signal_length=cl, cache_last_channel=lc, cache_last_time=lt,
                    cache_last_channel_len=ln, keep_all_outputs=buf.is_buffer_empty() if final else False,
                    previous_hypotheses=hyp, previous_pred_out=pred,
                    drop_extra_pre_encoded=m.encoder.streaming_cfg.drop_extra_pre_encoded, return_transcription=True)
            idx, step, n = buf.buffer_idx, buf.step, n + 1
            text = texts[0].text if hasattr(texts[0], "text") else texts[0]
    return text


def onnx_live(x):
    """the loop the browser runs, on the exported graphs (features from NeMo's preprocessor)"""
    lc = np.zeros([1] + meta["cache_last_channel"][:1] + meta["cache_last_channel"][2:], np.float32)  # [1, 17, 70, 512]
    lt = np.zeros([1, meta["cache_last_time"][0]] + meta["cache_last_time"][2:], np.float32)          # [1, 17, 512, 8]
    ln = np.zeros(1, np.int64)
    h = np.zeros((1, 1, H), np.float32); c = np.zeros_like(h); tok = BLANK; out = []; idx = 0
    for end in list(range(1600, len(x), 1600)) + [len(x)]:
        final = end == len(x)
        with torch.no_grad():
            f, fl = m.preprocessor(input_signal=torch.from_numpy(x[:end])[None], length=torch.tensor([end]))
        # NeMo's buffer counts every frame of the feature tensor: the stated length (len // hop) plus one frame,
        # zero after normalisation, from the centred STFT
        f = f.numpy(); total = f.shape[-1]
        while idx < total:
            if not final and idx + CH > total: break
            chunk = f[:, :, idx:idx + CH]
            if chunk.shape[-1] < 8: break        # NeMo's sampling_frames: too short to give an output frame
            pre = f[:, :, max(0, idx - PRE):idx]
            pre = np.concatenate([np.zeros((1, f.shape[1], PRE - pre.shape[-1]), np.float32), pre], -1)
            sig = np.concatenate([pre, chunk], -1)
            L = min(total - idx + PRE, sig.shape[-1])
            e, el, lc, lt, ln = enc.run(None, {"audio_signal": sig, "length": np.array([L], np.int64),
                                               "cache_last_channel": lc, "cache_last_time": lt, "cache_last_channel_len": ln})
            last = final and idx + CH >= total
            T = int(el[0]) if last else min(int(el[0]), VALID)
            for t in range(T):
                for _ in range(MAXS):
                    lo, _, h2, c2 = dec.run(None, {"encoder_outputs": e[:, :, t:t + 1], "targets": np.array([[tok]], np.int32),
                                                    "target_length": np.array([1], np.int32), "input_states_1": h, "input_states_2": c})
                    k = int(lo[0, 0, 0].argmax())
                    if k == BLANK: break
                    out.append(k); tok, h, c = k, h2, c2
            idx += CH
    return m.tokenizer.ids_to_text(out)


ref = {}
for p in clips:
    x, sr = sf.read(p, dtype="float32"); assert sr == 16000
    a, b = nemo_live(x), onnx_live(x)
    ref[p.split("/")[-1]] = {"stream": a}
    print(("SAME " if a == b else "DIFF ") + p.split("/")[-1] + "\n  nemo: " + a + ("" if a == b else "\n  onnx: " + b))
if ref_out: json.dump(ref, open(ref_out, "w"), ensure_ascii=False, indent=1)
