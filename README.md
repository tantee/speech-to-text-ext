# Thai speech to text in the browser

Live and file transcription with small speech recognition models that run on the CPU inside the browser
(`onnxruntime-web`, WebAssembly). Audio never leaves the device. A benchmark page compares the models on a test set
with the metrics of [thai-codeswitch-asr](https://github.com/jjordanxstw/thai-codeswitch-asr).

| Model | Size | Live mode | Languages | Licence |
|---|---|---|---|---|
| [Paxa PoopeyASR 50M](https://huggingface.co/paxalabs/paxa-poopeyasr-50m) | 50.5M (54 MB int8, 207 MB fp32) | native stream, 640 ms chunks | Thai + English | CC BY-SA 4.0 |
| [Typhoon ASR Streaming 115M](https://huggingface.co/typhoon-ai/typhoon-asr-streaming-115m) | 115M (193 MB int8, 483 MB fp32) | native stream, 1040 ms chunks | Thai, light English | CC BY 4.0 |
| [OpenThai2.1 ASR Edge](https://huggingface.co/iapp/OpenThai2.1-ASR-Edge-20261205) | 33M (117 MB) | cut at pauses, with partial guesses | Thai | OpenThai Community 1.0 |

```bash
pnpm install
pnpm dev                     # http://localhost:5173 (live), /bench.html (benchmark)
pnpm build && pnpm preview   # production build on http://localhost:4173
```

OpenThai loads straight from Hugging Face. Paxa's weights are gated and Typhoon publishes only a `.nemo` file, so
both are converted once and served from `public/models/` (git-ignored). Set `VITE_PAXA_BASE` / `VITE_TYPHOON_BASE`
to serve them from elsewhere.

## Converting the models

```bash
# Paxa: accept the terms on its model page, `hf auth login`, then
hf download paxalabs/paxa-poopeyasr-50m --local-dir paxa
python scripts/paxa/export_onnx.py paxa public/models/paxa-poopeyasr-50m --int8          # torch, safetensors, onnx, onnxruntime
python scripts/paxa/check_onnx.py paxa public/models/paxa-poopeyasr-50m clip.wav          # graphs vs PyTorch

# Typhoon (needs nemo-toolkit[asr])
hf download typhoon-ai/typhoon-asr-streaming-115m --local-dir typhoon
python scripts/typhoon/export_onnx.py typhoon/typhoon-asr-streaming-115m.nemo public/models/typhoon-asr-streaming-115m --int8
python scripts/typhoon/check_onnx.py typhoon/typhoon-asr-streaming-115m.nemo public/models/typhoon-asr-streaming-115m clip.wav
```

## How it works

| Path | What it does |
|---|---|
| `src/models/registry.ts` | The model list and loaders; every model offers `transcribe()` and `stream()` |
| `src/models/paxa/` | Paxa's features and its streaming loop (infer.py's `Stream`) over five ONNX graphs |
| `src/models/typhoon/` | NeMo live features and the cache-aware encoder + greedy RNN-T loop |
| `src/models/openthai/` | NeMo features, CTC decoding, SentencePiece, pause splitting |
| `src/models/segmenting.ts` | Live mode for whole-utterance models: cut at pauses, re-decode for partial text |
| `src/worker.ts` | Runs models off the main thread; messages are handled in order |
| `public/capture-worklet.js` | Microphone to 16 kHz mono 100 ms chunks |
| `src/bench/` | Benchmark page and the TypeScript port of thai-codeswitch-asr's normalisation and metrics |

Typhoon's live features are normalised over everything heard so far (as its own live demo does), and the stream
uses NeMo's `pad_and_drop_preencoded` mode so one encoder graph serves every chunk.

Multi-threaded WASM needs `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`
(set for `dev` and `preview`); without them everything runs on one thread. `scripts/copy-ort.mjs` serves ORT's
runtime files unbundled because its thread workers load its own `.mjs`. `/?threads=1` forces one thread,
`/?model=<id>` picks a model.

## Benchmark

`/bench.html` reads a JSON Lines manifest (`id`, `audio` relative to the manifest, `text`), runs the chosen models
(whole clip, or as a live stream in 100 ms pieces) and reports MER (Thai per character, English per word), CER,
English terms kept in Latin script, speed, and the same by share of English. "Download transcripts" writes
`{"id","text"}` JSONL for `thai-codeswitch-asr score refs.jsonl hyps.jsonl`.

The default test set is thai-codeswitch-asr's TVSpeech subset (300 clips: all 191 with English, 109 Thai-only;
CC BY 4.0), built with their `benchmarks/public/prepare.py` and copied to `public/datasets/tvspeech300/`.

## Tests

`pnpm test` runs the unit tests and the metrics port against fixtures generated from the Python package
(`scripts/codeswitch/make_fixtures.py`). The model parity tests run when given local files:

| Variables | Compares with |
|---|---|
| `ASR_MODEL_DIR`, `ASR_REF_DIR` | OpenThai's `onnx/edge_onnx.py` |
| `PAXA_ONNX_DIR`, `PAXA_REF_DIR` (`PAXA_SUFFIX=.int8.onnx`) | Paxa's `infer.py`: features, whole clip, stream with syllable times |
| `TYPHOON_ONNX_DIR`, `TYPHOON_REF_DIR` (`TYPHOON_SUFFIX`) | NeMo `conformer_stream_step` on live-style input (`check_onnx.py --ref-out`) |

With fp32 graphs all three ports give the same text as the originals on every test clip. The int8 graphs, quantised
here with onnxruntime's dynamic quantisation, change a few characters per clip; the benchmark measures the effect.

## Licences

Code: see the repository. Models keep their own licences and must be credited: "Paxa PoopeyASR by Paxa Labs"
(CC BY-SA 4.0; the ONNX export is a converted model under the same licence), Typhoon ASR by SCB 10X / typhoon-ai
(CC BY 4.0, from NVIDIA's stt_en_fastconformer_transducer_large), OpenThai2.1 ASR Edge by iApp Technology (free up
to USD 10 million yearly revenue or budget; larger organisations need an enterprise licence). The metrics port follows
thai-codeswitch-asr (MIT). This repository redistributes no model weights.
