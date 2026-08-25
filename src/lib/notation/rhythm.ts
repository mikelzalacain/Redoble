import type { DrumVoice, GridResolution, QuantizedHit } from "@/lib/types";

export interface RhythmEvent {
  duration: "w" | "h" | "q" | "8" | "16" | "32";
  steps: number;
  rest: boolean;
  voices: DrumVoice[];
  velocity: number;
  beamable: boolean;
}

const DURATION_BY_STEPS_16: Record<number, RhythmEvent["duration"]> = {
  1: "16",
  2: "8",
  4: "q",
  8: "h",
  16: "w",
};

const DURATION_BY_STEPS_8: Record<number, RhythmEvent["duration"]> = {
  1: "8",
  2: "q",
  4: "h",
  8: "w",
};

const DURATION_BY_STEPS_32: Record<number, RhythmEvent["duration"]> = {
  1: "32",
  2: "16",
  4: "8",
  8: "q",
  16: "h",
  32: "w",
};

function durationFor(steps: number, resolution: GridResolution): RhythmEvent["duration"] {
  const table =
    resolution === 8
      ? DURATION_BY_STEPS_8
      : resolution === 32
        ? DURATION_BY_STEPS_32
        : DURATION_BY_STEPS_16;
  return table[steps] ?? (resolution === 8 ? "8" : resolution === 32 ? "32" : "16");
}

function slotVoices(
  hits: QuantizedHit[],
  barStart: number,
  localStep: number,
): { voices: DrumVoice[]; velocity: number } {
  const step = barStart + localStep;
  const found = hits.filter((h) => h.step === step);
  return {
    voices: found.map((h) => h.voice),
    velocity: found.reduce((m, h) => Math.max(m, h.velocity), 0.7),
  };
}

function encodeRange(
  occupied: boolean[],
  voices: DrumVoice[][],
  velocities: number[],
  start: number,
  length: number,
  resolution: GridResolution,
): RhythmEvent[] {
  const sliceOcc = occupied.slice(start, start + length);
  const any = sliceOcc.some(Boolean);
  const firstOnly = sliceOcc[0] && sliceOcc.slice(1).every((v) => !v);
  const none = sliceOcc.every((v) => !v);
  const power = (length & (length - 1)) === 0;

  if (none && power) {
    return [
      {
        duration: durationFor(length, resolution),
        steps: length,
        rest: true,
        voices: [],
        velocity: 0,
        beamable: length <= resolution / 4,
      },
    ];
  }

  if (firstOnly && power) {
    return [
      {
        duration: durationFor(length, resolution),
        steps: length,
        rest: false,
        voices: voices[start],
        velocity: velocities[start],
        beamable: length <= resolution / 8 || (resolution === 16 && length <= 2),
      },
    ];
  }

  if (length === 1) {
    return [
      {
        duration: durationFor(1, resolution),
        steps: 1,
        rest: !any,
        voices: voices[start],
        velocity: velocities[start],
        beamable: true,
      },
    ];
  }

  const half = length >> 1;
  return [
    ...encodeRange(occupied, voices, velocities, start, half, resolution),
    ...encodeRange(occupied, voices, velocities, start + half, length - half, resolution),
  ];
}

export function eventsForBar(
  hits: QuantizedHit[],
  barIndex: number,
  resolution: GridResolution,
): RhythmEvent[] {
  const barStart = barIndex * resolution;
  const occupied = Array.from({ length: resolution }, () => false);
  const voices: DrumVoice[][] = Array.from({ length: resolution }, () => []);
  const velocities = Array.from({ length: resolution }, () => 0);

  for (let i = 0; i < resolution; i++) {
    const slot = slotVoices(hits, barStart, i);
    occupied[i] = slot.voices.length > 0;
    voices[i] = slot.voices;
    velocities[i] = slot.velocity;
  }

  const beat = resolution / 4;
  const events: RhythmEvent[] = [];
  for (let b = 0; b < 4; b++) {
    events.push(
      ...encodeRange(occupied, voices, velocities, b * beat, beat, resolution),
    );
  }
  return events;
}

export const NOTATION: Record<
  DrumVoice,
  { key: string; x: boolean; open?: boolean }
> = {
  kick: { key: "f/4", x: false },
  tomFloor: { key: "a/4", x: false },
  snare: { key: "c/5", x: false },
  tomMid: { key: "d/5", x: false },
  tomHigh: { key: "e/5", x: false },
  ride: { key: "f/5", x: true },
  hihatClosed: { key: "g/5", x: true },
  hihatOpen: { key: "g/5", x: true, open: true },
  crash: { key: "a/5", x: true },
};
