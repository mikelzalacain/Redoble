import { hann, magnitudeSpectrum } from "@/lib/audio/fft";
import type {
  DrumHit,
  DrumVoice,
  GridResolution,
  QuantizedHit,
  TranscribeOptions,
  TranscribeProgress,
  Transcription,
} from "@/lib/types";

const TARGET_RATE = 22050;
const FFT_SIZE = 1024;
const HOP = 256;

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function mixToMono(buffer: AudioBuffer, start: number, end: number): Float32Array {
  const s0 = Math.max(0, Math.floor(start * buffer.sampleRate));
  const s1 = Math.min(buffer.length, Math.floor(end * buffer.sampleRate));
  const length = Math.max(0, s1 - s0);
  const out = new Float32Array(length);
  const channels = buffer.numberOfChannels;
  for (let c = 0; c < channels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i++) {
      out[i] += data[s0 + i];
    }
  }
  if (channels > 1) {
    const inv = 1 / channels;
    for (let i = 0; i < length; i++) out[i] *= inv;
  }
  return out;
}

function downsample(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (Math.abs(fromRate - toRate) < 1) return input;
  const ratio = fromRate / toRate;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const a = Math.floor(i * ratio);
    const b = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = a; j < b; j++) sum += input[j];
    out[i] = sum / Math.max(1, b - a);
  }
  return out;
}

function rms(samples: Float32Array): number {
  let sum = 0;
  const step = Math.max(1, Math.floor(samples.length / 8000));
  let n = 0;
  for (let i = 0; i < samples.length; i += step) {
    const v = samples[i];
    sum += v * v;
    n++;
  }
  return Math.sqrt(sum / Math.max(1, n));
}

function normalize(samples: Float32Array): void {
  let peak = 1e-6;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
  }
  const g = 0.95 / peak;
  for (let i = 0; i < samples.length; i++) samples[i] *= g;
}

function hzToBin(hz: number, sampleRate: number, fftSize: number): number {
  return Math.round((hz * fftSize) / sampleRate);
}

function bandSum(frame: Float32Array, lo: number, hi: number): number {
  const a = Math.max(0, lo);
  const b = Math.min(frame.length - 1, hi);
  let s = 0;
  for (let i = a; i <= b; i++) s += frame[i];
  return s;
}

function medianOf(values: number[]): number {
  const a = values.slice().sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : 0.5 * (a[m - 1] + a[m]);
}

function movingMedian(x: Float32Array, radius: number): Float32Array {
  const out = new Float32Array(x.length);
  const win: number[] = [];
  for (let i = 0; i < x.length; i++) {
    win.length = 0;
    const a = Math.max(0, i - radius);
    const b = Math.min(x.length - 1, i + radius);
    for (let j = a; j <= b; j++) win.push(x[j]);
    out[i] = medianOf(win);
  }
  return out;
}

function meanFilter2d(
  spec: Float32Array[],
  axis: "time" | "freq",
  radius: number,
): Float32Array[] {
  const frames = spec.length;
  const bins = spec[0]?.length ?? 0;
  const out = Array.from({ length: frames }, () => new Float32Array(bins));

  if (axis === "time") {
    for (let b = 0; b < bins; b++) {
      let sum = 0;
      let count = 0;
      for (let t = 0; t < frames; t++) {
        if (t === 0) {
          const c = Math.min(frames - 1, radius);
          sum = 0;
          for (let j = 0; j <= c; j++) sum += spec[j][b];
          count = c + 1;
        } else {
          const add = t + radius;
          const rem = t - radius - 1;
          if (add < frames) {
            sum += spec[add][b];
            count++;
          }
          if (rem >= 0) {
            sum -= spec[rem][b];
            count--;
          }
        }
        out[t][b] = sum / Math.max(1, count);
      }
    }
  } else {
    for (let t = 0; t < frames; t++) {
      const row = spec[t];
      const dest = out[t];
      let sum = 0;
      let count = 0;
      for (let b = 0; b < bins; b++) {
        if (b === 0) {
          const c = Math.min(bins - 1, radius);
          sum = 0;
          for (let j = 0; j <= c; j++) sum += row[j];
          count = c + 1;
        } else {
          const add = b + radius;
          const rem = b - radius - 1;
          if (add < bins) {
            sum += row[add];
            count++;
          }
          if (rem >= 0) {
            sum -= row[rem];
            count--;
          }
        }
        dest[b] = sum / Math.max(1, count);
      }
    }
  }
  return out;
}

