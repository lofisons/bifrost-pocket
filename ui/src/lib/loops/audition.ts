// Hearing a loop before keeping it: its notes played live on the track, with
// the track's own sound, at the song's tempo, round and round, without
// writing anything into the project. The song plays on under it, and the
// loop comes in on its next bar (at once when the song is stopped).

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

/**
 * Milliseconds from now to the start of the song's next bar, the song at
 * `tick` (Bifrost Pocket's ticks, 96 to a quarter) `since` milliseconds ago: 0 on a
 * bar line, and a bar later when the next one has already gone by.
 */
export function untilBar(tick: number, barTicks: number, bpm: number, since = 0): number {
  const msPerTick = 60000 / bpm / 96;
  const bar = barTicks * msPerTick;
  const into = ((tick % barTicks) + barTicks) % barTicks;
  const left = (into === 0 ? 0 : barTicks - into) * msPerTick - since;
  return ((left % bar) + bar) % bar;
}

/** Play `notes` (Bifrost Pocket's ticks, 96 to a quarter) over `bars` of `barTicks` at `bpm`, looping, from `after` milliseconds (the song's next bar). */
export function audition(notes: Note[], bars: number, barTicks: number, bpm: number, play: Play, after = 0): void {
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
  if (after > 0) timers.push(window.setTimeout(pass, after));
  else pass();
}
