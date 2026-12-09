// Bifrost Pocket's piano roll: lofisounds' roll over the loop in hand. Rows are the
// key's own notes around the track's octave, with any note written outside
// them shaded; the other melodic tracks' notes of the section are ghosts.
// Touch empty space to write a note (a chord, when chords are on); drag a
// note to move it, its right edge to stretch it; touch it to pick it; double
// click to remove it; the lane under the notes sets their strength. The roll
// says what changed as the notes after a gesture; this says it to the engine
// as the app's actions, one note at a time.
import { app, act, live, pattern, track, writeNote, trackStyle } from "../../lib/app";
import { TICKS_PER_STEP, scalePitches, chordOn, type Note } from "../../lib/api";
import { css } from "../../lib/dom";
import { PianoRoll } from "../lofisounds/react/PianoRoll";
import type { RollNote } from "../lofisounds/core/grid";

// a note is known by where it starts and its pitch; the roll counts in beats, the engine in ticks
const STEPS_PER_BEAT = 4;
const idOf = (n: { start: number; pitch: number }) => `${n.start}:${n.pitch}`;
const beats = (ticks: number) => ticks / TICKS_PER_STEP / STEPS_PER_BEAT;
const ticks = (b: number) => Math.round(b * STEPS_PER_BEAT) * TICKS_PER_STEP;
const drawn = (n: Note): RollNote => ({ id: idOf(n), pitch: n.pitch, start: beats(n.start), length: beats(n.length), velocity: n.velocity });

// the root a written note sounds, held back a moment: a chord written sounds whole instead
let heard: ReturnType<typeof setTimeout> | undefined;

export default function Roll() {
  const pat = pattern();
  const bars = pat?.bars ?? 1;
  const total = bars * 16;
  const t = track();
  const scale = t?.scale ?? app.project?.scale ?? { root: 0, kind: "minor" };
  const base = ((t?.octave ?? 4) + 1) * 12;
  // the key's notes as steps above its root
  const intervals = [...new Set(scalePitches(scale, 0, 127).map((p) => (((p - scale.root) % 12) + 12) % 12))].sort((a, b) => a - b);

  const written = pat?.notes ?? [];
  const byId = new Map(written.map((n) => [idOf(n), n]));
  const notes = written.map(drawn);
  // rows from an octave under the track's to the notes above it, and any note written outside them
  const pitches = written.map((n) => n.pitch);
  const low = Math.max(0, Math.min(base - 12, ...pitches));
  const high = Math.min(127, Math.max(base + 31, ...pitches));
  // the other melodic tracks' notes of the section, as ghosts
  const ghosts = (app.project?.tracks ?? [])
    .filter((o, i) => i !== app.track && o.kind !== "drums")
    .flatMap((o) => (o.slots[app.section]?.notes ?? []).filter((n) => n.start < total * TICKS_PER_STEP).map(drawn));

  const head = (() => {
    const st = app.status?.tracks[app.track];
    if (!st || !pat || !app.status?.playing || app.status.song_mode || st.active !== app.section) return null;
    return (st.progress * total) / STEPS_PER_BEAT;
  })();

  const spell = (pitch: number): number[] => (t?.chord_mode ? chordOn(scale, pitch, t.chord_mode) : [pitch]);
  function blip(pitches: number[]) {
    for (const p of pitches) live({ type: "note_on", track: app.track, pitch: p, velocity: 0.7 });
    setTimeout(() => {
      for (const p of pitches) live({ type: "note_off", track: app.track, pitch: p });
    }, 220);
  }
  const where = (n: Note) => ({ track: app.track, slot: app.section, start: n.start, pitch: n.pitch });
  const picked = app.pick && byId.has(idOf(app.pick)) ? idOf(app.pick) : null;

  function commit(next: RollNote[]) {
    const now = new Map(next.map((n) => [n.id, n]));
    // a note gone: removed
    for (const [id, n] of byId) if (!now.has(id)) void act({ type: "remove_note", ...where(n) });
    for (const n of next) {
      const was = byId.get(n.id);
      if (!was) {
        // a note written: the chord it stands for, as long as the notes are written now
        clearTimeout(heard);
        const step = Math.round(n.start * STEPS_PER_BEAT);
        const pitches = spell(n.pitch);
        blip(pitches);
        void writeNote(pitches, step, Math.min(app.noteLen, total - step));
        continue;
      }
      const to = { ...was, start: ticks(n.start), length: Math.max(TICKS_PER_STEP, ticks(n.length)), pitch: n.pitch, velocity: Math.max(0.05, n.velocity) };
      if (to.start === was.start && to.length === was.length && to.pitch === was.pitch && Math.abs(to.velocity - was.velocity) < 0.005) continue;
      if (to.length !== was.length || to.start !== was.start || to.pitch !== was.pitch) app.noteLen = Math.max(1, Math.round(to.length / TICKS_PER_STEP));
      void act({ type: "move_note", ...where(was), note: to }).then(() => (app.pick = { start: to.start, pitch: to.pitch }));
    }
  }

  return (
    <div className="roll" data-pocket="roll" style={{ ...css(trackStyle(t)), height: "100%" }}>
      <PianoRoll
        notes={notes}
        low={low}
        high={high}
        bars={bars}
        beatsPerBar={4}
        grid={1 / STEPS_PER_BEAT}
        scale={{ root: scale.root, intervals }}
        ghosts={ghosts}
        playhead={head}
        selected={picked}
        noteLength={app.noteLen / STEPS_PER_BEAT}
        velocities
        ruler
        label="notes of the loop"
        onSelect={(id) => {
          // a touch picks the note (its detail shows below); a second touch lets it go
          if (id === null) app.pick = null;
          else {
            const n = byId.get(id);
            if (n) app.pick = { start: n.start, pitch: n.pitch };
          }
        }}
        onAudition={(p) => {
          clearTimeout(heard);
          heard = setTimeout(() => blip([p]), 0);
        }}
        onNotesCommit={commit}
      />
    </div>
  );
}
