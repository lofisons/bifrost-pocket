// The interface's colour scheme, as a user picks it in an app's settings
// (2.0.5): the mode as keys of one choice (the system's, light, dark,
// amoled where a scheme has one), then every scheme as a card painted in its
// own paper, ink, register and bands, lofisons first. The cards are the
// scheme's colours, not the interface's: the one place they are raw.
// Keep and paint with core/schemes.ts (followScheme, or saveChoice and paint).
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { SCHEMES, choiceModes, readChoice, resolveScheme, type ChoiceMode, type SchemeChoice } from "../../core/schemes";
import { Toggle, ToggleGroup } from "./keys";

export type SchemePickerProps = {
  value: SchemeChoice;
  /** A scheme or a mode picked: the whole choice, made sound (a scheme of one light alone takes it). */
  onValueChange: (choice: SchemeChoice) => void;
  /** The words of the modes, in the app's language (system, light, dark, amoled by default). */
  modeLabel?: (mode: ChoiceMode) => ReactNode;
  /** Said to a screen reader for the modes and for the schemes. */
  modesLabel?: string;
  schemesLabel?: string;
  /** The schemes offered, lofisons first (by default every one). */
  schemes?: string[];
};

const systemDark = () => typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;

/** Whether the system is dark now, followed while the picker is shown (for the cards under "system"). */
function useSystemDark() {
  const [dark, setDark] = useState(systemDark);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const m = matchMedia("(prefers-color-scheme: dark)");
    const on = () => setDark(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return dark;
}

export function SchemePicker({ value, onValueChange, modeLabel = (m) => m, modesLabel = "light", schemesLabel = "colour scheme", schemes = Object.keys(SCHEMES) }: SchemePickerProps) {
  const choice = readChoice(value);
  const dark = useSystemDark();
  const modes = choiceModes(choice.scheme);
  // a card is shown in the light the choice paints in, or the nearest its scheme has
  const shown = choice.mode === "system" ? (dark ? "dark" : "light") : choice.mode;
  const pick = (scheme: string) => {
    const has = choiceModes(scheme);
    // keep the mode where the new scheme has it; "amoled" falls back to the dark
    const mode = has.includes(choice.mode) ? choice.mode : choice.mode === "amoled" && has.includes("dark") ? "dark" : has[0];
    onValueChange(readChoice({ scheme, mode }));
  };
  return (
    <div data-slot="scheme-picker">
      <ToggleGroup aria-label={modesLabel} value={[choice.mode]} onValueChange={(v: string[]) => v[0] && onValueChange(readChoice({ scheme: choice.scheme, mode: v[0] as ChoiceMode }))}>
        {modes.map((m) => (
          <Toggle key={m} value={m} size="sm">
            {modeLabel(m)}
          </Toggle>
        ))}
      </ToggleGroup>
      <div role="radiogroup" aria-label={schemesLabel} data-slot="scheme-cards">
        {schemes.filter((n) => SCHEMES[n]).map((name) => {
          const r = resolveScheme(name, shown);
          const on = name === choice.scheme;
          return (
            <button
              key={name}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              data-slot="scheme"
              data-scheme={name}
              onClick={() => pick(name)}
              onKeyDown={(e) => {
                const list = schemes.filter((n) => SCHEMES[n]);
                const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
                if (!step) return;
                e.preventDefault();
                const next = list[(list.indexOf(name) + step + list.length) % list.length];
                pick(next);
                (e.currentTarget.parentElement?.querySelector(`[data-scheme="${next}"]`) as HTMLElement | null)?.focus();
              }}
              style={{ "--p": r.paper, "--k": r.ink, "--r": r.reg, "--g": r.grain ?? "none" } as CSSProperties}
            >
              <b>{SCHEMES[name].label}</b>
              <span data-slot="scheme-bands" aria-hidden="true">
                {r.bands.map((c, i) => (
                  <i key={i} style={{ "--c": c } as CSSProperties} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
