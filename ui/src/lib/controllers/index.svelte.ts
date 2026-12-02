// The controllers: which are connected, what is learned on each, and what a
// message does. A message bound to a part moves that part (a knob or a fader
// through its own input, so it is the same change as a hand's; a pad, a key
// or a transport key by pressing it); anything else goes on to the engine.

import { mount, unmount } from "svelte";
import Menu from "../../components/kit/Menu.svelte";
import { bind, boundTo, exportLayout, forget, importLayout, pickup, read, type Layout, type Pickup, type Target } from "./learn";
import { READY } from "./ready";

const KEY = "mjolnir.controllers";

export const controllers = $state({
  /** The controllers connected now, by name. */
  connected: [] as string[],
  /** What is learned on each controller, by name. */
  layouts: {} as Record<string, Layout>,
  /** Waiting for the next message to bind to this part. */
  learning: null as Target | null,
  /** Said once a binding is made or refused. */
  said: "",
});

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(controllers.layouts));
  } catch {
    /* private window: it lasts for this visit */
  }
}

export function loadLayouts(): void {
  try {
    controllers.layouts = JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    controllers.layouts = {};
  }
}

/** A controller connected: a device whose layout ships with the app gets it the first time. */
export function connected(names: string[]): void {
  controllers.connected = names;
  for (const name of names) {
    if (controllers.layouts[name]) continue;
    const ready = READY.find((r) => r.match.test(name));
    if (ready) {
      controllers.layouts[name] = { controller: name, bindings: ready.bindings.map((b) => ({ ...b })), ready: true };
      save();
    }
  }
}

const layoutOf = (name: string): Layout => controllers.layouts[name] ?? { controller: name, bindings: [] };

/** The element a target names, and where it is among the parts of its name. */
export function elementOf(t: Target): HTMLElement | null {
  return (document.querySelectorAll<HTMLElement>(`[data-mjolnir="${t.part}"]`)[t.index ?? 0] as HTMLElement | undefined) ?? null;
}
export function targetOf(el: HTMLElement): Target | null {
  const part = el.dataset.mjolnir;
  if (!part) return null;
  const index = [...document.querySelectorAll(`[data-mjolnir="${part}"]`)].indexOf(el);
  return { part, index: Math.max(0, index) };
}

const pickups = new Map<string, Pickup>();

/** Move a part as a hand would. */
function apply(to: Target, value: number, kind: string, key: string): void {
  const el = elementOf(to);
  if (!el) return;
  const range = el.querySelector<HTMLInputElement>('input[type="range"]');
  if (range && kind === "cc") {
    const min = Number(range.min || 0);
    const max = Number(range.max || 1);
    const onScreen = (Number(range.value) - min) / (max - min || 1);
    const r = pickup(pickups.get(key) ?? { caught: false, last: null, set: null }, value, onScreen);
    pickups.set(key, r.state);
    if (!r.move) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(range, String(min + value * (max - min)));
    range.dispatchEvent(new Event("input", { bubbles: true }));
    clearTimeout((range as unknown as { _settle?: number })._settle);
    (range as unknown as { _settle?: number })._settle = window.setTimeout(() => range.dispatchEvent(new Event("change", { bubbles: true })), 250);
    return;
  }
  // a pad sounds while held; anything else is pressed once
  const pad = el.dataset.mjolnir === "pad" || el.dataset.mjolnir === "punch-key";
  if (pad) {
    el.dispatchEvent(new PointerEvent(value > 0 ? "pointerdown" : "pointerup", { bubbles: true, pointerId: 90 }));
  } else if (value > 0 || kind === "cc") {
    el.click();
  }
}

/**
 * One message from a controller. Returns true when it was taken here (it
 * learned a binding, or moved a bound part), false when the engine should
 * have it.
 */
export function heard(name: string, bytes: ArrayLike<number>): boolean {
  const h = read(bytes);
  if (!h) return false;
  if (controllers.learning) {
    // a key's release, or a knob's tiny drift, is not the gesture that teaches
    if (h.from.kind === "note" && h.value === 0) return true;
    const to = controllers.learning;
    controllers.layouts[name] = bind(layoutOf(name), h.from, to);
    controllers.learning = null;
    controllers.said = `${to.part} ← ${name} ${h.from.kind} ${h.from.num}`;
    save();
    return true;
  }
  const to = boundTo(controllers.layouts[name], h.from);
  if (!to) return false;
  apply(to, h.value, h.from.kind, `${name}|${to.part}|${to.index ?? 0}`);
  return true;
}

export function learn(to: Target): void {
  controllers.learning = to;
  controllers.said = "";
}

export function forgetPart(to: Target): void {
  for (const name of Object.keys(controllers.layouts)) controllers.layouts[name] = forget(controllers.layouts[name], to);
  save();
}

export function clearLayout(name: string): void {
  delete controllers.layouts[name];
  save();
}

export const layoutFile = (name: string) => exportLayout(layoutOf(name));

export function takeLayout(text: string, name?: string): void {
  const l = importLayout(text);
  const as = name ?? l.controller;
  controllers.layouts[as] = { ...l, controller: as };
  save();
}

export const isBound = (to: Target) => Object.values(controllers.layouts).some((l) => l.bindings.some((b) => b.to.part === to.part && (b.to.index ?? 0) === (to.index ?? 0)));

/**
 * A part that can be learned: the right button (or a long press, which a
 * phone reports as the same) offers *learn* and *forget*. Pads keep their
 * own hold; on them the menu comes from the right button.
 */
export function learnable(node: HTMLElement) {
  const open = (e: MouseEvent) => {
    const to = targetOf(node);
    if (!to) return;
    e.preventDefault();
    e.stopPropagation();
    let menu: ReturnType<typeof mount> | null = null;
    const close = () => {
      if (menu) void unmount(menu);
      menu = null;
    };
    menu = mount(Menu, {
      target: document.body,
      props: {
        x: e.clientX,
        y: e.clientY,
        title: node.dataset.label ?? node.getAttribute("aria-label") ?? to.part,
        name: "learn-menu",
        items: [
          { label: "learn", note: "move a knob or press a key", pick: () => learn(to) },
          { label: "forget", disabled: !isBound(to), pick: () => forgetPart(to) },
        ],
        onclose: close,
      },
    });
  };
  node.addEventListener("contextmenu", open);
  return { destroy: () => node.removeEventListener("contextmenu", open) };
}
