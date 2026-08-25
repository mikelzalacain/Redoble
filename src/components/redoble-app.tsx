"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Download,
  FileAudio,
  Loader2,
  Pause,
  Play,
  Printer,
  RefreshCw,
  Square,
} from "lucide-react";

import { DrumGrid } from "@/components/drum-grid";
import { DropZone } from "@/components/drop-zone";
import { ScoreView } from "@/components/score-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { bufferToWavBlob, renderGrooveBuffer } from "@/lib/audio/synth";
import {
  barsFromSteps,
  quantizeHits,
  secondsPerStep,
  totalSteps,
  transcribeDrums,
} from "@/lib/audio/transcribe";
import { midiBlob } from "@/lib/export/midi";
import { hitsToMusicXml } from "@/lib/export/musicxml";
import { downloadBlob, formatBpm, formatTime, slugify } from "@/lib/format";
import { scoreSvgMarkup } from "@/lib/notation/vex";
import { transport, type PlayMode } from "@/lib/playback";
import { makeId } from "@/lib/audio/synth";
import type {
  DrumHit,
  DrumVoice,
  GridResolution,
  QuantizedHit,
  Transcription,
} from "@/lib/types";
import { DRUM_VOICES, VOICE_COLORS, VOICE_LABELS } from "@/lib/types";

const MAX_OPTIONS = [
  { label: "30 s", value: 30 },
  { label: "90 s", value: 90 },
  { label: "3 min", value: 180 },
  { label: "Todo", value: 600 },
];

async function decodeFile(file: File): Promise<AudioBuffer> {
  const ctx = await transport.ensure();
  try {
    const data = await file.arrayBuffer();
    return await ctx.decodeAudioData(data.slice(0));
  } catch {
    throw new Error(
      "No se pudo leer el audio. Prueba con MP3 o WAV, o convierte el archivo.",
    );
  }
}

async function sliceBuffer(
  buffer: AudioBuffer,
  start: number,
  end: number,
): Promise<AudioBuffer> {
  const ctx = await transport.ensure();
  const s0 = Math.max(0, Math.floor(start * buffer.sampleRate));
  const s1 = Math.min(buffer.length, Math.floor(end * buffer.sampleRate));
  const length = Math.max(1, s1 - s0);
  const out = ctx.createBuffer(buffer.numberOfChannels, length, buffer.sampleRate);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    out.getChannelData(c).set(buffer.getChannelData(c).subarray(s0, s1));
  }
  return out;
}

function timedHits(
  hits: QuantizedHit[],
  bpm: number,
  resolution: GridResolution,
  offset: number,
): QuantizedHit[] {
  const stepDur = secondsPerStep(bpm, resolution);
  return hits.map((h) => ({ ...h, time: offset + h.step * stepDur }));
}

