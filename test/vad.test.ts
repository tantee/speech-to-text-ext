import { describe, expect, it } from 'vitest';
import { PauseDetector } from '../src/engine/vad';
import { readWav16 } from './helpers';

const chunks = (x: Float32Array) => Array.from({ length: Math.floor(x.length / 1600) }, (_, i) => x.subarray(i * 1600, (i + 1) * 1600));

function tone(seconds: number, amp: number, noise = 0) {
  return Float32Array.from({ length: seconds * 16000 }, (_, i) => amp * Math.sin(i / 5) + noise * (Math.random() * 2 - 1));
}

describe('PauseDetector', () => {
  it('ends a phrase once per pause of a recorded sentence, after all of its speech', () => {
    const x = readWav16('e2e/fixtures/th-short.wav'), v = new PauseDetector(700);
    const pauses: number[] = [];
    for (let loop = 0; loop < 3; loop++) chunks(x).forEach((c, i) => { if (v.push(c).pause) pauses.push(i / 10); });
    expect(pauses).toHaveLength(3);
    // the speech ends at about 4.8 s: the pause must come after it, not inside the sentence
    for (const p of pauses) expect(p).toBeGreaterThan(5.2);
  });

  it('does not treat steady background noise as speech', () => {
    const v = new PauseDetector(700);
    const ev = chunks(tone(6, 0, 0.03)).map((c) => v.push(c));
    expect(ev.slice(-20).some((e) => e.speech)).toBe(false);
  });

  it('hears speech over noise and pauses when it stops', () => {
    const v = new PauseDetector(700);
    const x = new Float32Array([...tone(3, 0, 0.01), ...tone(2, 0.3, 0.01), ...tone(1.5, 0, 0.01)]);
    const ev = chunks(x).map((c) => v.push(c));
    expect(ev.slice(30, 50).every((e) => e.speech)).toBe(true);
    expect(ev.filter((e) => e.pause)).toHaveLength(1);
    expect(ev.findIndex((e) => e.pause)).toBeGreaterThanOrEqual(56);
  });

  it('does not pause before any speech', () => {
    const v = new PauseDetector(700);
    expect(chunks(tone(3, 0, 0.001)).some((c) => v.push(c).pause)).toBe(false);
  });
});
