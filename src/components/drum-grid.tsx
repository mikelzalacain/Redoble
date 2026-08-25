"use client";

import { DRUM_VOICES, VOICE_COLORS, VOICE_LABELS } from "@/lib/types";
import type { DrumVoice, GridResolution, QuantizedHit } from "@/lib/types";
import { cn } from "@/lib/utils";

export function DrumGrid({
  hits,
  resolution,
  bars,
  playStep,
  onToggle,
}: {
  hits: QuantizedHit[];
  resolution: GridResolution;
  bars: number;
  playStep: number | null;
  onToggle: (voice: DrumVoice, step: number) => void;
}) {
  const steps = Math.max(resolution, bars * resolution);
  const present = new Set(hits.map((h) => `${h.voice}:${h.step}`));

  return (
    <div className="overflow-x-auto rounded-xl ring-1 ring-foreground/10">
      <div
        className="min-w-max bg-card"
        style={{
          display: "grid",
          gridTemplateColumns: `7.5rem repeat(${steps}, minmax(1.15rem, 1fr))`,
        }}
      >
        <div className="sticky left-0 z-10 border-b border-r bg-card px-2 py-2 text-xs font-medium text-muted-foreground">
          Pieza
        </div>
        {Array.from({ length: steps }, (_, step) => {
          const inBar = step % resolution;
          const beat = inBar % (resolution / 4) === 0;
          const barStart = inBar === 0;
          return (
            <div
              key={`h-${step}`}
              className={cn(
                "border-b py-1 text-center font-mono text-[10px] text-muted-foreground",
                barStart && "border-l border-primary/40",
                beat && "font-semibold text-foreground",
                playStep === step && "bg-primary/25 text-foreground",
              )}
            >
              {barStart ? Math.floor(step / resolution) + 1 : beat ? "·" : ""}
            </div>
          );
        })}

        {DRUM_VOICES.map((voice) => (
          <Row
            key={voice}
            voice={voice}
            steps={steps}
            resolution={resolution}
            present={present}
            playStep={playStep}
            onToggle={onToggle}
          />
        ))}
      </div>
    </div>
  );
}

function Row({
  voice,
  steps,
  resolution,
  present,
  playStep,
  onToggle,
}: {
  voice: DrumVoice;
  steps: number;
  resolution: GridResolution;
  present: Set<string>;
  playStep: number | null;
  onToggle: (voice: DrumVoice, step: number) => void;
}) {
  return (
    <>
      <div className="sticky left-0 z-10 flex items-center gap-2 border-r bg-card px-2 py-1 text-xs">
        <span
          className="size-2.5 rounded-full"
          style={{ background: VOICE_COLORS[voice] }}
        />
        <span className="truncate">{VOICE_LABELS[voice]}</span>
      </div>
      {Array.from({ length: steps }, (_, step) => {
        const on = present.has(`${voice}:${step}`);
        const inBar = step % resolution;
        const beat = inBar % (resolution / 4) === 0;
        const barStart = inBar === 0;
        return (
          <button
            key={`${voice}-${step}`}
            type="button"
            aria-label={`${VOICE_LABELS[voice]}, pulso ${step + 1}`}
            aria-pressed={on}
            onClick={() => onToggle(voice, step)}
            className={cn(
              "h-7 border-b border-black/5 transition",
              barStart && "border-l border-primary/40",
              beat ? "bg-foreground/4" : "bg-background/40",
              playStep === step && "ring-1 ring-inset ring-primary",
              on && "brightness-110",
            )}
            style={on ? { background: VOICE_COLORS[voice] } : undefined}
          />
        );
      })}
    </>
  );
}
