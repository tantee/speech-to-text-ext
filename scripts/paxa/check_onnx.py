"""Check the exported graphs against PyTorch on real inputs captured while infer.py transcribes clips
(whole clip and live stream).   python check_onnx.py MODEL_DIR ONNX_DIR clip.wav [...] [--int8]"""
import sys, numpy as np, torch, soundfile as sf, onnxruntime as ort
model_dir, onnx_dir, *rest = sys.argv[1:]
int8 = "--int8" in rest; clips = [c for c in rest if not c.startswith("--")]
sys.path.insert(0, model_dir)
from infer import Model
m = Model.load(model_dir, device="cpu"); net = m.net
sfx = ".int8.onnx" if int8 else ".onnx"
S = {g: ort.InferenceSession(f"{onnx_dir}/{g}{sfx}", providers=["CPUExecutionProvider"]) for g in ("front", "pos", "frames", "cut", "read")}
cap = {"front": [], "pos": [], "frames": [], "cut": [], "read": []}

of, oc, orr = net.front, net.cut.forward, net.read
net.front = lambda x, olen, base=0: (cap["front"].append((x, olen, base, r := of(x, olen, base))), r)[1]
net.cut.forward = lambda p: (cap["cut"].append((p, r := oc(p))), r)[1]
net.read = lambda h, seg, n: (cap["read"].append((h, seg, n, r := orr(h, seg, n))), r)[1]
blk = {}
net.fblocks[0].register_forward_pre_hook(lambda mod, a: blk.update(h=a[0], mask=a[1], caches=[]))
for b in net.fblocks:
    b.register_forward_pre_hook(lambda mod, a: blk.setdefault("caches", []).append(a[2] if len(a) > 2 else None))
net.fnorm.register_forward_hook(lambda mod, a, out: cap["frames"].append((blk["h"], blk["mask"], list(blk["caches"]), out)))
pos_hook = net.pos.register_forward_hook(lambda mod, a, out: cap["pos"].append(a[0].transpose(1, 2)))

for c in clips:
    x, sr = sf.read(c, dtype="float32"); assert sr == 16000
    m.transcribe(x); m.transcribe(x, stream=True)

def diff(a, b): return float(np.max(np.abs(np.asarray(a, np.float32) - np.asarray(b, np.float32)))) if np.size(a) else 0.0
worst = {k: 0.0 for k in cap}; flips = {"cut": 0, "read": 0}; total = {"cut": 0, "read": 0}
for x, olen, base, r in cap["front"]:
    o = S["front"].run(None, {"x": x.numpy(), "olen": np.array(olen, np.int64), "base": np.array(base, np.int64)})[0]
    worst["front"] = max(worst["front"], diff(o, r))
pos_hook.remove()
for pr in list(cap["pos"]):
    want = pr + torch.nn.functional.gelu(net.pos(pr.transpose(1, 2))[..., :pr.shape[1]]).transpose(1, 2)
    worst["pos"] = max(worst["pos"], diff(S["pos"].run(None, {"pr": pr.numpy()})[0], want.detach()))
for h, mask, caches, r in cap["frames"]:
    Q = h.shape[1]
    cache = torch.stack([c if c is not None else torch.zeros(1, 0, h.shape[2]) for c in caches]).numpy()
    P = cache.shape[2]
    mk = (torch.ones(1, 1, Q, P + Q, dtype=torch.bool) if mask is None else mask.expand(1, 1, Q, P + Q)).numpy()
    o = S["frames"].run(None, {"h": h.numpy(), "cache": cache, "mask": mk})[0]
    worst["frames"] = max(worst["frames"], diff(o, r))
for p, r in cap["cut"]:
    o = S["cut"].run(None, {"p": p.numpy()})[0]
    worst["cut"] = max(worst["cut"], diff(o, r)); flips["cut"] += int(((o > 0) != (r.numpy() > 0)).sum()); total["cut"] += r.numel()
for h, seg, n, (r, slot) in cap["read"]:
    lo, keep = S["read"].run(None, {"h": h.numpy(), "seg": seg.numpy().astype(np.int64), "kidx": np.arange(n, dtype=np.int64)})
    lo = lo[keep]
    worst["read"] = max(worst["read"], diff(lo, r)); flips["read"] += int((lo.argmax(-1) != r.numpy().argmax(-1)).sum()); total["read"] += len(r)
print("graph calls:", {k: len(v) for k, v in cap.items()})
print("max |onnx - torch|:", {k: round(v, 5) for k, v in worst.items()})
print("decision flips (cut verdicts, read argmax):", flips, "of", total)