function pickPeaks(
  x: Float32Array,
  minDist: number,
  absFloor: number,
  medianMult: number,
): number[] {
  const med = movingMedian(x, 24);
  const peaks: number[] = [];
  for (let i = 2; i < x.length - 2; i++) {
    if (x[i] < x[i - 1] || x[i] < x[i + 1]) continue;
    if (x[i] < x[i - 2] || x[i] < x[i + 2]) continue;
    const thr = Math.max(absFloor, med[i] * medianMult);
    if (x[i] < thr) continue;
    if (peaks.length && i - peaks[peaks.length - 1] < minDist) {
      if (x[i] > x[peaks[peaks.length - 1]]) peaks[peaks.length - 1] = i;
      continue;
    }
    peaks.push(i);
  }
  return peaks;
}

function autocorrBpm(onset: Float32Array, fps: number): { bpm: number; offset: number } {
  const minBpm = 70;
  const maxBpm = 176;
  const minLag = Math.round((60 / maxBpm) * fps);
  const maxLag = Math.round((60 / minBpm) * fps);
  let bestLag = minLag;
  let bestScore = -Infinity;
  const scores: { lag: number; score: number } = { lag: minLag, score: -Infinity };

  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0;
    let n = 0;
    for (let i = 0; i + lag < onset.length; i++) {
      s += onset[i] * onset[i + lag];
      n++;
    }
    const score = n ? s / n : 0;
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
      scores.lag = lag;
      scores.score = score;
    }
  }
  void scores;

  let bpm = (60 * fps) / bestLag;

  const half = bpm / 2;
  const dbl = bpm * 2;
  const prefer = (value: number) => value >= 86 && value <= 148;
  if (!prefer(bpm) && prefer(half)) bpm = half;
  else if (!prefer(bpm) && prefer(dbl)) bpm = dbl;
  bpm = Math.max(70, Math.min(180, bpm));

  const period = (60 / bpm) * fps;
  let bestOff = 0;
  let bestOffScore = -Infinity;
  const search = Math.max(1, Math.round(period));
  for (let off = 0; off < search; off++) {
    let s = 0;
    for (let i = off; i < onset.length; i += period) {
      const idx = Math.round(i);
      if (idx < onset.length) s += onset[idx];
    }
    if (s > bestOffScore) {
      bestOffScore = s;
      bestOff = off;
    }
  }

  return { bpm, offset: bestOff / fps };
}

interface BandEnergies {
  sub: number;
  kick: number;
  tom: number;
  snareBody: number;
  snareWires: number;
  hat: number;
  crash: number;
  mid: number;
}

