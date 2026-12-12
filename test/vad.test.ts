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

/** silence with a click every `everyS` seconds: a few loud samples, as a mouse button or a tap on the desk */
function clicks(seconds: number, everyS = 0.5, amp = 0.6) {
  const x = Float32Array.from({ length: seconds * 16000 }, () => 0.0005 * (Math.random() * 2 - 1));
  for (let t = 0.23; t < seconds; t += everyS) {
    const at = Math.floor(t * 16000);
    for (let i = 0; i < 80; i++) x[at + i] = amp * Math.exp(-i / 20) * (i % 2 ? -1 : 1);
  }
  return x;
}

describe('PauseDetector: clicks and noise do not start a phrase', () => {
  it('mouse clicks in silence never start a phrase', () => {
    const v = new PauseDetector(700);
    const ev = chunks(clicks(6)).map((c) => v.push(c));
    expect(ev.some((e) => e.speech)).toBe(true); // the clicks are loud…
    expect(ev.some((e) => e.pause)).toBe(false); // …but no phrase starts, so none ends
    expect(v.inPhrase).toBe(false);
  });

  it('a short word (250 ms) still starts a phrase, and its speech is counted', () => {
    const v = new PauseDetector(700);
    const x = new Float32Array([...tone(2, 0, 0.001), ...tone(0.25, 0.2, 0.001), ...tone(1, 0, 0.001)]);
    const ev = chunks(x).map((c) => v.push(c));
    expect(ev.filter((e) => e.pause)).toHaveLength(1);
    expect(v.voicedMs).toBeGreaterThanOrEqual(200);
  });

  it('counts speech in a phrase, and starts over after reset', () => {
    const v = new PauseDetector(700);
    chunks(new Float32Array([...tone(1, 0, 0.001), ...tone(1, 0.3, 0.001)])).forEach((c) => v.push(c));
    expect(v.inPhrase).toBe(true);
    expect(v.voicedMs).toBeGreaterThan(900);
    v.reset();
    expect(v.voicedMs).toBe(0);
  });
});
