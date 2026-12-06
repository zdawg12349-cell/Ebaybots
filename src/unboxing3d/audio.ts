import { useGame } from '../store/game';

/*
 * Procedural unboxing foley, synthesised with the Web Audio API: no sound files and no
 * network. Every effect is built from filtered noise grains and simple oscillators:
 * tape ripping, cardboard thumps, flaps, packing peanuts, paper rustle, shrink film
 * crinkle, whooshes and a reveal chime. Respects the player's mute setting.
 */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

function muted(): boolean {
  return useGame.getState().settings.muted;
}

/** Lazily create (or resume) the audio context. Must be called from a user gesture first. */
export function audioReady(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.55;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      master.connect(comp).connect(ctx.destination);
      const len = Math.floor(ctx.sampleRate * 2);
      noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function out(): { c: AudioContext; m: GainNode; n: AudioBuffer } | null {
  if (muted()) return null;
  const c = audioReady();
  if (!c || !master || !noise || c.state !== 'running') return null;
  return { c, m: master, n: noise };
}

/** One short burst of filtered noise. */
function grain(o: { c: AudioContext; m: GainNode; n: AudioBuffer }, t: number, dur: number, gain: number, filter: BiquadFilterType, freq: number, q = 1, pan = 0): void {
  const src = o.c.createBufferSource();
  src.buffer = o.n;
  const f = o.c.createBiquadFilter();
  f.type = filter;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = o.c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + Math.min(0.004, dur * 0.2));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node: AudioNode = g;
  if (pan && o.c.createStereoPanner) {
    const p = o.c.createStereoPanner();
    p.pan.value = pan;
    g.connect(p);
    node = p;
  }
  node.connect(o.m);
  src.connect(f).connect(g);
  src.start(t, Math.random() * 1.5, dur + 0.02);
}

