import type * as Ort from 'onnxruntime-web';
import { fetchAll, type Progress } from '../assets';
import { EdgeAsrCtc, type ModelMeta } from './openthai/engine';
import { PaxaModel, type PaxaConfig, type PaxaGraphs } from './paxa/paxa';
import { SegmentingStream } from './segmenting';
import type { ModelInfo, Recognizer } from './types';

type OrtModule = typeof Ort;

const OPENTHAI = 'https://huggingface.co/iapp/OpenThai2.1-ASR-Edge-20261205/resolve/main/onnx/';
// Paxa's weights are gated on Hugging Face, so the browser cannot fetch them there; serve the ONNX export
// (scripts/paxa/export_onnx.py) from this site, or set VITE_PAXA_BASE to where you host it.
const PAXA = (import.meta.env.VITE_PAXA_BASE as string | undefined) ?? `${import.meta.env.BASE_URL}models/paxa-poopeyasr-50m/`;

export const MODELS: ModelInfo[] = [
  {
    id: 'paxa-int8', label: 'Paxa PoopeyASR 50M (int8)', params: '50.5M', download: '54 MB', streaming: 'native',
    languages: 'Thai + English', license: 'CC BY-SA 4.0', url: 'https://huggingface.co/paxalabs/paxa-poopeyasr-50m',
  },
  {
    id: 'paxa-fp32', label: 'Paxa PoopeyASR 50M (fp32)', params: '50.5M', download: '207 MB', streaming: 'native',
    languages: 'Thai + English', license: 'CC BY-SA 4.0', url: 'https://huggingface.co/paxalabs/paxa-poopeyasr-50m',
  },
  {
    id: 'openthai-edge', label: 'OpenThai2.1 ASR Edge 33M (CTC)', params: '33M', download: '117 MB', streaming: 'segmented',
    languages: 'Thai', license: 'OpenThai Community 1.0', url: 'https://huggingface.co/iapp/OpenThai2.1-ASR-Edge-20261205',
  },
];

const segmented = (transcribe: (a: Float32Array) => Promise<string>) => () => new SegmentingStream(transcribe);

export async function loadModel(id: string, ort: OrtModule, onProgress?: Progress): Promise<Recognizer> {
  const opts: Ort.InferenceSession.SessionOptions = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
  if (id === 'openthai-edge') {
    const [meta, npz, tok, onnx] = await fetchAll(['meta.json', 'frontend.npz', 'tokenizer.model', 'ctc.onnx'].map((f) => OPENTHAI + f), onProgress);
    const session = await ort.InferenceSession.create(new Uint8Array(onnx), opts);
    const m = new EdgeAsrCtc(session, ort.Tensor, JSON.parse(new TextDecoder().decode(meta)) as ModelMeta, { frontendNpz: npz, tokenizer: tok });
    const transcribe = (a: Float32Array) => m.transcribeLong(a);
    return { transcribe, stream: segmented((a) => m.transcribe(a)), dispose: () => session.release() };
  }
  if (id === 'paxa-int8' || id === 'paxa-fp32') {
    const sfx = id === 'paxa-int8' ? '.int8.onnx' : '.onnx';
    const names = ['front', 'pos', 'frames', 'cut', 'read'] as const;
    const [cfg, ...graphs] = await fetchAll([PAXA + 'config.json', ...names.map((n) => PAXA + n + sfx)], onProgress);
    const sessions = Object.fromEntries(await Promise.all(names.map(async (n, i) => [n, await ort.InferenceSession.create(new Uint8Array(graphs[i]), opts)]))) as PaxaGraphs;
    const m = new PaxaModel(sessions, ort.Tensor, JSON.parse(new TextDecoder().decode(cfg)) as PaxaConfig);
    return {
      // the model was trained on clips up to 30 s; the stream reads any length, so long files go through it
      transcribe: async (a) => {
        if (a.length <= 30 * 16000) return (await m.transcribe(a)).text;
        const s = m.stream(); await s.feed(a); return (await s.finish()).text;
      },
      stream: () => {
        const s = m.stream();
        return {
          feed: async (x) => ({ final: (await s.feed(x)).text, partial: '' }),
          finish: async () => ({ final: (await s.finish()).text, partial: '' }),
        };
      },
      dispose: async () => { await Promise.all(Object.values(sessions).map((x) => x.release())); },
    };
  }
  throw new Error(`unknown model ${id}`);
}
