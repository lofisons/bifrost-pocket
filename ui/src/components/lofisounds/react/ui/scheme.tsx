// The interface's colour scheme, as a user picks it in an app's settings
// (2.0.5): the lights as keys of one choice (the system's, light, dark,
// amoled), then, under the light chosen, every scheme printed in it as a card painted in its
// own paper, ink, register and bands, lofisons first, the picture's and your
// own last (2.0.6: they paint the interface too). The cards are the scheme's
// colours, not the interface's: the one place they are raw. Your colours and
// the picture are the app's to ask for (a colour field, a file): the picker
// shows them and picks them, and `onPickPicture` is called from the picture's
// card while there is no picture yet.
// Keep and paint with core/schemes.ts (followScheme, or saveChoice and paint).
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { CUSTOM, PICKER_MODES, SCHEMES, SCHEME_ORDER, readChoice, resolveScheme, schemesIn, withMode, type ChoiceMode, type SchemeChoice } from "../../core/schemes";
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
  /** The schemes offered, lofisons first (by default every one, the picture's and your own last). */
  schemes?: string[];
  /** A scheme's name in the app's language (by default its own label; "picture" and "custom" need words). */
  nameLabel?: (name: string) => ReactNode;
  /** Called from the picture's card while the choice holds no picture: the app asks for one. Without it, that card is left out until there is one. */
  onPickPicture?: () => void;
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

const NAMES: Record<string, string> = { picture: "from a picture", custom: "your own" };

export function SchemePicker({
  value, onValueChange, modeLabel = (m) => m, modesLabel = "light", schemesLabel = "colour scheme",
  schemes = SCHEME_ORDER, nameLabel = (n) => SCHEMES[n]?.label ?? NAMES[n] ?? n, onPickPicture,
}: SchemePickerProps) {
  const choice = readChoice(value);
  const dark = useSystemDark();
  const custom = choice.custom ?? CUSTOM;
  // the lights are always the same keys; under each, only the schemes printed in it (2.0.7: soft paper
  // never under the dark, soft carbon never under the light, neither under the system's)
  const modes = PICKER_MODES;
  // a card is shown in the light the choice paints in
  const shown = choice.mode === "system" ? (dark ? "dark" : "light") : choice.mode;
  const pick = (scheme: string) => {
    if (scheme === "picture" && !choice.picture) return onPickPicture?.();
    onValueChange(readChoice({ ...choice, scheme, custom }));
  };
  const listed = schemesIn(choice.mode, { custom, picture: choice.picture });
  // the picture's card waits for a picture under the lights a picture has, when the app can ask for one
  const waiting = !choice.picture && onPickPicture && choice.mode !== "amoled";
  const offered = schemes.filter((n) => listed.includes(n) || (n === "picture" && waiting));
  return (
    <div data-slot="scheme-picker">
      <ToggleGroup aria-label={modesLabel} value={[choice.mode]} onValueChange={(v: string[]) => v[0] && onValueChange(withMode({ ...choice, custom }, v[0] as ChoiceMode))}>
        {modes.map((m) => (
          <Toggle key={m} value={m} size="sm">
            {modeLabel(m)}
          </Toggle>
        ))}
      </ToggleGroup>
      <div role="radiogroup" aria-label={schemesLabel} data-slot="scheme-cards">
        {offered.map((name) => {
          const blank = name === "picture" && !choice.picture;
          const r = resolveScheme(name, shown, { custom, picture: choice.picture });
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
              data-blank={blank ? "" : undefined}
              onClick={() => pick(name)}
              onKeyDown={(e) => {
                const list = offered.filter((n) => n !== "picture" || choice.picture);
                const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
                if (!step) return;
                e.preventDefault();
                const next = list[(list.indexOf(name) + step + list.length) % list.length];
                pick(next);
                (e.currentTarget.parentElement?.querySelector(`[data-scheme="${next}"]`) as HTMLElement | null)?.focus();
              }}
              style={blank ? undefined : ({ "--p": r.paper, "--k": r.ink, "--r": r.reg, "--g": r.grain ?? "none" } as CSSProperties)}
            >
              <b>{nameLabel(name)}</b>
              <span data-slot="scheme-bands" aria-hidden="true">
                {!blank && r.bands.map((c, i) => (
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
