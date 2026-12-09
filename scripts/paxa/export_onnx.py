"""Export Paxa PoopeyASR-50M (paxalabs/paxa-poopeyasr-50m) to ONNX graphs for onnxruntime-web.

    python export_onnx.py MODEL_DIR OUT_DIR [--int8]

MODEL_DIR holds config.json, model.safetensors and infer.py (hf download paxalabs/paxa-poopeyasr-50m).
The streaming loop of infer.py stays in TypeScript (src/models/paxa/); only its tensor maths becomes ONNX:

  front.onnx    mel rows [1, M, 128], olen, base       -> front output [1, T, df]     (Net.front)
  pos.onnx      front output [1, L, df]                -> + positional conv            (Net.frames / Stream._read)
  frames.onnx   h [1, Q, df], cache [lf, 1, P, df], mask [1, 1, Q, P + Q]
                                                        -> fnorm(blocks) [1, Q, df], block inputs [lf, 1, Q, df]
  cut.onnx      [N, 2 df]                              -> [N, 2] syllable-end logits   (Cut)
  read.onnx     h [1, T, df], seg [T], kidx [K]        -> logits [K * upmax, nch + 1], keep [K * upmax]
                (Net.read, but every place of the [K, upmax] grid is computed and the character blocks mask the
                 unused places as keys; the caller keeps the places where keep is true, which gives Net.read's order)

Changes from the original: the graphs above are a re-arrangement for export; weights are unchanged (and, with --int8,
MatMul weights are quantized to int8 with onnxruntime's dynamic quantization). Licence of the weights: CC BY-SA 4.0,
credit "Paxa PoopeyASR by Paxa Labs" (https://huggingface.co/paxalabs/paxa-poopeyasr-50m).
"""
import json, os, shutil, sys
import torch, torch.nn as nn, torch.nn.functional as F

model_dir, out_dir = sys.argv[1], sys.argv[2]
sys.path.insert(0, model_dir)
from infer import Model  # noqa: E402

torch.manual_seed(0)
m = Model.load(model_dir, device="cpu", weights="fp32")
net, cfg = m.net, m.cfg
df, lf = cfg["df"], cfg["lf"]
os.makedirs(out_dir, exist_ok=True)
D = torch.export.Dim


class Front(nn.Module):
    def forward(self, x, olen, base):
        h = F.relu(net.c1(x[:, None])); T = h.shape[2]
        valid = (base + torch.arange(T) < olen)[None, None, :, None]
        h = F.relu(net.c2(h * valid.to(h.dtype)))
        return net.proj(h.permute(0, 2, 1, 3).reshape(1, T, -1))


class Pos(nn.Module):
    def forward(self, pr):
        L = pr.shape[1]
        return pr + F.gelu(net.pos(pr.transpose(1, 2))[..., :L]).transpose(1, 2)


class Frames(nn.Module):
    def forward(self, h, cache, mask):
        inps = []
        for i, b in enumerate(net.fblocks):
            inps.append(h); h = b(h, mask, cache[i])
        return net.fnorm(h), torch.stack(inps)


class Cut(nn.Module):
    def forward(self, p):
        return net.cut(p)


class Read(nn.Module):
    def forward(self, h, seg, kidx):
        c = cfg; K = kidx.shape[0]; upmax = c["upmax"]
        w = net.q(h[0]); oh = (seg[:, None] == kidx[None, :]).float()                 # [T, nq], [T, K]
        e = torch.where(oh[..., None] > 0, w[:, None, :], torch.full_like(w[:, None, :], -1e30))
        a = torch.softmax(e, 0) * oh[..., None]
        cc = torch.einsum("tkq,td->kqd", a, h[0]).reshape(K, -1)
        nfr = oh.sum(0).long()
        z = net.to_b(cc[None]) + net.dur(nfr.clamp(max=63))[None]
        z = z + F.gelu(net.bpos(z.transpose(1, 2))).transpose(1, 2)
        for b in net.bblocks: z = b(z, None)
        z = net.bnorm(z)[0]
        pl = torch.clamp(c["up"] + 2 * torch.div(nfr, 12, rounding_mode="floor"), max=upmax)
        u = net.cproj(z)[:, None, :] + net.rep[None]                                  # [K, upmax, dc]
        keep = (torch.arange(upmax)[None] < pl[:, None]).reshape(-1)                  # [K * upmax]
        p = u.reshape(1, K * upmax, -1); mask = keep[None, None, None, :]
        for b in net.cblocks: p = b(p, mask)
        return net.ch(net.cnorm(p))[0], keep


def export(mod, args, names, outs, shapes, name):
    path = os.path.join(out_dir, name)
    torch.onnx.export(mod.eval(), args, path, input_names=names, output_names=outs, dynamic_shapes=shapes,
                      dynamo=True, opset_version=18, external_data=False)
    print("wrote", path, round(os.path.getsize(path) / 1e6, 1), "MB")


T, M, Q, P, L, N, K = D("T", min=2), D("M", min=4), D("Q", min=1), D("P", min=0), D("L", min=1), D("N", min=1), D("K", min=1)
with torch.no_grad():
    export(Front(), (torch.randn(1, 64, 128), torch.tensor(30), torch.tensor(0)), ["x", "olen", "base"], ["p"],
           ({1: M}, None, None), "front.onnx")
    export(Pos(), (torch.randn(1, 40, df),), ["pr"], ["h"], ({1: L},), "pos.onnx")
    export(Frames(), (torch.randn(1, 32, df), torch.randn(lf, 1, 50, df), torch.ones(1, 1, 32, 82, dtype=torch.bool)),
           ["h", "cache", "mask"], ["hn", "inps"], ({1: Q}, {2: P}, {2: Q, 3: D("PQ", min=1)}), "frames.onnx")
    export(Cut(), (torch.randn(20, 2 * df),), ["p"], ["logits"], ({0: N},), "cut.onnx")
    export(Read(), (torch.randn(1, 60, df), torch.randint(0, 9, (60,)).sort().values, torch.arange(9)),
           ["h", "seg", "kidx"], ["logits", "keep"], ({1: T}, {0: T}, {0: K}), "read.onnx")

json.dump({k: cfg[k] for k in ("df", "lf", "nq", "up", "upmax", "nch", "chars", "chunk_ms", "sample_rate")},
          open(os.path.join(out_dir, "config.json"), "w"), ensure_ascii=False)
for f in ("LICENSE", "NOTICE"):
    if os.path.exists(os.path.join(model_dir, f)): shutil.copy(os.path.join(model_dir, f), out_dir)

if "--int8" in sys.argv:
    from onnxruntime.quantization import QuantType, quantize_dynamic
    for g in ("front", "pos", "frames", "cut", "read"):
        src = os.path.join(out_dir, g + ".onnx"); dst = os.path.join(out_dir, g + ".int8.onnx")
        quantize_dynamic(src, dst, weight_type=QuantType.QInt8, op_types_to_quantize=["MatMul"])
        print("wrote", dst, round(os.path.getsize(dst) / 1e6, 1), "MB")
