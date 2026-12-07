/**
 * The plot's behaviour: several points on one surface, each the UI SDK's
 * 2-D slider (`createArea`) for its pointer, keys and ARIA. A press on the
 * surface takes the nearest point there and follows the pointer; the arrows
 * move the focused point (shift: ten times), Page Up and Page Down its gain
 * by a tenth of the range, Home and End to the ruler's ends. What this adds
 * to the area: which point a press is for, and its focus.
 *
 * Values are a point's place across (0..1 of the ruler) and its height in
 * the app's units (dB), read from the app (`get`) and asked for (`set`), so
 * the points stay controlled.
 */
import { createArea, type Area, type AreaReason, type AreaValue } from "@ui-sdk/core";

export type PlotPointsOptions = {
  /** How many points, and where each is now. */
  count: () => number;
  get: (index: number) => AreaValue;
  /** Ask for a point's new place; whether it went through. */
  set: (index: number, value: AreaValue, reason: AreaReason, event?: Event) => boolean;
  /** A press or a drag ended, or a key moved a point. */
  commit: (index: number, value: AreaValue, reason: AreaReason, event?: Event) => void;
  /** The height's range, ± (dB), and the steps of a key. */
  range: () => number;
  step?: () => { x: number; y: number };
  /** What a screen reader hears for a point. */
  valueText?: (index: number, value: AreaValue) => string;
  disabled?: () => boolean;
};

export type PlotPoints = {
  /** A press on the surface: the nearest point (to `nearest`, in px) is taken there. Returns the point's index. */
  pointerdown: (event: PointerEvent, surface: HTMLElement, nearest: (x: number, y: number) => number) => number | null;
  /** A key on point `index`'s thumb; whether it was used. */
  keydown: (index: number, event: KeyboardEvent) => boolean;
  /** The thumb's role, value and place, for point `index`. */
  thumbAttrs: (index: number) => ReturnType<Area["thumbAttrs"]>;
  /** Ends every drag (the part is going away). */
  destroy: () => void;
};

export function createPlotPoints(options: PlotPointsOptions): PlotPoints {
  const cleanups: (() => void)[] = [];
  // the area reads its point from a store; the point is the app's, so the store is only a door
  const store = { get: () => ({}), subscribe: () => () => {} } as never;
  const areas: Area[] = [];
  const area = (i: number) => {
    while (areas.length <= i) {
      const index = areas.length;
      areas.push(
        createArea({ store, onDestroy: (f: () => void) => cleanups.push(f) } as never, {
          value: () => options.get(index),
          set: (v, d) => options.set(index, v, d.reason, d.event),
          onCommit: (v, d) => options.commit(index, v, d.reason, d.event),
          x: () => ({ min: 0, max: 1, step: options.step?.().x ?? 0.005, label: "frequency" }),
          y: () => ({ min: -options.range(), max: options.range(), step: options.step?.().y ?? 0.1, label: "gain" }),
          valueText: options.valueText ? (v) => options.valueText!(index, v) : undefined,
          disabled: options.disabled,
        })
      );
    }
    return areas[i];
  };

  return {
    pointerdown(event, surface, nearest) {
      if (options.disabled?.() || !options.count()) return null;
      const r = surface.getBoundingClientRect();
      const i = nearest(event.clientX - r.left, event.clientY - r.top);
      if (i < 0 || i >= options.count()) return null;
      area(i).pointerdown(event, surface);
      // the area focuses the first thumb it finds; the point taken is this one
      surface.querySelector<HTMLElement>(`[data-area-thumb][data-index="${i}"]`)?.focus({ preventScroll: true });
      return i;
    },
    keydown: (i, event) => area(i).keydown(event),
    thumbAttrs: (i) => area(i).thumbAttrs({}),
    destroy() {
      cleanups.splice(0).forEach((f) => f());
    },
  };
}
