/** The benchmark's view of the thai-codeswitch-asr metrics (src/bench/codeswitch-metrics.ts). */
import { aggregate, DENSITY_BUCKETS, errorRate, scoreUtterance, type AggregateScore, type UtteranceScore } from './codeswitch-metrics';

/** a clip's score, with its own mixed error rate (NaN when the reference is empty) */
export type ClipScore = UtteranceScore & { merRate: number };
export interface BucketSummary { name: string; clips: number; mer: number; cer: number; englishKept: number }
export interface Summary { mer: number; cer: number; englishKept: number; buckets: BucketSummary[] }

const num = (x: number | null) => (x === null ? NaN : x);

export function scoreClip(ref: string, hyp: string): ClipScore {
  const s = scoreUtterance(ref, hyp);
  return { ...s, merRate: num(errorRate(s.mer)) };
}

const pick = (a: AggregateScore) => ({ mer: num(a.merRate), cer: num(a.cerRate), englishKept: num(a.termRecall) });

/** rates pooled over clips (summed edit counts / summed reference lengths), as the Python scorer does */
export function summarize(clips: ClipScore[]): Summary {
  const c = aggregate(clips);
  return {
    ...pick(c.overall),
    buckets: DENSITY_BUCKETS.map((b) => ({ name: `${b} English`, clips: c.byBucket[b].utterances, ...pick(c.byBucket[b]) })),
  };
}
