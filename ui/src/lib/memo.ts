// A part drawn again only when what it shows changes. The whole tree is drawn
// again on every change of the store (lib/store.ts); a knob or a fader whose
// value did not move need not be. Its props are compared one by one; its
// functions are not, but they are never stale: the part is handed stand-ins
// that always call the latest ones (a handler written inline is new on every
// draw, and may point at another track after the list changed).
import { createElement, memo, useRef, type ComponentType } from "react";

function sameShown(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    const x = a[k];
    const y = b[k];
    if (typeof x === "function" && typeof y === "function") continue;
    if (Array.isArray(x) && Array.isArray(y) && x.length === y.length && x.every((v, i) => v === y[i])) continue;
    if (!Object.is(x, y)) return false;
  }
  return true;
}

export function drawnWhenShownChanges<P extends object>(c: ComponentType<P>): ComponentType<P> {
  const Inner = memo(c, sameShown as (a: P, b: P) => boolean);
  function Outer(props: P) {
    const latest = useRef(props);
    latest.current = props;
    const standIns = useRef(new Map<string, (...a: unknown[]) => unknown>());
    const handed: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(props)) {
      if (typeof v !== "function") {
        handed[k] = v;
        continue;
      }
      let f = standIns.current.get(k);
      if (!f) {
        f = (...a: unknown[]) => ((latest.current as Record<string, (...x: unknown[]) => unknown>)[k])(...a);
        standIns.current.set(k, f);
      }
      handed[k] = f;
    }
    return createElement(Inner as ComponentType<Record<string, unknown>>, handed);
  }
  Outer.displayName = `Shown(${c.displayName ?? c.name})`;
  return Outer;
}
