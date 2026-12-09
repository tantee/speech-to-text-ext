// Checks that src/bench/codeswitch-metrics.ts reproduces the Python package
// thai-codeswitch-asr exactly. Fixtures come from scripts/codeswitch/make_fixtures.py.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  type AggregateScore,
  type EditCounts,
  type TermCounts,
  aggregate,
  densityBucket,
  editErrors,
  errorRate,
  findConventionProblems,
  normalize,
  referenceLength,
  scoreUtterance,
  STEPS,
  termPrecision,
  termRecall,
  tokenize,
} from '../src/bench/codeswitch-metrics';

type PyEdits = { rate: number | null; errors: number; reference_length: number; substitutions: number; deletions: number; insertions: number; matches: number };
type PyTerms = { recall: number | null; precision: number | null; matched: number; reference_terms: number; hypothesis_terms: number };
type PyAggregate = { utterances: number; empty_references: number; mer: PyEdits; cer: PyEdits; english_terms: PyTerms };
type PyUtterance = {
  id: string; input_reference: string; input_hypothesis: string; reference: string; hypothesis: string;
  mer: PyEdits; cer: PyEdits; english_terms: PyTerms; missed_terms: string[]; english_density: number; density_bucket: string;
};
interface Fixtures {
  normalize: { input: string; output: string; steps: string[] }[];
  steps: { step: string; input: string; output: string }[];
  tokenize: { input: string; tokens: [string, string][] }[];
  utterances: PyUtterance[];
  corpora: { name: string; ids: string[]; overall: PyAggregate; by_density_bucket: Record<string, PyAggregate> }[];
  conventions: { input: string; problems: [string, string, string][] }[];
  density_buckets: { density: number; bucket: string }[];
}

const fx: Fixtures = JSON.parse(readFileSync(new URL('./fixtures/codeswitch-metrics.json', import.meta.url), 'utf8'));
const TOL = 1e-9;

const closeOrNull = (actual: number | null, expected: number | null) => {
  if (expected === null) expect(actual).toBeNull();
  else expect(Math.abs((actual as number) - expected)).toBeLessThanOrEqual(TOL);
};

const edits = (c: EditCounts) => ({
  errors: editErrors(c), reference_length: referenceLength(c),
  substitutions: c.substitutions, deletions: c.deletions, insertions: c.insertions, matches: c.matches,
});
const pyEditCounts = ({ rate: _rate, ...counts }: PyEdits) => counts;
const terms = (t: TermCounts) => ({ matched: t.matched, reference_terms: t.referenceTerms, hypothesis_terms: t.hypothesisTerms });
const pyTermCounts = ({ recall: _r, precision: _p, ...counts }: PyTerms) => counts;

function expectAggregate(actual: AggregateScore, expected: PyAggregate) {
  expect(actual.utterances).toBe(expected.utterances);
  expect(actual.emptyReferences).toBe(expected.empty_references);
  expect(edits(actual.mer)).toEqual(pyEditCounts(expected.mer));
  expect(edits(actual.cer)).toEqual(pyEditCounts(expected.cer));
  expect(terms(actual.terms)).toEqual(pyTermCounts(expected.english_terms));
  closeOrNull(actual.merRate, expected.mer.rate);
  closeOrNull(actual.cerRate, expected.cer.rate);
  closeOrNull(actual.termRecall, expected.english_terms.recall);
  closeOrNull(actual.termPrecision, expected.english_terms.precision);
}

describe('codeswitch-metrics fixtures', () => {
  it('has a substantial fixture set', () => {
    expect(fx.normalize.length).toBeGreaterThan(60);
    expect(fx.utterances.length).toBeGreaterThan(60);
  });

  it.each(fx.normalize.map((c, i) => [i, c] as const))('normalize #%i', (_, c) => {
    let text = c.input;
    const steps = STEPS.map(([, step]) => (text = step(text)));
    expect(steps).toEqual(c.steps);
    expect(normalize(c.input)).toBe(c.output);
  });

  it.each(fx.steps.map((c) => [c.step, JSON.stringify(c.input), c] as const))('%s(%s)', (name, _, c) => {
    const step = STEPS.find(([n]) => n === name)![1];
    expect(step(c.input)).toBe(c.output);
  });

  it.each(fx.tokenize.map((c) => [JSON.stringify(c.input), c] as const))('tokenize(%s)', (_, c) => {
    expect(tokenize(c.input).map((t) => [t.text, t.kind])).toEqual(c.tokens);
  });

  it.each(fx.utterances.map((u) => [u.id, u] as const))('scoreUtterance %s', (_, u) => {
    const s = scoreUtterance(u.input_reference, u.input_hypothesis);
    expect(s.reference).toBe(u.reference);
    expect(s.hypothesis).toBe(u.hypothesis);
    expect(edits(s.mer)).toEqual(pyEditCounts(u.mer));
    expect(edits(s.cer)).toEqual(pyEditCounts(u.cer));
    expect(terms(s.terms)).toEqual(pyTermCounts(u.english_terms));
    expect(s.missedTerms).toEqual(u.missed_terms);
    expect(s.densityBucket).toBe(u.density_bucket);
    expect(Math.abs(s.englishDensity - u.english_density)).toBeLessThanOrEqual(TOL);
    closeOrNull(errorRate(s.mer), u.mer.rate);
    closeOrNull(errorRate(s.cer), u.cer.rate);
    closeOrNull(termRecall(s.terms), u.english_terms.recall);
    closeOrNull(termPrecision(s.terms), u.english_terms.precision);
  });

  const byId = new Map(fx.utterances.map((u) => [u.id, u]));
  it.each(fx.corpora.map((c) => [c.name, c] as const))('aggregate corpus %s', (_, c) => {
    const scores = c.ids.map((id) => {
      const u = byId.get(id)!;
      return scoreUtterance(u.input_reference, u.input_hypothesis);
    });
    const corpus = aggregate(scores);
    expectAggregate(corpus.overall, c.overall);
    expect(Object.keys(corpus.byBucket)).toEqual(Object.keys(c.by_density_bucket));
    for (const [bucket, expected] of Object.entries(c.by_density_bucket)) {
      expectAggregate(corpus.byBucket[bucket as keyof typeof corpus.byBucket], expected);
    }
  });

  it.each(fx.conventions.map((c) => [JSON.stringify(c.input), c] as const))('findConventionProblems(%s)', (_, c) => {
    expect(findConventionProblems(c.input).map((p) => [p.kind, p.text, p.advice])).toEqual(c.problems);
  });

  it.each(fx.density_buckets.map((c) => [c.density, c] as const))('densityBucket(%f)', (_, c) => {
    expect(densityBucket(c.density)).toBe(c.bucket);
  });
});
