import type { DrumVoice } from "@/lib/types";

export function makeId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function envelope(t: number, decay: number): number {
  return Math.exp(-t / decay);
}

function noise(): number {
  return Math.random() * 2 - 1;
}

export function synthesizeVoice(
  voice: DrumVoice,
  sampleRate: number,
  velocity = 0.85,
): Float32Array {
  const dur =
    voice === "crash" || voice === "ride" || voice === "hihatOpen" ? 1.1 : 0.32;
  const n = Math.floor(sampleRate * dur);
  const out = new Float32Array(n);
  const v = velocity;

  if (voice === "kick") {
    for (let i = 0; i < n; i++) {
      const t = i / sampleRate;
      const freq = 148 * Math.exp(-t * 18) + 42;
      const click = Math.exp(-t * 80) * noise() * 0.12;
      out[i] = (Math.sin(2 * Math.PI * freq * t) * envelope(t, 0.12) + click) * v;
    }
    return out;
  }

  if (voice === "snare") {
    for (let i = 0; i < n; i++) {
      const t = i / sampleRate;
      const body = Math.sin(2 * Math.PI * 190 * t) * envelope(t, 0.08);
      const wires = highpassTick(i, sampleRate) * envelope(t, 0.07);
      out[i] = (body * 0.45 + wires * 0.7) * v;
    }
    return out;
  }

  if (voice === "hihatClosed" || voice === "hihatOpen") {
    const decay = voice === "hihatOpen" ? 0.22 : 0.035;
    for (let i = 0; i < n; i++) {
      const t = i / sampleRate;
      out[i] = highpassTick(i, sampleRate, 7000) * envelope(t, decay) * v * 0.7;
    }
    return out;
  }

  if (voice === "crash") {
    for (let i = 0; i < n; i++) {
      const t = i / sampleRate;
      out[i] = highpassTick(i, sampleRate, 2500) * envelope(t, 0.45) * v * 0.85;
    }
    return out;
  }

  if (voice === "ride") {
    for (let i = 0; i < n; i++) {
      const t = i / sampleRate;
      const bell = Math.sin(2 * Math.PI * 420 * t) * envelope(t, 0.18) * 0.2;
      out[i] = (highpassTick(i, sampleRate, 4000) * envelope(t, 0.2) * 0.55 + bell) * v;
    }
    return out;
  }

  const freq = voice === "tomHigh" ? 260 : voice === "tomMid" ? 175 : 115;
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    const f = freq * Math.exp(-t * 4);
    out[i] = Math.sin(2 * Math.PI * f * t) * envelope(t, 0.14) * v;
  }
  return out;
}

function highpassTick(i: number, sampleRate: number, cut = 3000): number {
  const n0 = noise();
  const n1 = noise();
  const hp = n0 - n1 * Math.min(0.95, cut / (sampleRate * 0.5));
  return hp;
}

export async function renderGrooveBuffer(
  ctx: AudioContext,
): Promise<{ buffer: AudioBuffer; bpm: number }> {
  const bpm = 120;
  const sampleRate = ctx.sampleRate;
  const spb = 60 / bpm;
  const bars = 8;
  const duration = bars * 4 * spb + 0.4;
  const buffer = ctx.createBuffer(1, Math.floor(duration * sampleRate), sampleRate);
  const data = buffer.getChannelData(0);

  const mix = (sample: Float32Array, at: number, gain = 1) => {
    const start = Math.floor(at * sampleRate);
    for (let i = 0; i < sample.length && start + i < data.length; i++) {
      data[start + i] += sample[i] * gain;
    }
  };

  const kick = synthesizeVoice("kick", sampleRate, 1);
  const snare = synthesizeVoice("snare", sampleRate, 0.92);
  const hat = synthesizeVoice("hihatClosed", sampleRate, 0.55);
  const crash = synthesizeVoice("crash", sampleRate, 0.8);
  const t1 = synthesizeVoice("tomHigh", sampleRate, 0.85);
  const t2 = synthesizeVoice("tomMid", sampleRate, 0.85);
  const t3 = synthesizeVoice("tomFloor", sampleRate, 0.9);

  for (let bar = 0; bar < bars; bar++) {
    const t0 = bar * 4 * spb;
    if (bar === 0) mix(crash, t0, 0.9);

    if (bar < 7) {
      mix(kick, t0);
      mix(kick, t0 + 2 * spb);
      mix(snare, t0 + spb);
      mix(snare, t0 + 3 * spb);
      for (let e = 0; e < 8; e++) mix(hat, t0 + e * (spb / 2), 0.7);
    } else {
      mix(kick, t0);
      mix(snare, t0 + spb);
      mix(t1, t0 + 2 * spb);
      mix(t1, t0 + 2 * spb + spb / 4);
      mix(t2, t0 + 2.5 * spb);
      mix(t2, t0 + 2.5 * spb + spb / 4);
      mix(t3, t0 + 3 * spb);
      mix(t3, t0 + 3 * spb + spb / 4);
      mix(crash, t0 + 3.5 * spb, 1);
    }
  }

  let peak = 1e-6;
  for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
  const g = 0.9 / peak;
  for (let i = 0; i < data.length; i++) data[i] *= g;

  return { buffer, bpm };
}

export function bufferToWavBlob(buffer: AudioBuffer): Blob {
  const samples = buffer.getChannelData(0);
  const wav = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(wav);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, samples.length * 2, true);
  let o = 44;
  for (let i = 0; i < samples.length; i++, o += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([wav], { type: "audio/wav" });
}
