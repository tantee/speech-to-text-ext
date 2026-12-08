# Thai speech to text in the browser

A client-side prototype that runs [OpenThai2.1 ASR Edge](https://huggingface.co/iapp/OpenThai2.1-ASR-Edge-20261205)
(33M-parameter FastConformer, CTC head) with `onnxruntime-web`. Audio never leaves the device.

```bash
pnpm install
pnpm dev        # http://localhost:5173
pnpm build && pnpm preview
```

The first visit downloads `ctc.onnx` (117 MB) plus three small files straight from Hugging Face and keeps
them in the Cache API; later visits load in about a second. Record from the microphone, pick a file or drop one
on the page. Any sample rate or format the browser can decode works; recordings longer than 28 s are cut at pauses.

## How it works

| File | What it does |
|---|---|
| `src/asr/frontend.ts` | NeMo log-mel features, a port of `Frontend` in the model's `onnx/edge_onnx.py` |
| `src/asr/npz.ts` | Reads the filterbank and window from `frontend.npz` |
| `src/asr/tokenizer.ts` | Reads the piece table from `tokenizer.model` (protobuf) and decodes ids to text |
| `src/asr/ctc.ts` | Greedy CTC decoding |
| `src/asr/segment.ts` | `split_at_pauses` port for long audio |
| `src/asr/engine.ts` | Ties it together; ORT is injected so tests run the same code in Node |
| `src/worker.ts` | Loads the model and transcribes off the main thread |
| `src/asr/assets.ts` | Download with progress, Cache API storage |

Multi-threaded WASM needs a cross-origin isolated page, so any host must send
`Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` (set for `dev` and
`preview` in `vite.config.ts`). Without them it falls back to one thread. `scripts/copy-ort.mjs` copies ORT's
WASM runtime to `public/ort/`, because its thread workers must load its own `.mjs` file, not our bundled worker.
Open `/?threads=1` to force a single thread.

## Tests

`pnpm test` runs the unit tests. The parity test compares features and text with the model's own Python runner
and runs only when given local files:

```bash
# onnx/ folder from the model repo, and WAVs (16 kHz mono PCM16) + ref.json + <wav>.feats.f32 written by a
# script that calls edge_onnx.EdgeASR(head="ctc") — see test/parity.test.ts
ASR_MODEL_DIR=/path/to/onnx ASR_REF_DIR=/path/to/ref pnpm test
```

## Licence

The model is under the OpenThai Community License 1.0: free for research and personal use, and for commercial
use by organisations earning (or, for public bodies, budgeting) USD 10 million a year or less. Larger
organisations need an enterprise licence from iApp Technology. This repo does not redistribute model files.
