"use client";

import { useEffect, useRef } from "react";

import { renderDrumScore } from "@/lib/notation/vex";
import type { GridResolution, QuantizedHit } from "@/lib/types";

export function ScoreView({
  hits,
  bpm,
  resolution,
  bars,
  emptyLabel,
}: {
  hits: QuantizedHit[];
  bpm: number;
  resolution: GridResolution;
  bars: number;
  emptyLabel?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const draw = () => {
      const width = Math.max(320, el.clientWidth);
      void renderDrumScore(el, hits, bpm, resolution, Math.max(1, bars), width).catch(
        (error: unknown) => {
          el.replaceChildren();
          const p = document.createElement("p");
          p.className = "px-4 py-8 text-center text-sm text-destructive";
          p.textContent =
            error instanceof Error
              ? error.message
              : "No se pudo dibujar la partitura.";
          el.append(p);
        },
      );
    };

    draw();
    const observer = new ResizeObserver(() => draw());
    observer.observe(el);
    return () => observer.disconnect();
  }, [hits, bpm, resolution, bars]);

  return (
    <div className="score-paper min-h-[160px] overflow-x-auto rounded-xl ring-1 ring-foreground/10">
      {bars === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-muted-foreground">
          {emptyLabel ?? "Aún no hay compases que mostrar."}
        </p>
      ) : (
        <div ref={ref} className="min-h-[140px] w-full" />
      )}
    </div>
  );
}
