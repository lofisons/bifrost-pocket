// Controllers learned by hand: a knob, a pad or a key of any MIDI device bound
// to a part of the screen. Bindings are kept per controller, by the name the
// system gives it. What is not bound goes to the engine as raw MIDI, where the
// default layout plays it (keys play the track in hand, channel 10 the pads,
// CC 64 sustains, a small controller's factory knobs move the track's knobs):
// so a keyboard with nothing learned behaves as before.
//
// Pure: no DOM, no storage. `controllers/index.ts` wires it to both.

/** What a controller sends that can be bound. Channels count from 0. */
export type Source = { kind: "cc" | "note" | "program"; ch: number; num: number };

/** A part of the screen, by its `data-mjolnir` name and, where there are several, its place. */
export type Target = { part: string; index?: number };

export type Binding = { from: Source; to: Target };

export type Layout = { controller: string; bindings: Binding[]; ready?: boolean };

/** A message, read: what it is and its value (0..1; a note's velocity, 0 for its release). */
export type Heard = { from: Source; value: number } | null;

export function read(bytes: ArrayLike<number>): Heard {
  if (bytes.length < 2) return null;
  const status = bytes[0] & 0xf0;
  const ch = bytes[0] & 0x0f;
  const d1 = bytes[1] & 0x7f;
  const d2 = bytes.length > 2 ? bytes[2] & 0x7f : 0;
  if (status === 0xb0) return { from: { kind: "cc", ch, num: d1 }, value: d2 / 127 };
  if (status === 0x90) return { from: { kind: "note", ch, num: d1 }, value: d2 / 127 };
  if (status === 0x80) return { from: { kind: "note", ch, num: d1 }, value: 0 };
  if (status === 0xc0) return { from: { kind: "program", ch, num: d1 }, value: 1 };
  return null;
}

export const same = (a: Source, b: Source) => a.kind === b.kind && a.ch === b.ch && a.num === b.num;
export const sameTarget = (a: Target, b: Target) => a.part === b.part && (a.index ?? 0) === (b.index ?? 0);

/** Bind a source to a target: one source moves one thing, and one thing listens to one source. */
export function bind(layout: Layout, from: Source, to: Target): Layout {
  const bindings = layout.bindings.filter((b) => !same(b.from, from) && !sameTarget(b.to, to));
  return { ...layout, bindings: [...bindings, { from, to }] };
}

export function forget(layout: Layout, to: Target): Layout {
  return { ...layout, bindings: layout.bindings.filter((b) => !sameTarget(b.to, to)) };
}

export const boundTo = (layout: Layout | undefined, from: Source) => layout?.bindings.find((b) => same(b.from, from))?.to ?? null;

/**
 * Taking over without a jump: a knob on the hardware moves what it is bound to
 * only once it has passed the value on screen, or is close to it. Once caught,
 * it follows, until something else moves the value away.
 */
export type Pickup = { caught: boolean; last: number | null; set: number | null };

export function pickup(state: Pickup, hardware: number, onScreen: number): { state: Pickup; move: boolean } {
  const NEAR = 0.02;
  // something else moved it since we last set it: catch it again
  const caught = state.caught && state.set !== null && Math.abs(state.set - onScreen) < NEAR;
  if (caught) return { state: { caught: true, last: hardware, set: hardware }, move: true };
  const crossed = state.last !== null && (state.last - onScreen) * (hardware - onScreen) <= 0;
  if (crossed || Math.abs(hardware - onScreen) < NEAR) return { state: { caught: true, last: hardware, set: hardware }, move: true };
  return { state: { caught: false, last: hardware, set: state.set }, move: false };
}

/** A layout as the small file people pass around. */
export const exportLayout = (layout: Layout) => JSON.stringify({ mjolnir: "controller", ...layout }, null, 1);

/** A layout from such a file, checked; throws a sentence when it is not one. */
export function importLayout(text: string): Layout {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    throw new Error("that file is not a controller layout");
  }
  const o = v as Partial<Layout> & { mjolnir?: string };
  if (!o || o.mjolnir !== "controller" || typeof o.controller !== "string" || !Array.isArray(o.bindings)) throw new Error("that file is not a controller layout");
  const ok = (b: Binding) =>
    b && b.from && ["cc", "note", "program"].includes(b.from.kind) && Number.isInteger(b.from.ch) && Number.isInteger(b.from.num) && b.to && typeof b.to.part === "string";
  return { controller: o.controller, bindings: o.bindings.filter(ok), ready: o.ready };
}
