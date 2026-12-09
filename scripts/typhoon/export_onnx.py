"""Export Typhoon ASR Streaming 115M (typhoon-ai/typhoon-asr-streaming-115m, CC BY 4.0) for onnxruntime-web.

    python export_onnx.py MODEL.nemo OUT_DIR [--chunk 13] [--int8]

Writes encoder.onnx (cache-aware streaming FastConformer, one chunk per call), decoder_joint.onnx (RNN-T prediction
net + joint, one step per call), frontend.npz (mel filterbank and window), tokenizer.model and meta.json.
The stream runs in NeMo's `pad_and_drop_preencoded` mode: every chunk, the first included, carries the
pre-encode cache (zeros at the start), so one encoder graph serves all chunks.
Changes from the original: format conversion only (and int8 MatMul weights with --int8).
"""
import glob, json, logging, os, shutil, sys, tarfile, tempfile, warnings
import numpy as np, torch
warnings.filterwarnings("ignore"); logging.disable(logging.WARNING)
from nemo.collections.asr.models import ASRModel

src, out = sys.argv[1], sys.argv[2]
chunk = int(sys.argv[sys.argv.index("--chunk") + 1]) if "--chunk" in sys.argv else 13
os.makedirs(out, exist_ok=True)
m = ASRModel.restore_from(src, map_location="cpu").eval()
m.encoder.set_default_att_context_size([70, chunk])
m.encoder.setup_streaming_params(chunk_size=chunk, shift_size=chunk)  # left context: the trained 70 frames (export resets it anyway)
cfg = m.encoder.streaming_cfg
m.set_export_config({"cache_support": "True"})
m.export(os.path.join(out, "model.onnx"), check_trace=False, onnx_opset_version=17)
for f in glob.glob(os.path.join(out, "*-model.onnx")):
    os.replace(f, os.path.join(out, os.path.basename(f).split("-")[0] + ".onnx"))

fz = m.preprocessor.featurizer
np.savez(os.path.join(out, "frontend.npz"), fb=fz.fb[0].float().numpy(), window=fz.window.float().numpy())
with tempfile.TemporaryDirectory() as d:
    tarfile.open(src).extractall(d)
    shutil.copy(glob.glob(os.path.join(d, "*_tokenizer.model"))[0], os.path.join(out, "tokenizer.model"))
lc, lt, _ = m.encoder.get_initial_cache_state(batch_size=1)
meta = dict(
    sample_rate=16000, n_fft=fz.n_fft, hop=fz.hop_length, win=fz.win_length, preemph=float(fz.preemph or 0),
    mag_power=float(fz.mag_power), log_guard=float(fz.log_zero_guard_value_fn(torch.zeros(1)) if callable(getattr(fz, "log_zero_guard_value_fn", None)) else fz.log_zero_guard_value),
    n_mels=int(fz.nfilt), normalize=m.cfg.preprocessor.normalize,
    chunk_frames=int(cfg.chunk_size[1]), shift_frames=int(cfg.shift_size[1]), pre_encode_cache=int(cfg.pre_encode_cache_size[1]),
    valid_out_len=int(cfg.valid_out_len), cache_last_channel=list(lc.shape), cache_last_time=list(lt.shape),
    vocab_size=m.tokenizer.vocab_size, blank_id=m.tokenizer.vocab_size, max_symbols=10,
    pred_hidden=m.decoder.pred_hidden, pred_layers=m.decoder.pred_rnn_layers, latency_ms=chunk * 80,
)
json.dump(meta, open(os.path.join(out, "meta.json"), "w"), indent=1)
print(json.dumps(meta))

import onnx
for g in ("encoder", "decoder_joint"):
    mo = onnx.load(os.path.join(out, g + ".onnx"), load_external_data=False)
    print(g, [(i.name, [d.dim_param or d.dim_value for d in i.type.tensor_type.shape.dim]) for i in mo.graph.input],
          "->", [(o.name, [d.dim_param or d.dim_value for d in o.type.tensor_type.shape.dim]) for o in mo.graph.output])
if "--int8" in sys.argv:
    from onnxruntime.quantization import QuantType, quantize_dynamic
    for g in ("encoder", "decoder_joint"):
        quantize_dynamic(os.path.join(out, g + ".onnx"), os.path.join(out, g + ".int8.onnx"), weight_type=QuantType.QInt8, op_types_to_quantize=["MatMul"])
for f in sorted(os.listdir(out)): print(f, round(os.path.getsize(os.path.join(out, f)) / 1e6, 1), "MB")