function tone(o: { c: AudioContext; m: GainNode }, t: number, freq: number, dur: number, gain: number, type: OscillatorType = 'sine', glideTo?: number): void {
  const osc = o.c.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
  const g = o.c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(o.m);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

export const sfx = {
  /** Packing tape peeling off cardboard: a dense, slightly rising crackle. */
  tape(duration = 0.7): void {
    const o = out();
    if (!o) return;
    const t0 = o.c.currentTime;
    const n = Math.floor(duration * 110);
    for (let i = 0; i < n; i++) {
      const t = t0 + (i / n) * duration + Math.random() * 0.006;
      const prog = i / n;
      grain(o, t, 0.006 + Math.random() * 0.014, 0.12 + Math.random() * 0.22, 'bandpass', 1600 + prog * 2600 + Math.random() * 1200, 1.4, (prog - 0.5) * 0.6);
    }
    grain(o, t0 + duration - 0.02, 0.08, 0.35, 'highpass', 2500, 0.7);
  },
  /** A box landing on the table. Heavier boxes thud lower and longer. */
  thump(weight = 1): void {
    const o = out();
    if (!o) return;
    const t = o.c.currentTime;
    const w = Math.max(0.3, Math.min(3, weight));
    tone(o, t, 120 / Math.sqrt(w), 0.18 + w * 0.08, 0.5, 'sine', 45);
    grain(o, t, 0.12 + w * 0.05, 0.4, 'lowpass', 500 + 300 / w, 0.8);
    grain(o, t + 0.01, 0.05, 0.15, 'bandpass', 2200, 2);
  },
  /** A cardboard flap swinging open. */
  flap(pan = 0): void {
    const o = out();
    if (!o) return;
    const t = o.c.currentTime;
    const src = o.c.createBufferSource();
    src.buffer = o.n;
    const f = o.c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 0.9;
    f.frequency.setValueAtTime(380, t);
    f.frequency.exponentialRampToValueAtTime(1400, t + 0.22);
    const g = o.c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    const p = o.c.createStereoPanner();
    p.pan.value = pan;
    src.connect(f).connect(g).connect(p).connect(o.m);
    src.start(t, Math.random(), 0.35);
    grain(o, t + 0.24, 0.05, 0.18, 'lowpass', 300, 1, pan);
  },
  /** Crumpled paper or packing peanuts being moved. */
  rustle(duration = 0.6, kind: 'paper' | 'peanuts' | 'bubble' = 'paper'): void {
    const o = out();
    if (!o) return;
    const t0 = o.c.currentTime;
    const n = Math.floor(duration * (kind === 'peanuts' ? 70 : 45));
    for (let i = 0; i < n; i++) {
      const t = t0 + Math.random() * duration;
      if (kind === 'peanuts') grain(o, t, 0.01 + Math.random() * 0.02, 0.1 + Math.random() * 0.18, 'bandpass', 900 + Math.random() * 2400, 4, Math.random() - 0.5);
      else if (kind === 'bubble') {
        grain(o, t, 0.015 + Math.random() * 0.03, 0.08 + Math.random() * 0.12, 'bandpass', 2400 + Math.random() * 2400, 1.2, Math.random() - 0.5);
        if (Math.random() < 0.08) grain(o, t, 0.02, 0.5, 'highpass', 1800, 0.7); // a bubble pops
      } else grain(o, t, 0.02 + Math.random() * 0.06, 0.08 + Math.random() * 0.14, 'highpass', 1200 + Math.random() * 3000, 0.7, Math.random() - 0.5);
    }
  },
  /** Shrink film crinkling and tearing. */
  crinkle(duration = 0.8): void {
    const o = out();
    if (!o) return;
    const t0 = o.c.currentTime;
    const n = Math.floor(duration * 90);
    for (let i = 0; i < n; i++) grain(o, t0 + Math.random() * duration, 0.004 + Math.random() * 0.01, 0.08 + Math.random() * 0.2, 'bandpass', 4200 + Math.random() * 4500, 2.5, Math.random() - 0.5);
  },
  whoosh(): void {
    const o = out();
    if (!o) return;
    const t = o.c.currentTime;
    const src = o.c.createBufferSource();
    src.buffer = o.n;
    const f = o.c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.6;
    f.frequency.setValueAtTime(260, t);
    f.frequency.exponentialRampToValueAtTime(2200, t + 0.38);
    const g = o.c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.16);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    src.connect(f).connect(g).connect(o.m);
    src.start(t, Math.random(), 0.5);
  },
  /** Lid lifting off a snug retail box: a soft suction pop. */
  pop(): void {
    const o = out();
    if (!o) return;
    const t = o.c.currentTime;
    tone(o, t, 180, 0.12, 0.3, 'sine', 420);
    grain(o, t, 0.06, 0.2, 'bandpass', 900, 1.5);
  },
  /** The reveal: a bright arpeggio for good news, a sad slide for bad. */
  reveal(tone_: 'good' | 'warn' | 'bad'): void {
    const o = out();
    if (!o) return;
    const t = o.c.currentTime;
    if (tone_ === 'good') {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(o, t + i * 0.085, f, 0.6, 0.16, 'triangle'));
    } else if (tone_ === 'warn') {
      [523.25, 622.25].forEach((f, i) => tone(o, t + i * 0.12, f, 0.45, 0.14, 'triangle'));
    } else {
      [392, 370, 349.2, 293.7].forEach((f, i) => tone(o, t + i * 0.22, f, i === 3 ? 0.8 : 0.3, 0.13, 'sawtooth', i === 3 ? 260 : undefined));
    }
  },
  click(): void {
    const o = out();
    if (!o) return;
    grain(o, o.c.currentTime, 0.02, 0.15, 'bandpass', 3000, 3);
  },
  /** Flashlight switch. */
  toggle(): void {
    const o = out();
    if (!o) return;
    const t = o.c.currentTime;
    grain(o, t, 0.012, 0.3, 'bandpass', 4200, 4);
    grain(o, t + 0.05, 0.01, 0.2, 'bandpass', 2600, 4);
  },
};
