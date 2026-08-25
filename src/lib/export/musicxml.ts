import { NOTATION } from "@/lib/notation/rhythm";
import { eventsForBar } from "@/lib/notation/rhythm";
import type { DrumVoice, GridResolution, QuantizedHit } from "@/lib/types";
import { VOICE_LABELS } from "@/lib/types";

const TYPE: Record<string, string> = {
  w: "whole",
  h: "half",
  q: "quarter",
  "8": "eighth",
  "16": "16th",
  "32": "32nd",
};

function xmlEscape(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function unpitched(voice: DrumVoice): string {
  const [stepOct] = NOTATION[voice].key.split("/");
  const step = stepOct[0].toUpperCase();
  const octave = stepOct.slice(1);
  const head = NOTATION[voice].x ? "<notehead>x</notehead>" : "";
  return `<unpitched><display-step>${step}</display-step><display-octave>${octave}</display-octave></unpitched>${head}`;
}

export function hitsToMusicXml(
  hits: QuantizedHit[],
  bpm: number,
  resolution: GridResolution,
  bars: number,
  title: string,
): string {
  const divisions = resolution / 4;
  const measures: string[] = [];

  for (let bar = 0; bar < bars; bar++) {
    const events = eventsForBar(hits, bar, resolution);
    const notes: string[] = [];
    if (bar === 0) {
      notes.push(`<attributes>
        <divisions>${divisions}</divisions>
        <key><fifths>0</fifths></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>percussion</sign><line>2</line></clef>
        <staff-details><staff-lines>5</staff-lines></staff-details>
      </attributes>
      <direction placement="above"><direction-type><metronome>
        <beat-unit>quarter</beat-unit><per-minute>${Math.round(bpm)}</per-minute>
      </metronome></direction-type></direction>`);
    }

    for (const ev of events) {
      const dur = ev.steps;
      const type = TYPE[ev.duration] ?? "16th";
      if (ev.rest || ev.voices.length === 0) {
        notes.push(
          `<note><rest/><duration>${dur}</duration><voice>1</voice><type>${type}</type><stem>up</stem></note>`,
        );
        continue;
      }
      ev.voices.forEach((voice, i) => {
        const chord = i > 0 ? "<chord/>" : "";
        notes.push(
          `<note>${chord}${unpitched(voice)}<duration>${dur}</duration><voice>1</voice><type>${type}</type><stem>up</stem><instrument id="P1-${voice}"/></note>`,
        );
      });
    }
    measures.push(`<measure number="${bar + 1}">${notes.join("")}</measure>`);
  }

  const scoreInstruments = (Object.keys(VOICE_LABELS) as DrumVoice[])
    .map(
      (v) =>
        `<score-instrument id="P1-${v}"><instrument-name>${xmlEscape(VOICE_LABELS[v])}</instrument-name></score-instrument>`,
    )
    .join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
  <work><work-title>${xmlEscape(title)}</work-title></work>
  <part-list>
    <score-part id="P1">
      <part-name>Batería</part-name>
      ${scoreInstruments}
    </score-part>
  </part-list>
  <part id="P1">
    ${measures.join("")}
  </part>
</score-partwise>
`;
}
