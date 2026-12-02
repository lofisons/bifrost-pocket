// Small things Svelte's markup said for free, for React.
import type { CSSProperties } from "react";

/** A style written as CSS text ("--hue: 260; width: 3px") as React's object. */
export function css(text: string | null | undefined): CSSProperties | undefined {
  if (!text) return undefined;
  const out: Record<string, string> = {};
  for (const decl of text.split(";")) {
    const i = decl.indexOf(":");
    if (i < 0) continue;
    const name = decl.slice(0, i).trim();
    if (!name) continue;
    out[name.startsWith("--") ? name : name.replace(/-(\w)/g, (_, c: string) => c.toUpperCase())] = decl.slice(i + 1).trim();
  }
  return out as CSSProperties;
}

/** Class names, the ones whose condition holds: cx("tab", { on: active }). */
export function cx(...parts: (string | false | null | undefined | Record<string, unknown>)[]): string {
  const out: string[] = [];
  for (const p of parts) {
    if (!p) continue;
    if (typeof p === "string") out.push(p);
    else for (const [k, v] of Object.entries(p)) if (v) out.push(k);
  }
  return out.join(" ");
}