export function RedobleApp() {
  const [fileName, setFileName] = useState<string | null>(null);
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const [rawHits, setRawHits] = useState<DrumHit[]>([]);
  const [scoreHits, setScoreHits] = useState<QuantizedHit[]>([]);
  const [bpm, setBpm] = useState(120);
  const [beatOffset, setBeatOffset] = useState(0);
  const [duration, setDuration] = useState(0);
  const [resolution, setResolution] = useState<GridResolution>(16);
  const [sensitivity, setSensitivity] = useState(0.55);
  const [maxSeconds, setMaxSeconds] = useState(90);
  const [stage, setStage] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [playMode, setPlayMode] = useState<PlayMode>("both");
  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  const [rawOnsets, setRawOnsets] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  const steps = useMemo(
    () => totalSteps(duration, bpm, resolution),
    [duration, bpm, resolution],
  );
  const bars = useMemo(
    () => barsFromSteps(steps, resolution),
    [steps, resolution],
  );
  const displayHits = useMemo(
    () => timedHits(scoreHits, bpm, resolution, beatOffset),
    [scoreHits, bpm, resolution, beatOffset],
  );
  const playStep = playing
    ? Math.max(
        0,
        Math.round((playhead - beatOffset) / secondsPerStep(bpm, resolution)),
      )
    : null;

  const resetTransport = useCallback(() => {
    transport.stop();
    transport.seek(0);
    setPlaying(false);
    setPlayhead(0);
  }, []);

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      if (transport.isPlaying()) {
        const t = transport.currentTime();
        setPlayhead(t);
        setPlaying(true);
        if (duration && t >= duration) {
          resetTransport();
        }
      } else if (playing) {
        setPlaying(false);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [duration, playing, resetTransport]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      e.preventDefault();
      void togglePlay();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buffer, displayHits, bpm, resolution, playMode, duration, playing]);

  async function runTranscription(
    audio: AudioBuffer,
    name: string,
    opts?: { start?: number },
  ) {
    setError(null);
    setStage("Leyendo audio");
    setProgress(0.02);
    setFileName(name);
    resetTransport();
    try {
      const start = opts?.start ?? 0;
      const result: Transcription = await transcribeDrums(
        audio,
        { sensitivity, maxSeconds, startSeconds: start },
        (p) => {
          setStage(p.stage);
          setProgress(p.ratio);
        },
      );
      const end = Math.min(audio.duration, start + maxSeconds);
      const sliced = await sliceBuffer(audio, start, end);
      setBuffer(sliced);
      transport.setOriginal(sliced);
      setRawHits(result.hits.map((h) => ({ ...h, time: h.time - start })));
      setBpm(result.bpm);
      setBeatOffset(result.beatOffset);
      setDuration(sliced.duration);
      setRawOnsets(result.rawOnsets);
      const q = quantizeHits(
        result.hits.map((h) => ({ ...h, time: h.time - start })),
        result.bpm,
        resolution,
        result.beatOffset,
        sliced.duration,
      );
      setScoreHits(q);
      setStage(null);
      setProgress(1);
    } catch (err) {
      setStage(null);
      setBuffer(null);
      setScoreHits([]);
      setError(err instanceof Error ? err.message : "Falló la transcripción.");
    }
  }

  async function onFile(file: File) {
    try {
      setStage("Decodificando");
      setProgress(0.01);
      const audio = await decodeFile(file);
      await runTranscription(audio, file.name);
    } catch (err) {
      setStage(null);
      setError(err instanceof Error ? err.message : "No se pudo abrir el archivo.");
    }
  }

  async function onExample() {
    try {
      setStage("Creando groove de ejemplo");
      setProgress(0.05);
      const ctx = await transport.ensure();
      const { buffer: groove } = await renderGrooveBuffer(ctx);
      await runTranscription(groove, "groove-ejemplo.wav");
    } catch (err) {
      setStage(null);
      setError(err instanceof Error ? err.message : "No se pudo crear el ejemplo.");
    }
  }

  async function reanalyze() {
    if (!buffer) return;
    await runTranscription(buffer, fileName ?? "audio.wav", { start: 0 });
  }

  function toggleHit(voice: DrumVoice, step: number) {
    setScoreHits((prev) => {
      const exists = prev.find((h) => h.voice === voice && h.step === step);
      if (exists) return prev.filter((h) => h !== exists);
      return [
        ...prev,
        {
          id: makeId(),
          voice,
          step,
          velocity: 0.85,
          time: beatOffset + step * secondsPerStep(bpm, resolution),
        },
      ];
    });
  }

  function changeResolution(next: GridResolution) {
    if (next === resolution) return;
    const factor = next / resolution;
    setScoreHits((prev) => {
      const map = new Map<string, QuantizedHit>();
      for (const hit of prev) {
        const step = Math.round(hit.step * factor);
        const key = `${hit.voice}:${step}`;
        map.set(key, { ...hit, step });
      }
      return [...map.values()];
    });
    setResolution(next);
  }

  async function togglePlay() {
    if (!buffer) return;
    if (transport.isPlaying()) {
      transport.stop();
      setPlaying(false);
      return;
    }
    await transport.play(displayHits, bpm, resolution, playMode, duration);
    setPlaying(true);
  }

  function stopPlay() {
    resetTransport();
  }

  function exportMidi() {
    downloadBlob(
      midiBlob(displayHits, bpm, resolution),
      `${slugify(fileName ?? "redoble")}.mid`,
    );
  }

  function exportXml() {
    const xml = hitsToMusicXml(
      displayHits,
      bpm,
      resolution,
      bars,
      fileName ?? "Batería",
    );
    downloadBlob(
      new Blob([xml], { type: "application/vnd.recordare.musicxml+xml" }),
      `${slugify(fileName ?? "redoble")}.musicxml`,
    );
  }

  function exportSvg() {
    const paper = document.querySelector(".score-paper");
    if (!(paper instanceof HTMLElement)) return;
    const markup = scoreSvgMarkup(paper);
    if (!markup) return;
    downloadBlob(
      new Blob([markup], { type: "image/svg+xml" }),
      `${slugify(fileName ?? "redoble")}.svg`,
    );
  }

  function exportWav() {
    if (!buffer) return;
    downloadBlob(bufferToWavBlob(buffer), `${slugify(fileName ?? "redoble")}-recorte.wav`);
  }

  const analyzing = stage !== null;
  const empty = !buffer && !analyzing;

  return (
    <div
      className="flex min-h-full flex-1 flex-col"
      onDragOver={(e) => {
        e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        const file = e.dataTransfer.files?.[0];
        if (file) void onFile(file);
      }}
    >
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b bg-background/90 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground">
            Rd
          </span>
          <div>
            <p className="text-sm font-semibold leading-none">Redoble</p>
            <p className="text-xs text-muted-foreground">
              Partitura de batería para PC
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".mp3,.wav,.ogg,.flac,.m4a,.aac,audio/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void onFile(file);
              e.target.value = "";
            }}
          />
          <Button
            variant="outline"
            onClick={() => fileRef.current?.click()}
            disabled={analyzing}
          >
            <FileAudio data-icon="inline-start" />
            Abrir
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="outline" disabled={!buffer} />}
            >
              <Download data-icon="inline-start" />
              Exportar
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={exportMidi}>
                MIDI (batería GM)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={exportXml}>
                MusicXML (MuseScore, Guitar Pro)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={exportSvg}>
                SVG de la partitura
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => window.print()}>
                Imprimir / PDF
              </DropdownMenuItem>
              <DropdownMenuItem onClick={exportWav}>
                Recorte de audio (WAV)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Tooltip>
            <TooltipTrigger
              render={<Button variant="outline" onClick={() => window.print()} disabled={!buffer} />}
            >
              <Printer />
            </TooltipTrigger>
            <TooltipContent>Imprimir partitura</TooltipContent>
          </Tooltip>
        </div>
      </header>

      {empty ? (
        <DropZone onFile={onFile} onExample={onExample} disabled={analyzing} />
      ) : (
        <div className="grid flex-1 gap-4 p-4 xl:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="print:hidden space-y-4">
            <Card size="sm">
              <CardHeader>
                <CardTitle className="truncate">{fileName}</CardTitle>
                <CardDescription>
                  {formatTime(duration)} · {scoreHits.length} golpes ·{" "}
                  {rawOnsets} ataques
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="bpm">Tempo</Label>
                    <span className="font-mono text-xs">{formatBpm(bpm)} BPM</span>
                  </div>
                  <Slider
                    id="bpm"
                    min={60}
                    max={180}
                    step={0.5}
                    value={[bpm]}
                    onValueChange={(v) => setBpm(Array.isArray(v) ? v[0] : v)}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Resolución</Label>
                  <ToggleGroup
                    value={[String(resolution)]}
                    onValueChange={(v) => {
                      const next = Number(v[0]) as GridResolution;
                      if (next === 8 || next === 16 || next === 32) {
                        changeResolution(next);
                      }
                    }}
                    className="w-full"
                  >
                    <ToggleGroupItem value="8" className="flex-1">
                      8avos
                    </ToggleGroupItem>
                    <ToggleGroupItem value="16" className="flex-1">
                      16avos
                    </ToggleGroupItem>
                    <ToggleGroupItem value="32" className="flex-1">
                      32avos
                    </ToggleGroupItem>
                  </ToggleGroup>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>Sensibilidad</Label>
                    <span className="font-mono text-xs">
                      {Math.round(sensitivity * 100)}%
                    </span>
                  </div>
                  <Slider
                    min={0.15}
                    max={0.95}
                    step={0.01}
                    value={[sensitivity]}
                    onValueChange={(v) =>
                      setSensitivity(Array.isArray(v) ? v[0] : v)
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    Más alta: más charles y ghost notes. Más baja: solo los
                    golpes gordos.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label>Fragmento a analizar</Label>
                  <ToggleGroup
                    value={[String(maxSeconds)]}
                    onValueChange={(v) => {
                      const n = Number(v[0]);
                      if (n) setMaxSeconds(n);
                    }}
                    className="w-full flex-wrap"
                  >
                    {MAX_OPTIONS.map((opt) => (
                      <ToggleGroupItem
                        key={opt.value}
                        value={String(opt.value)}
                        className="flex-1"
                      >
                        {opt.label}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </div>
                <Button
                  className="w-full"
                  variant="secondary"
                  onClick={() => void reanalyze()}
                  disabled={analyzing || !buffer}
                >
                  <RefreshCw data-icon="inline-start" />
                  Volver a transcribir
                </Button>
                <Button
                  className="w-full"
                  variant="outline"
                  onClick={() => {
                    setScoreHits(
                      quantizeHits(rawHits, bpm, resolution, beatOffset, duration),
                    );
                  }}
                  disabled={rawHits.length === 0}
                >
                  Restaurar golpes detectados
                </Button>
              </CardContent>
            </Card>

            <Card size="sm">
              <CardHeader>
                <CardTitle>Leyenda</CardTitle>
                <CardDescription>Clave de percusión, plicas hacia arriba</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-1.5">
                {DRUM_VOICES.map((voice) => (
                  <div key={voice} className="flex items-center gap-2 text-xs">
                    <span
                      className="size-2.5 rounded-full"
                      style={{ background: VOICE_COLORS[voice] }}
                    />
                    {VOICE_LABELS[voice]}
                    <span className="ml-auto text-muted-foreground">
                      {voice === "hihatClosed" ||
                      voice === "hihatOpen" ||
                      voice === "crash" ||
                      voice === "ride"
                        ? "cabeza en X"
                        : "cabeza oval"}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </aside>

          <section className="flex min-w-0 flex-col gap-4">
            {error ? (
              <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                {error}
              </div>
            ) : null}

            {analyzing ? (
              <Card>
                <CardContent className="py-8">
                  <Progress value={progress * 100} className="w-full">
                    <div className="flex w-full items-center gap-2">
                      <Loader2 className="size-4 animate-spin" />
                      <ProgressLabel>{stage}</ProgressLabel>
                      <ProgressValue />
                    </div>
                  </Progress>
                  <p className="mt-3 text-sm text-muted-foreground">
                    El análisis se hace en el navegador. Temas largos o con
                    mezcla densa tardan un poco más.
                  </p>
                </CardContent>
              </Card>
            ) : null}

            <div className="print:block">
              <div className="mb-2 flex flex-wrap items-end justify-between gap-2 print:mb-3">
                <div>
                  <h2 className="text-lg font-semibold">Partitura</h2>
                  <p className="text-sm text-muted-foreground">
                    {bars} compases · 4/4 · negra = {Math.round(bpm)}
                  </p>
                </div>
                <div className="print:hidden flex gap-2">
                  <Badge variant="secondary">Batería</Badge>
                  <Badge variant="outline">GM / clave de percusión</Badge>
                </div>
              </div>
              <ScoreView
                hits={displayHits}
                bpm={bpm}
                resolution={resolution}
                bars={bars}
              />
            </div>

            <Tabs defaultValue="grid" className="print:hidden">
              <TabsList>
                <TabsTrigger value="grid">Rejilla</TabsTrigger>
                <TabsTrigger value="help">Cómo usarlo</TabsTrigger>
              </TabsList>
              <TabsContent value="grid" className="mt-3">
                <p className="mb-2 text-sm text-muted-foreground">
                  Haz clic en una celda para añadir o quitar un golpe. Así
                  corriges lo que el detector se invente o se deje.
                </p>
                <DrumGrid
                  hits={displayHits}
                  resolution={resolution}
                  bars={bars}
                  playStep={playStep}
                  onToggle={toggleHit}
                />
              </TabsContent>
              <TabsContent value="help" className="mt-3 space-y-2 text-sm text-muted-foreground">
                <p>
                  Redoble no usa una red neuronal: separa la percusión del resto
                  del tema, busca ataques y clasifica bombo, caja, charles, toms
                  y platos por su espectro.
                </p>
                <p>
                  Funciona especialmente bien con pistas de batería solas o
                  mezclas donde el kit se oye claro. En temas con guitarra muy
                  distorsionada o electrónica, revisa la rejilla.
                </p>
                <p>
                  Exporta MIDI para el DAW, MusicXML para MuseScore, o imprime
                  la partitura en PDF desde el navegador.
                </p>
              </TabsContent>
            </Tabs>

            <div className="print:hidden sticky bottom-3 z-10 flex flex-col gap-3 rounded-xl border bg-card/95 p-3 shadow-lg backdrop-blur sm:flex-row sm:items-center">
              <div className="flex items-center gap-2">
                <Button size="icon-lg" onClick={() => void togglePlay()} disabled={!buffer}>
                  {playing ? <Pause /> : <Play />}
                </Button>
                <Button size="icon" variant="outline" onClick={stopPlay} disabled={!buffer}>
                  <Square />
                </Button>
                <span className="font-mono text-sm tabular-nums">
                  {formatTime(playhead)} / {formatTime(duration)}
                </span>
              </div>
              <Separator orientation="vertical" className="hidden h-8 sm:block" />
              <ToggleGroup
                value={[playMode]}
                onValueChange={(v) => {
                  if (v[0] === "original" || v[0] === "drums" || v[0] === "both") {
                    setPlayMode(v[0]);
                  }
                }}
              >
                <ToggleGroupItem value="original">Original</ToggleGroupItem>
                <ToggleGroupItem value="drums">Solo kit</ToggleGroupItem>
                <ToggleGroupItem value="both">Juntos</ToggleGroupItem>
              </ToggleGroup>
              <p className="text-xs text-muted-foreground sm:ml-auto">
                Espacio para reproducir · el kit se oye con sonidos sintetizados
              </p>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
