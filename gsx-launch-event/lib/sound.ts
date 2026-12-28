let context: AudioContext | null = null;

type Kind = "step" | "commit" | "whoosh" | "zap";

// Each section owns a root note (C major pentatonic across the wheel) and a chord built on it.
const ROOT_SEMITONES = [0, 2, 4, 7, 9, 12];
const MIDDLE_C = 261.63;
const MAJOR = [0, 4, 7];
const MINOR = [0, 3, 7];

function rootFor(index: number): number {
  return MIDDLE_C * 2 ** (ROOT_SEMITONES[index % ROOT_SEMITONES.length] / 12);
}

function chord(ctx: AudioContext, index: number, at: number) {
  // The last section resolves to a minor chord so the wheel's end sounds different from its start.
  const intervals = index % ROOT_SEMITONES.length === ROOT_SEMITONES.length - 1 ? MINOR : MAJOR;
  intervals.forEach((semitones, i) => {
    const frequency = rootFor(index) * 2 ** (semitones / 12);
    blip(ctx, "sine", frequency, frequency, at + i * 0.045, 0.7, 0.05);
  });
}

function audio(): AudioContext {
  context ??= new AudioContext();
  if (context.state === "suspended") void context.resume();
  return context;
}

function blip(ctx: AudioContext, type: OscillatorType, from: number, to: number, at: number, length: number, volume: number) {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(from, at);
  oscillator.frequency.exponentialRampToValueAtTime(to, at + length * 0.4);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start(at);
  oscillator.stop(at + length + 0.05);
}

// Filtered noise rising in pitch: the beam widening as the wheel opens.
function whoosh(ctx: AudioContext, at: number) {
  const length = 0.45;
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * length), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = 1.2;
  filter.frequency.setValueAtTime(260, at);
  filter.frequency.exponentialRampToValueAtTime(2600, at + length);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.14, at + 0.18);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start(at);
}

// Short burst of high-passed noise: the crackle of a spark.
function crackle(ctx: AudioContext, at: number) {
  const length = 0.16;
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * length), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (Math.random() > 0.55 ? 1 : 0.2);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = 3200;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.16, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start(at);
}

export function playTick(kind: Kind, index = 0) {
  const ctx = audio();
  const at = ctx.currentTime;

  if (kind === "step") {
    const note = rootFor(index) * 4;
    blip(ctx, "triangle", note, note * 0.7, at, 0.08, 0.08);
    // Servo whine under the note: a motor nudging the wheel one notch.
    blip(ctx, "sawtooth", 120, 190, at, 0.11, 0.022);
    navigator.vibrate?.(6);
  } else if (kind === "commit") {
    // A projector starting: mechanical click, low thump, then a rising hum.
    blip(ctx, "square", 2200, 900, at, 0.03, 0.05);
    // Metal clunk: a heavy bolt seating.
    blip(ctx, "sine", 95, 38, at, 0.22, 0.14);
    crackle(ctx, at);
    blip(ctx, "sine", 520, 180, at + 0.01, 0.16, 0.06);
    chord(ctx, index, at + 0.06);
    navigator.vibrate?.(14);
  } else if (kind === "zap") {
    blip(ctx, "sawtooth", 2400, 300, at, 0.12, 0.05);
    crackle(ctx, at);
    navigator.vibrate?.(10);
  } else {
    whoosh(ctx, at);
  }
}
