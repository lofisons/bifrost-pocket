// The state the interface draws, as plain objects that can be changed in
// place (`app.track = 2`, `t.macros[i] = v`, `list.push(x)`), as they were
// under Svelte's runes. Every change, however deep, marks the store changed;
// React draws again once a frame at most (`useStore`). Reading never
// subscribes: a component that reads the store is drawn when its parent is,
// and the app's root subscribes.
import { useSyncExternalStore } from "react";

const proxies = new WeakMap<object, object>();
const raws = new WeakMap<object, object>();
const listeners = new Set<() => void>();
let version = 0;
let queued = false;

function changed() {
  version++;
  if (queued) return;
  queued = true;
  const flush = () => {
    queued = false;
    for (const l of [...listeners]) l();
  };
  // once a frame where there are frames; at once where there are none (a test, a worker)
  if (typeof requestAnimationFrame === "function" && typeof document !== "undefined" && document.visibilityState !== "hidden") requestAnimationFrame(flush);
  else queueMicrotask(flush);
}

const wrappable = (v: unknown): v is object =>
  typeof v === "object" && v !== null && (Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype);

/** The plain object under a reactive one (for structuredClone, JSON, the engine). */
export const raw = <T>(v: T): T => (v && typeof v === "object" ? ((raws.get(v as object) as T) ?? v) : v);

/** An object whose changes, at any depth, redraw the interface. */
export function reactive<T extends object>(target: T): T {
  if (raws.has(target)) return target;
  const known = proxies.get(target);
  if (known) return known as T;
  const p = new Proxy(target, {
    get(t, k, r) {
      const v = Reflect.get(t, k, r);
      return wrappable(v) ? reactive(v) : v;
    },
    set(t, k, v, r) {
      const before = Reflect.get(t, k, r);
      const ok = Reflect.set(t, k, raw(v), r);
      if (before !== raw(v) || (Array.isArray(t) && k === "length")) changed();
      return ok;
    },
    deleteProperty(t, k) {
      const ok = Reflect.deleteProperty(t, k);
      changed();
      return ok;
    },
  });
  proxies.set(target, p);
  raws.set(p, target);
  return p;
}

/** Mark the store changed by hand: for state that lives outside it (a Map, a typed array). */
export const touch = changed;

export function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Draw again when the store changes (the app's root calls it; so may a part drawn outside it). */
export function useStore(): number {
  return useSyncExternalStore(subscribe, () => version, () => version);
}
