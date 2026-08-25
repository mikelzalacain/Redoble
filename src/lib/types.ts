export const DRUM_VOICES = [
  "crash",
  "ride",
  "hihatOpen",
  "hihatClosed",
  "tomHigh",
  "tomMid",
  "tomFloor",
  "snare",
  "kick",
] as const;

export type DrumVoice = (typeof DRUM_VOICES)[number];

export type GridResolution = 8 | 16 | 32;

export interface DrumHit {
  id: string;
  time: number;
  voice: DrumVoice;
  velocity: number;
}

export interface Transcription {
  duration: number;
  sampleRate: number;
  bpm: number;
  beatOffset: number;
  hits: DrumHit[];
  rawOnsets: number;
}

export interface TranscribeOptions {
  sensitivity: number;
  maxSeconds: number;
  startSeconds?: number;
}

export interface TranscribeProgress {
  stage: string;
  ratio: number;
}

export interface QuantizedHit {
  id: string;
  voice: DrumVoice;
  velocity: number;
  step: number;
  time: number;
}

export const VOICE_LABELS: Record<DrumVoice, string> = {
  crash: "Crash",
  ride: "Ride",
  hihatOpen: "Charles abierto",
  hihatClosed: "Charles cerrado",
  tomHigh: "Tom agudo",
  tomMid: "Tom medio",
  tomFloor: "Tom de suelo",
  snare: "Caja",
  kick: "Bombo",
};

export const VOICE_SHORT: Record<DrumVoice, string> = {
  crash: "Cr",
  ride: "Rd",
  hihatOpen: "Ho",
  hihatClosed: "Hc",
  tomHigh: "T1",
  tomMid: "T2",
  tomFloor: "Tf",
  snare: "Sn",
  kick: "Bd",
};

export const MIDI_NOTES: Record<DrumVoice, number> = {
  kick: 36,
  snare: 38,
  hihatClosed: 42,
  hihatOpen: 46,
  tomHigh: 50,
  tomMid: 47,
  tomFloor: 43,
  crash: 49,
  ride: 51,
};

export const VOICE_COLORS: Record<DrumVoice, string> = {
  crash: "#f0c14b",
  ride: "#d4a017",
  hihatOpen: "#7dd3c0",
  hihatClosed: "#2f9e8f",
  tomHigh: "#f0a36b",
  tomMid: "#e07a3d",
  tomFloor: "#c45c26",
  snare: "#e85d4c",
  kick: "#6b8cff",
};
