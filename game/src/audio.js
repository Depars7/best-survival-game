// Original synthesized sounds: every effect is built from oscillators and
// filtered noise in code — no audio files, no network, nothing to license.
// The context is created on the first user gesture (browsers require it).
let ctx = null;
let master = null;
let muted = false;

function ensure() {
  if (ctx) {
    if (ctx.state === 'suspended') void ctx.resume();
    return true;
  }
  try {
    const AC = window.AudioContext ?? window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    return true;
  } catch {
    return false;
  }
}

export function unlockAudio() {
  ensure();
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

export function isMuted() {
  return muted;
}

function tone(freq, dur, type = 'sine', gain = 0.2, slideTo = null, delay = 0) {
  if (!ensure() || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g);
  g.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noiseBurst(dur, filterFreq = 1200, gain = 0.25, delay = 0) {
  if (!ensure() || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFreq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter);
  filter.connect(g);
  g.connect(master);
  src.start(t0);
}

export const sfx = {
  chop() {
    noiseBurst(0.09, 900, 0.3);
    tone(95, 0.1, 'sine', 0.35, 55);
  },
  mine() {
    tone(240, 0.07, 'square', 0.12, 140);
    noiseBurst(0.06, 2400, 0.18);
  },
  pick() {
    tone(880, 0.09, 'sine', 0.18, 1320);
  },
  craft() {
    tone(520, 0.1, 'square', 0.12);
    tone(780, 0.14, 'square', 0.12, null, 0.09);
  },
  place() {
    noiseBurst(0.08, 700, 0.3);
    tone(140, 0.09, 'sine', 0.25, 90);
  },
  hurt() {
    tone(220, 0.22, 'sawtooth', 0.22, 90);
    noiseBurst(0.12, 500, 0.2);
  },
  wolfDie() {
    tone(320, 0.35, 'square', 0.14, 70);
  },
  bite() {
    noiseBurst(0.1, 400, 0.3);
    tone(70, 0.14, 'sine', 0.3, 45);
  },
  spit() {
    tone(520, 0.12, 'sine', 0.14, 180);
    noiseBurst(0.08, 900, 0.14);
  },
  eat() {
    tone(620, 0.08, 'sine', 0.16, 880);
    tone(880, 0.1, 'sine', 0.14, 990, 0.07);
  },
  error() {
    tone(160, 0.14, 'square', 0.1, 120);
  },
  daySting() {
    tone(523, 0.22, 'triangle', 0.16);
    tone(659, 0.22, 'triangle', 0.16, null, 0.12);
    tone(784, 0.34, 'triangle', 0.16, null, 0.24);
  },
  nightSting() {
    tone(220, 0.4, 'triangle', 0.16, 207);
    tone(261, 0.4, 'triangle', 0.12, 246, 0.15);
  },
  win() {
    [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.3, 'triangle', 0.16, null, i * 0.13));
  },
  lose() {
    [392, 330, 262, 196].forEach((f, i) => tone(f, 0.35, 'triangle', 0.14, null, i * 0.16));
  },
};
