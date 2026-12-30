import type { Settings } from './settings';

let ctx: AudioContext | undefined;
let noiseBuf: AudioBuffer | undefined;

function audio(): AudioContext | undefined {
  if (!ctx) {
    if (typeof AudioContext === 'undefined') return undefined;
    ctx = new AudioContext();
    const n = Math.floor(ctx.sampleRate * 0.2);
    noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function play(
  a: AudioContext,
  node: AudioScheduledSourceNode,
  out: AudioNode,
  vol: number,
  dur: number,
) {
  const g = a.createGain();
  const t0 = a.currentTime;
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  out.connect(g).connect(a.destination);
  node.start(t0);
  node.stop(t0 + dur + 0.02);
}

function tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number) {
  const a = audio();
  if (!a) return;
  const o = a.createOscillator();
  const t0 = a.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  play(a, o, o, vol, dur);
}

function noise(
  freq: number,
  q: number,
  dur: number,
  vol: number,
  type: BiquadFilterType = 'bandpass',
) {
  const a = audio();
  if (!a || !noiseBuf) return;
  const s = a.createBufferSource();
  const f = a.createBiquadFilter();
  s.buffer = noiseBuf;
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  s.connect(f);
  play(a, s, f, vol, dur);
}

export function keySound(s: Pick<Settings, 'sound' | 'errSound' | 'volume'>, ok: boolean): void {
  const v = s.volume / 100;
  if (!v) return;
  if (!ok && s.errSound) {
    tone('square', 150, 90, 0.14, 0.1 * v);
    return;
  }
  switch (s.sound) {
    case 'click':
      noise(3500, 1, 0.03, 0.6 * v, 'highpass');
      break;
    case 'soft':
      tone('sine', 520, 380, 0.06, 0.3 * v);
      break;
    case 'type':
      noise(1800, 2, 0.045, 0.7 * v);
      tone('triangle', 140, 70, 0.05, 0.3 * v);
      break;
    case 'pop':
      tone('sine', 900, 250, 0.07, 0.35 * v);
      break;
    case 'off':
      break;
  }
}
