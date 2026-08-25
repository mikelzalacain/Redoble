import { synthesizeVoice } from "@/lib/audio/synth";
import type { DrumVoice, GridResolution, QuantizedHit } from "@/lib/types";

export type PlayMode = "original" | "drums" | "both";

export class TransportEngine {
  private ctx: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private drumNodes: AudioBufferSourceNode[] = [];
  private gainOriginal: GainNode | null = null;
  private gainDrums: GainNode | null = null;
  private startedAt = 0;
  private offset = 0;
  private playing = false;
  private originalBuffer: AudioBuffer | null = null;
  private samples = new Map<DrumVoice, AudioBuffer>();

  async ensure(): Promise<AudioContext> {
    if (!this.ctx) this.ctx = new AudioContext();
    if (this.ctx.state === "suspended") await this.ctx.resume();
    return this.ctx;
  }

  setOriginal(buffer: AudioBuffer | null) {
    this.originalBuffer = buffer;
  }

  getContext(): AudioContext | null {
    return this.ctx;
  }

  isPlaying(): boolean {
    return this.playing;
  }

  currentTime(): number {
    if (!this.ctx || !this.playing) return this.offset;
    return this.offset + (this.ctx.currentTime - this.startedAt);
  }

  async prepareSamples() {
    const ctx = await this.ensure();
    const voices: DrumVoice[] = [
      "kick",
      "snare",
      "hihatClosed",
      "hihatOpen",
      "tomHigh",
      "tomMid",
      "tomFloor",
      "crash",
      "ride",
    ];
    for (const voice of voices) {
      const data = synthesizeVoice(voice, ctx.sampleRate);
      const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
      buf.getChannelData(0).set(data);
      this.samples.set(voice, buf);
    }
  }

  stop() {
    this.offset = this.currentTime();
    this.source?.stop();
    this.source?.disconnect();
    this.source = null;
    for (const n of this.drumNodes) {
      try {
        n.stop();
      } catch {
        /* already stopped */
      }
      n.disconnect();
    }
    this.drumNodes = [];
    this.gainOriginal?.disconnect();
    this.gainDrums?.disconnect();
    this.gainOriginal = null;
    this.gainDrums = null;
    this.playing = false;
  }

  seek(seconds: number) {
    const was = this.playing;
    this.stop();
    this.offset = Math.max(0, seconds);
    if (was) {
      /* caller restarts */
    }
  }

  async play(
    hits: QuantizedHit[],
    _bpm: number,
    _resolution: GridResolution,
    mode: PlayMode,
    duration: number,
  ) {
    const ctx = await this.ensure();
    await this.prepareSamples();
    this.stop();
    this.playing = true;
    this.startedAt = ctx.currentTime;
    const start = this.offset;

    this.gainOriginal = ctx.createGain();
    this.gainDrums = ctx.createGain();
    this.gainOriginal.gain.value = mode === "drums" ? 0 : 0.85;
    this.gainDrums.gain.value = mode === "original" ? 0 : 0.95;
    this.gainOriginal.connect(ctx.destination);
    this.gainDrums.connect(ctx.destination);

    if (this.originalBuffer && mode !== "drums") {
      const src = ctx.createBufferSource();
      src.buffer = this.originalBuffer;
      src.connect(this.gainOriginal);
      src.start(ctx.currentTime, Math.min(start, Math.max(0, this.originalBuffer.duration - 0.01)));
      src.onended = () => {
        if (this.source === src) {
          this.playing = false;
          this.offset = 0;
        }
      };
      this.source = src;
    }

    if (mode !== "original") {
      for (const hit of hits) {
        const when = hit.time - start;
        if (when < -0.02) continue;
        const buf = this.samples.get(hit.voice);
        if (!buf) continue;
        const node = ctx.createBufferSource();
        const g = ctx.createGain();
        g.gain.value = hit.velocity;
        node.buffer = buf;
        node.connect(g);
        g.connect(this.gainDrums);
        node.start(ctx.currentTime + Math.max(0, when));
        this.drumNodes.push(node);
      }
    }

    const remain = Math.max(0.05, duration - start);
    window.setTimeout(() => {
      if (this.playing && this.currentTime() >= duration - 0.05) {
        this.stop();
        this.offset = 0;
      }
    }, remain * 1000 + 80);
  }
}

export const transport = new TransportEngine();