function classifyFrame(
  frame: Float32Array,
  next: Float32Array | undefined,
  sampleRate: number,
  fftSize: number,
  sensitivity: number,
): DrumVoice[] {
  const bin = (hz: number) => hzToBin(hz, sampleRate, fftSize);
  const e: BandEnergies = {
    sub: bandSum(frame, bin(20), bin(70)),
    kick: bandSum(frame, bin(40), bin(120)),
    tom: bandSum(frame, bin(90), bin(280)),
    snareBody: bandSum(frame, bin(150), bin(380)),
    snareWires: bandSum(frame, bin(2500), bin(8000)),
    hat: bandSum(frame, bin(6500), bin(11000)),
    crash: bandSum(frame, bin(2000), bin(11000)),
    mid: bandSum(frame, bin(200), bin(2000)),
  };

  const total = e.sub + e.kick + e.tom + e.snareBody + e.snareWires + e.hat + 1e-8;
  const decayHigh = next
    ? bandSum(next, bin(5000), bin(11000)) / (e.hat + e.crash + 1e-8)
    : 0.3;

  const voices: DrumVoice[] = [];
  const s = 0.55 + sensitivity * 0.7;

  const kickScore = (e.sub * 1.6 + e.kick) / total;
  const snareScore = (e.snareBody * 0.9 + e.snareWires * 1.3) / total;
  const hatScore = e.hat / total;
  const tomScore = e.tom / total;
  const crashScore = e.crash / total;

  if (kickScore > 0.18 / s && e.sub > e.snareWires * 0.15) {
    voices.push("kick");
  }

  if (snareScore > 0.16 / s && e.snareWires > e.sub * 0.4) {
    voices.push("snare");
  }

  if (hatScore > 0.12 / s && e.hat > e.kick * 0.25) {
    if (decayHigh > 0.55 && e.hat > 1.4 * (e.snareWires + 1e-8)) {
      voices.push("hihatOpen");
    } else {
      voices.push("hihatClosed");
    }
  }

  if (
    crashScore > 0.28 / s &&
    decayHigh > 0.62 &&
    e.crash > e.hat * 1.35 &&
    !voices.includes("hihatOpen")
  ) {
    voices.push("crash");
  } else if (crashScore > 0.34 / s && e.mid > e.hat * 0.4 && decayHigh > 0.45) {
    if (!voices.includes("crash") && hatScore < 0.22) voices.push("ride");
  }

  if (
    tomScore > 0.22 / s &&
    e.tom > e.sub * 0.9 &&
    e.snareWires < e.tom * 0.55 &&
    !voices.includes("kick")
  ) {
    const centroid =
      (90 * e.tom + 180 * e.snareBody) / (e.tom + e.snareBody + 1e-8);
    if (centroid > 210) voices.push("tomHigh");
    else if (centroid > 150) voices.push("tomMid");
    else voices.push("tomFloor");
  }

  if (voices.length === 0) {
    if (kickScore >= snareScore && kickScore >= hatScore) voices.push("kick");
    else if (snareScore >= hatScore) voices.push("snare");
    else voices.push("hihatClosed");
  }

  return [...new Set(voices)];
}

