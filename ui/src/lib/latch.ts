// How a held key (compare) answers a press: on while held; under a finger a
// long press latches it on, and the next touch lets it go. Pure: the key in
// `kit/Hold` feeds it the pointer's downs and ups.

/** How long a finger stays down before the key stays on by itself (ms). */
export const LATCH_MS = 450;

export interface Press {
  /** What the key is while the press lasts. */
  on: boolean;
  /** When the press began, and with what. */
  at: number;
  by: "mouse" | "touch";
  /** The press let a latched key go: its end changes nothing. */
  release: boolean;
}

export const latch = {
  /** A press begins on a key that is `on` (latched) or off. */
  down(on: boolean, by: "mouse" | "touch", at: number): Press {
    if (on) return { on: false, at, by, release: true };
    return { on: true, at, by, release: false };
  },
  /** The press ends: is the key on after it? */
  up(p: Press, at: number): boolean {
    if (p.release) return false;
    return p.by === "touch" && at - p.at >= LATCH_MS;
  },
};
