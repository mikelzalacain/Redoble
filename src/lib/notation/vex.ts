import { eventsForBar, NOTATION } from "@/lib/notation/rhythm";
import type { DrumVoice, GridResolution, QuantizedHit } from "@/lib/types";

const PAPER = "#f4efe4";
const INK = "#1c1612";

function keysFor(voices: DrumVoice[]): string[] {
  const unique = [...new Set(voices)];
  const keys = unique.map((v) => {
    const n = NOTATION[v];
    return n.x ? `${n.key}/x2` : n.key;
  });
  return keys.length ? keys : ["b/4"];
}

export async function renderDrumScore(
  container: HTMLDivElement,
  hits: QuantizedHit[],
  bpm: number,
  resolution: GridResolution,
  bars: number,
  width: number,
): Promise<void> {
  const {
    Annotation,
    AnnotationVerticalJustify,
    Beam,
    Formatter,
    Renderer,
    Stave,
    StaveNote,
    Stem,
    Voice,
  } = await import("vexflow");

  container.replaceChildren();
  const barsPerSystem = width < 720 ? 2 : width < 1100 ? 3 : 4;
  const systems = Math.max(1, Math.ceil(bars / barsPerSystem));
  const padX = 18;
  const staveWidth = Math.max(220, (width - padX * 2) / barsPerSystem);
  const systemH = 118;
  const height = systems * systemH + 36;

  const renderer = new Renderer(container, Renderer.Backends.SVG);
  renderer.resize(Math.max(width, 320), height);
  const ctx = renderer.getContext();
  ctx.setFillStyle(INK);
  ctx.setStrokeStyle(INK);

  const svg = container.querySelector("svg");
  if (svg) {
    svg.style.background = PAPER;
    svg.style.borderRadius = "12px";
    svg.style.width = "100%";
    svg.style.height = "auto";
    svg.setAttribute("aria-label", "Partitura de batería");
  }

  const makeNote = (duration: string, rest: boolean, voices: DrumVoice[]) => {
    if (rest) {
      return new StaveNote({
        clef: "percussion",
        keys: ["b/4"],
        duration: `${duration}r`,
        stemDirection: Stem.UP,
      });
    }

    const note = new StaveNote({
      clef: "percussion",
      keys: keysFor(voices),
      duration,
      stemDirection: Stem.UP,
    });

    if (voices.includes("hihatOpen")) {
      const mark = new Annotation("o")
        .setVerticalJustification(AnnotationVerticalJustify.TOP)
        .setFont("serif", 11, "normal");
      note.addModifier(mark, 0);
    }
    return note;
  };

  for (let sys = 0; sys < systems; sys++) {
    const y = 18 + sys * systemH;
    const startBar = sys * barsPerSystem;
    const count = Math.min(barsPerSystem, bars - startBar);

    for (let i = 0; i < count; i++) {
      const barIndex = startBar + i;
      const x = padX + i * staveWidth;
      const stave = new Stave(x, y, staveWidth);
      if (i === 0) {
        stave.addClef("percussion");
        if (sys === 0) {
          stave.addTimeSignature("4/4");
          stave.setTempo({ duration: "q", bpm: Math.round(bpm) }, -8);
        }
      }
      stave.setContext(ctx).draw();

      const events = eventsForBar(hits, barIndex, resolution);
      const notes = events.map((ev) => makeNote(ev.duration, ev.rest, ev.voices));
      const voice = new Voice({ numBeats: 4, beatValue: 4 }).setMode(Voice.Mode.SOFT);
      voice.addTickables(notes);
      new Formatter({ softmaxFactor: 4 })
        .joinVoices([voice])
        .format([voice], staveWidth - (i === 0 ? 72 : 18));
      voice.draw(ctx, stave);

      const beamGroup: typeof notes = [];
      const flushBeams = () => {
        if (beamGroup.length >= 2) {
          const groups = Beam.generateBeams(beamGroup, { stemDirection: Stem.UP });
          groups.forEach((beam) => beam.setContext(ctx).draw());
        }
        beamGroup.length = 0;
      };
      events.forEach((ev, idx) => {
        const n = notes[idx];
        const canBeam =
          !n.isRest() &&
          (ev.duration === "8" || ev.duration === "16" || ev.duration === "32");
        if (canBeam) beamGroup.push(n);
        else flushBeams();
      });
      flushBeams();
    }
  }
}

export function scoreSvgMarkup(container: HTMLElement): string | null {
  const svg = container.querySelector("svg");
  if (!svg) return null;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.style.background = PAPER;
  return `<?xml version="1.0" encoding="UTF-8"?>\n${clone.outerHTML}`;
}
