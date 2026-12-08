// Rewind Soccer — all sound is synthesized with WebAudio, so the game ships
// no audio files and makes no network request. Created lazily on the first
// user gesture; every call is safe before that (it just does nothing).
let ctx = null;

export function ensureAudio() {
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

function tone(freq, dur, type, gain, slideTo) {
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(amp).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur);
  } catch { /* sound is decoration; never break the game */ }
}

function noise(dur, gain, lowpass) {
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(amp).connect(ctx.destination);
    src.start(t);
  } catch { /* sound is decoration; never break the game */ }
}

export const sfx = {
  kick(power = 0.5) { tone(140, 0.09, 'sine', 0.25 + power * 0.3, 60); noise(0.05, 0.12, 900); },
  pass() { tone(320, 0.07, 'triangle', 0.14, 520); },
  trap() { noise(0.04, 0.08, 700); },
  tackle() { noise(0.08, 0.14, 500); },
  goal() {
    tone(523, 0.5, 'triangle', 0.2);
    tone(659, 0.5, 'triangle', 0.2);
    tone(784, 0.7, 'triangle', 0.22);
    noise(1.4, 0.22, 2400); // the crowd roars
  },
  whistle(long = false) {
    tone(2350, long ? 0.9 : 0.28, 'square', 0.08);
    if (long) setTimeout(() => tone(2350, 0.5, 'square', 0.08), 300);
  },
  rewind() { tone(880, 0.55, 'sawtooth', 0.1, 110); noise(0.4, 0.08, 1600); },
};
