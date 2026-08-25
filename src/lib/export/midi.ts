import { MIDI_NOTES } from "@/lib/types";
import type { GridResolution, QuantizedHit } from "@/lib/types";

function vlq(value: number): number[] {
  const bytes = [value & 0x7f];
  let n = value >> 7;
  while (n > 0) {
    bytes.unshift((n & 0x7f) | 0x80);
    n >>= 7;
  }
  return bytes;
}

function u16(n: number): number[] {
  return [(n >> 8) & 0xff, n & 0xff];
}

function u32(n: number): number[] {
  return [(n >> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

export function hitsToMidi(
  hits: QuantizedHit[],
  bpm: number,
  resolution: GridResolution,
  ppq = 480,
): Uint8Array {
  const usPerQ = Math.round(60_000_000 / Math.max(40, bpm));
  const events: { tick: number; bytes: number[] }[] = [];

  events.push({
    tick: 0,
    bytes: [0xff, 0x51, 0x03, (usPerQ >> 16) & 0xff, (usPerQ >> 8) & 0xff, usPerQ & 0xff],
  });
  events.push({ tick: 0, bytes: [0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08] });
  events.push({ tick: 0, bytes: [0xc9, 0x00] });

  const ticksPerStep = (ppq * 4) / resolution;

  for (const hit of hits) {
    const tick = Math.round(hit.step * ticksPerStep);
    const note = MIDI_NOTES[hit.voice];
    const vel = Math.max(1, Math.min(127, Math.round(hit.velocity * 110)));
    events.push({ tick, bytes: [0x99, note, vel] });
    events.push({ tick: tick + Math.round(ppq / 8), bytes: [0x89, note, 0] });
  }

  events.sort((a, b) => a.tick - b.tick);
  const track: number[] = [];
  let last = 0;
  for (const ev of events) {
    track.push(...vlq(ev.tick - last), ...ev.bytes);
    last = ev.tick;
  }
  track.push(...vlq(0), 0xff, 0x2f, 0x00);

  const header = [0x4d, 0x54, 0x68, 0x64, ...u32(6), ...u16(0), ...u16(1), ...u16(ppq)];
  const chunk = [0x4d, 0x54, 0x72, 0x6b, ...u32(track.length), ...track];
  return new Uint8Array([...header, ...chunk]);
}

export function midiBlob(
  hits: QuantizedHit[],
  bpm: number,
  resolution: GridResolution,
): Blob {
  return new Blob([hitsToMidi(hits, bpm, resolution) as BlobPart], {
    type: "audio/midi",
  });
}
