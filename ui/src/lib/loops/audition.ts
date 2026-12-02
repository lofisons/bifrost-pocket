// Hearing a loop before keeping it: its notes played live on the track, with
// the track's own sound, at the song's tempo, round and round, without
// writing anything into the project. The song plays on under it.

import type { Note } from "../api.ts";

type Play = (on: boolean, pitch: number, velocity: number) => void;

let timers: number[] = [];
let held: { pitch: number; play: Play }[] = [];
let round = 0;

export function stopAudition(): void {
  for (const t of timers) clearTimeout(t);
  timers = [];
  for (const h of held) h.play(false, h.pitch, 0);
  held = [];
  round++;
}

/** Play `notes` (Mjolnir's ticks, 96 to a quarter) over `bars` of `barTicks` at `bpm`, looping. */
export function audition(notes: Note[], bars: number, barTicks: number, bpm: number, play: Play): void {
  stopAudition();
  const mine = round;
  const msPerTick = 60000 / bpm / 96;
  const length = bars * barTicks * msPerTick;
  const pass = () => {
    if (mine !== round) return;
    for (const n of notes) {
      timers.push(
        window.setTimeout(() => {
          play(true, n.pitch, n.velocity);
          held.push({ pitch: n.pitch, play });
        }, n.start * msPerTick),
        window.setTimeout(() => {
          play(false, n.pitch, 0);
          held = held.filter((h) => h.pitch !== n.pitch);
        }, (n.start + n.length) * msPerTick - 5),
      );
    }
    timers.push(window.setTimeout(pass, length));
  };
  pass();
}
