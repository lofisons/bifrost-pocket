// Bifrost Pocket's piano roll: lofisounds' roll over the loop in hand. Rows are the
// key's own notes around the track's octave, with any note written outside
// them shaded; the other melodic tracks' notes of the section are ghosts.
// Touch empty space to write a note (a chord, when chords are on); drag a
// note to move it, its right edge to stretch it; touch it to pick it; double
// click to remove it; the lane under the notes sets their strength.
import { app, act, live, pattern, track, writeNote, trackStyle } from "../../lib/app";
import { TICKS_PER_STEP, scalePitches, chordOn, type Note } from "../../lib/api";
import { css } from "../../lib/dom";
import { PianoRoll } from "../lofisounds/react/PianoRoll";

type Shown = { pitch: number; start: number; length: number; velocity: number; note: Note };
const steps = (ticks: number) => ticks / TICKS_PER_STEP;
const shown = (n: Note): Shown => ({ pitch: n.pitch, start: steps(n.start), length: steps(n.length), velocity: n.velocity, note: n });

export default function Roll() {
  const pat = pattern();
  const bars = pat?.bars ?? 1;
  const total = bars * 16;
  const t = track();
  const scale = t?.scale ?? app.project?.scale ?? { root: 0, kind: "minor" };
  const base = ((t?.octave ?? 4) + 1) * 12;

  const key = new Set(scalePitches(scale, 0, 127));
  const set = new Set(scalePitches(scale, Math.max(0, base - 12), Math.min(127, base + 31)));
  for (const n of pat?.notes ?? []) set.add(n.pitch);
  const rows = [...set].sort((a, b) => b - a);
  const notes = (pat?.notes ?? []).map(shown);
  // the other melodic tracks' notes of the section, as ghosts
  const ghosts = (app.project?.tracks ?? [])
    .filter((o, i) => i !== app.track && o.kind !== "drums")
    .flatMap((o) => (o.slots[app.section]?.notes ?? []).filter((n) => n.start < total * TICKS_PER_STEP).map(shown));

  const head = (() => {
    const st = app.status?.tracks[app.track];
    if (!st || !pat || !app.status?.playing || app.status.song_mode || st.active !== app.section) return -1;
    return st.progress * total;
  })();

  const spell = (pitch: number): number[] => (t?.chord_mode ? chordOn(scale, pitch, t.chord_mode) : [pitch]);
  function blip(pitches: number[]) {
    for (const p of pitches) live({ type: "note_on", track: app.track, pitch: p, velocity: 0.7 });
    setTimeout(() => {
      for (const p of pitches) live({ type: "note_off", track: app.track, pitch: p });
    }, 220);
  }
  const where = (n: Note) => ({ track: app.track, slot: app.section, start: n.start, pitch: n.pitch });

  return (
    <div className="roll" data-pocket="roll" style={{ ...css(trackStyle(t)), height: "100%" }}>
      <PianoRoll<Shown>
        rows={rows}
        inKey={(p) => key.has(p)}
        root={scale.root}
        steps={total}
        beatsPerBar={app.project?.meter?.beats ?? 4}
        notes={notes}
        ghosts={ghosts}
        playhead={head}
        velocityLane
        home={base + 12}
        label="notes of the loop"
        isPicked={(n) => app.pick?.start === n.note.start && app.pick?.pitch === n.note.pitch}
        onWrite={(pitch, step) => {
          const pitches = spell(pitch);
          blip(pitches);
          void writeNote(pitches, step, Math.min(app.noteLen, total - step));
        }}
        onAudition={(p) => blip([p])}
        onPick={(n) => {
          // a touch picks the note (its detail shows below); a second touch lets it go
          const same = app.pick?.start === n.note.start && app.pick?.pitch === n.note.pitch;
          app.pick = same ? null : { start: n.note.start, pitch: n.note.pitch };
          if (!same) blip([n.pitch]);
        }}
        onMove={(n, to) => {
          const next = { ...n.note, start: Math.round(to.start) * TICKS_PER_STEP, length: Math.round(to.length) * TICKS_PER_STEP, pitch: to.pitch };
          app.noteLen = Math.max(1, Math.round(to.length));
          void act({ type: "move_note", ...where(n.note), note: next }).then(() => (app.pick = { start: next.start, pitch: next.pitch }));
        }}
        onVelocity={(n, velocity) => void act({ type: "move_note", ...where(n.note), note: { ...n.note, velocity: Math.max(0.05, velocity) } })}
        onRemove={(n) => void act({ type: "remove_note", ...where(n.note) })}
      />
    </div>
  );
}