export async function transcribeDrums(
  buffer: AudioBuffer,
  options: TranscribeOptions,
  onProgress?: (progress: TranscribeProgress) => void,
): Promise<Transcription> {
  const report = (stage: string, ratio: number) =>
    onProgress?.({ stage, ratio: Math.max(0, Math.min(1, ratio)) });

  report("Recortando audio", 0.04);
  const start = options.startSeconds ?? 0;
  const end = Math.min(buffer.duration, start + options.maxSeconds);
  let samples = mixToMono(buffer, start, end);
  if (samples.length < buffer.sampleRate * 0.4) {
    throw new Error("El fragmento es demasiado corto para transcribir.");
  }
  if (rms(samples) < 0.0008) {
    throw new Error("El audio está demasiado silencioso. Prueba con otro archivo.");
  }

  report("Preparando la señal", 0.1);
  samples = downsample(samples, buffer.sampleRate, TARGET_RATE);
  normalize(samples);
  await yieldToUi();

  const window = hann(FFT_SIZE);
  const frames = 1 + Math.max(0, Math.floor((samples.length - FFT_SIZE) / HOP));
  if (frames < 8) {
    throw new Error("No hay suficiente audio para detectar un groove.");
  }

  const spec: Float32Array[] = [];
  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);
  const bins = FFT_SIZE / 2;
  const tmp = new Float32Array(bins);

  report("Calculando el espectro", 0.16);
  for (let f = 0; f < frames; f++) {
    const offset = f * HOP;
    const slice = samples.subarray(offset, offset + FFT_SIZE);
    const frame = new Float32Array(FFT_SIZE);
    frame.set(slice);
    magnitudeSpectrum(frame, window, re, im, tmp);
    spec.push(tmp.slice());
    if (f % 180 === 0) {
      report("Calculando el espectro", 0.16 + 0.28 * (f / frames));
      await yieldToUi();
    }
  }

  report("Separando la percusión", 0.48);
  const harmonic = meanFilter2d(spec, "time", 10);
  await yieldToUi();
  const percussive = meanFilter2d(spec, "freq", 7);
  await yieldToUi();

  const isolated: Float32Array[] = [];
  for (let t = 0; t < frames; t++) {
    const row = new Float32Array(bins);
    for (let b = 0; b < bins; b++) {
      const h = harmonic[t][b];
      const p = percussive[t][b];
      const mask = (p * p) / (p * p + h * h + 1e-8);
      row[b] = spec[t][b] * mask;
    }
    isolated.push(row);
  }
  await yieldToUi();

  report("Buscando ataques", 0.7);
  const flux = new Float32Array(frames);
  for (let t = 1; t < frames; t++) {
    let s = 0;
    for (let b = 1; b < bins; b++) {
      const d = isolated[t][b] - isolated[t - 1][b];
      if (d > 0) s += d * (0.35 + (b / bins) * 1.4);
    }
    flux[t] = s;
  }

  let maxFlux = 1e-8;
  for (let i = 0; i < flux.length; i++) if (flux[i] > maxFlux) maxFlux = flux[i];
  for (let i = 0; i < flux.length; i++) flux[i] /= maxFlux;

  const fps = TARGET_RATE / HOP;
  const minDist = Math.max(2, Math.round(0.046 * fps));
  const medianMult = 2.35 - options.sensitivity * 1.15;
  const absFloor = 0.12 - options.sensitivity * 0.07;
  const peaks = pickPeaks(flux, minDist, absFloor, medianMult);

  report("Clasificando piezas del kit", 0.82);
  const hits: DrumHit[] = [];
  let id = 0;
  for (const peak of peaks) {
    const look = isolated[Math.min(frames - 1, peak + Math.round(0.04 * fps))];
    const voices = classifyFrame(
      isolated[peak],
      look,
      TARGET_RATE,
      FFT_SIZE,
      options.sensitivity,
    );
    const time = start + (peak * HOP) / TARGET_RATE;
    const velocity = Math.max(0.25, Math.min(1, 0.35 + flux[peak] * 0.8));
    for (const voice of voices) {
      hits.push({
        id: `h${id++}`,
        time,
        voice,
        velocity,
      });
    }
  }

  report("Estimando el tempo", 0.92);
  const { bpm, offset } = autocorrBpm(flux, fps);
  await yieldToUi();
  report("Listo", 1);

  return {
    duration: end - start,
    sampleRate: buffer.sampleRate,
    bpm: Math.round(bpm * 10) / 10,
    beatOffset: offset,
    hits,
    rawOnsets: peaks.length,
  };
}

export function stepsPerBeat(resolution: GridResolution): number {
  return resolution / 4;
}

export function secondsPerStep(bpm: number, resolution: GridResolution): number {
  return 60 / bpm / stepsPerBeat(resolution);
}

export function quantizeHits(
  hits: DrumHit[],
  bpm: number,
  resolution: GridResolution,
  beatOffset: number,
  duration: number,
): QuantizedHit[] {
  const stepDur = secondsPerStep(bpm, resolution);
  const maxStep = Math.max(1, Math.round(duration / stepDur));
  const best = new Map<string, QuantizedHit>();

  for (const hit of hits) {
    const rel = hit.time - beatOffset;
    if (rel < -stepDur * 0.45) continue;
    const step = Math.max(0, Math.min(maxStep - 1, Math.round(rel / stepDur)));
    const key = `${hit.voice}:${step}`;
    const quantized: QuantizedHit = {
      id: hit.id,
      voice: hit.voice,
      velocity: hit.velocity,
      step,
      time: beatOffset + step * stepDur,
    };
    const prev = best.get(key);
    if (!prev || quantized.velocity > prev.velocity) best.set(key, quantized);
  }

  return [...best.values()].sort((a, b) => a.step - b.step || a.voice.localeCompare(b.voice));
}

export function totalSteps(
  duration: number,
  bpm: number,
  resolution: GridResolution,
): number {
  const stepsInBar = resolution;
  const raw = Math.ceil(duration / secondsPerStep(bpm, resolution));
  return Math.max(stepsInBar, Math.ceil(raw / stepsInBar) * stepsInBar);
}

export function barsFromSteps(steps: number, resolution: GridResolution): number {
  return Math.max(1, Math.ceil(steps / resolution));
}
