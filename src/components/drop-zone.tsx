"use client";

import { Drum, FolderOpen, Music2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const ACCEPT = "audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/ogg,audio/flac,audio/mp4,audio/x-m4a,.mp3,.wav,.ogg,.flac,.m4a,.aac";

export function DropZone({
  onFile,
  onExample,
  disabled,
}: {
  onFile: (file: File) => void;
  onExample: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-4 py-8 sm:py-14">
      <label
        className={cn(
          "group relative flex w-full cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-primary/40 bg-card/70 px-6 py-14 text-center shadow-sm transition hover:border-primary hover:bg-card",
          disabled && "pointer-events-none opacity-60",
        )}
      >
        <input
          type="file"
          accept={ACCEPT}
          className="sr-only"
          disabled={disabled}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onFile(file);
            e.target.value = "";
          }}
        />
        <span className="mb-4 flex size-14 items-center justify-center rounded-full bg-primary/15 text-primary">
          <Drum className="size-7" />
        </span>
        <h1 className="font-heading text-3xl tracking-tight sm:text-4xl">
          De MP3 a partitura de batería
        </h1>
        <p className="mt-3 max-w-lg text-pretty text-muted-foreground">
          Suelta un tema en el PC. Redoble detecta bombo, caja, charles, toms y
          platos, y te deja la partitura lista para tocar, corregir y exportar.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button type="button" size="lg" nativeButton={false} render={<span />}>
            <FolderOpen data-icon="inline-start" />
            Abrir audio
          </Button>
        </div>
        <p className="mt-4 text-xs text-muted-foreground">
          MP3, WAV, M4A, OGG o FLAC · el análisis corre en tu ordenador, sin
          subir nada a un servidor
        </p>
      </label>

      <div className="mt-6 flex flex-col items-center gap-2 sm:flex-row">
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={onExample}
        >
          <Music2 data-icon="inline-start" />
          Probar con un groove de ejemplo
        </Button>
        <p className="text-xs text-muted-foreground">
          Rock a 120 BPM, 8 compases, con redoble de toms
        </p>
      </div>
    </div>
  );
}
