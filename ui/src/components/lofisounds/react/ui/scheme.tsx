// The interface's colour scheme (2.0.5, laid out in 2.0.8). Three parts, the
// same in every app and never translated (a scheme's name is a name):
//
// - SchemeSummary: the one line an app's settings show, the scheme chosen
//   as a small card with its name; pressing it opens the app's sub-menu.
// - SchemePicker: what that sub-menu holds. The lights as keys of one
//   choice (system, light, dark), then under the light chosen every scheme
//   printed in it, a card in its own paper, ink, register and bands;
//   AMOLED is a dark, a card after Monochrome. Your own is a card once made,
//   and "make your own" opens its own sub-menu (onEditCustom). The
//   picture's card is only in an app that offers pictures (onPickPicture).
// - CustomSchemeEditor: that sub-menu: three colours, what each one is, and
//   whether the ink reads on the paper.
//
// The cards are the schemes' colours, not the interface's: the one place
// they are raw. Keep and paint with core/schemes.ts (followScheme, or
// saveChoice and paint).
import { useEffect, useState, type CSSProperties } from "react";
import {
  CUSTOM, PICKER_MODES, cardOn, choiceLabel, customReads, pickerCards, pickerMode, readChoice, resolveScheme, withCustom, withMode,
  type ChoiceMode, type CustomScheme, type SchemeChoice, type SchemeMode,
} from "../../core/schemes";
import { Button, Toggle, ToggleGroup } from "./keys";
import { Swatch } from "./swatch";

const systemDark = () => typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;

/** Whether the system is dark now, followed while a part is shown (for a card under "system"). */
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

/** The light a choice paints in now. */
const lightOf = (c: SchemeChoice, dark: boolean): SchemeMode => (c.mode === "system" ? (dark ? "dark" : "light") : c.mode);

/** A card's own colours, as custom properties (the grain set apart: it holds quotes of its own). */
function cardStyle(c: SchemeChoice, dark: boolean): CSSProperties {
  const r = resolveScheme(c.scheme, lightOf(c, dark), { custom: c.custom, picture: c.picture });
  return { "--p": r.paper, "--k": r.ink, "--r": r.reg, "--g": r.grain ?? "none" } as CSSProperties;
}

function Bands({ choice, dark }: { choice: SchemeChoice; dark: boolean }) {
  const r = resolveScheme(choice.scheme, lightOf(choice, dark), { custom: choice.custom, picture: choice.picture });
  return (
    <span data-slot="scheme-bands" aria-hidden="true">
      {r.bands.map((c, i) => (
        <i key={i} style={{ "--c": c } as CSSProperties} />
      ))}
    </span>
  );
}

export type SchemeSummaryProps = {
  value: SchemeChoice;
  /** Open the app's sub-menu with the picker. */
  onOpen: () => void;
};

/** The settings' one line: the scheme chosen, a small card with its name and light; pressing it opens the picker. */
export function SchemeSummary({ value, onOpen }: SchemeSummaryProps) {
  const choice = readChoice(value);
  const dark = useSystemDark();
  return (
    <button type="button" data-slot="scheme-summary" onClick={onOpen} aria-label={`Colour scheme: ${choiceLabel(choice)}, ${choice.mode}`}>
      <span data-slot="scheme" data-scheme={choice.scheme} style={cardStyle(choice, dark)}>
        <Bands choice={choice} dark={dark} />
      </span>
      <b>{choiceLabel(choice)}</b>
      <span data-slot="scheme-light">{pickerMode(choice) === "system" ? "system" : choice.mode}</span>
      <span aria-hidden="true" data-slot="scheme-open">›</span>
    </button>
  );
}

export type SchemePickerProps = {
  value: SchemeChoice;
  /** A light or a card picked: the whole choice, made sound (your colours and the picture stay in it). */
  onValueChange: (choice: SchemeChoice) => void;
  /** Open the sub-menu where your own scheme is made (CustomSchemeEditor). Without it, no "make your own". */
  onEditCustom?: () => void;
  /** Ask for a picture (an app that offers pictures: lowkey). Without it, no picture's card nor key. */
  onPickPicture?: () => void;
};

/** The sub-menu: the lights, then the cards printed in the light chosen. */
export function SchemePicker({ value, onValueChange, onEditCustom, onPickPicture }: SchemePickerProps) {
  const choice = readChoice(value);
  const dark = useSystemDark();
  const mode = pickerMode(choice);
  const cards = pickerCards(choice, mode, { pictures: !!onPickPicture });
  return (
    <div data-slot="scheme-picker">
      <ToggleGroup aria-label="light" value={[mode]} onValueChange={(v: string[]) => v[0] && onValueChange(withMode(choice, v[0] as ChoiceMode))}>
        {PICKER_MODES.map((m) => (
          <Toggle key={m} value={m} size="sm">
            {m}
          </Toggle>
        ))}
      </ToggleGroup>
      <div role="radiogroup" aria-label="colour scheme" data-slot="scheme-cards">
        {cards.map((card) => {
          const on = cardOn(card, choice);
          return (
            <button
              key={card.id}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on || (!cards.some((c) => cardOn(c, choice)) && card === cards[0]) ? 0 : -1}
              data-slot="scheme"
              data-scheme={card.id}
              onClick={() => onValueChange(card.choice)}
              onKeyDown={(e) => {
                const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
                if (!step) return;
                e.preventDefault();
                const next = cards[(cards.indexOf(card) + step + cards.length) % cards.length];
                onValueChange(next.choice);
                (e.currentTarget.parentElement?.querySelector(`[data-scheme="${next.id}"]`) as HTMLElement | null)?.focus();
              }}
              style={cardStyle(card.choice, dark)}
            >
              <b>{card.label}</b>
              <Bands choice={card.choice} dark={dark} />
            </button>
          );
        })}
      </div>
      {(onEditCustom || onPickPicture) && (
        <div data-slot="scheme-more">
          {onEditCustom && (
            <Button size="sm" onClick={onEditCustom} data-scheme-action="custom">
              {choice.custom ? "edit your own" : "make your own"} ›
            </Button>
          )}
          {onPickPicture && (
            <Button size="sm" onClick={onPickPicture} data-scheme-action="picture">
              {choice.picture ? "another picture" : "from a picture"} ›
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export type CustomSchemeEditorProps = {
  value: SchemeChoice;
  /** A colour changed: the choice, now your own, in the light its paper is. */
  onValueChange: (choice: SchemeChoice) => void;
};

const ROLES: { key: keyof CustomScheme; name: string; says: string }[] = [
  { key: "paper", name: "paper", says: "the ground everything is printed on" },
  { key: "ink", name: "ink", says: "text, lines and edges; what is pressed is printed in it" },
  { key: "accent", name: "accent", says: "what plays, what is on, the misprint" },
];

/** The sub-menu where your own scheme is made: three colours, what each is for, and whether the ink reads. */
export function CustomSchemeEditor({ value, onValueChange }: CustomSchemeEditorProps) {
  const choice = readChoice(value);
  const dark = useSystemDark();
  const custom = choice.custom ?? CUSTOM;
  const own = withCustom(choice, {});
  const { ratio, reads } = customReads(custom);
  return (
    <div data-slot="scheme-editor">
      <p data-slot="scheme-how">
        Pick three colours. The whole interface is printed in them: the paper is the ground, the ink is every word and line, the accent marks
        what is on. Light paper gives a light interface, dark paper a dark one.
      </p>
      <div data-slot="scheme-roles">
        {ROLES.map((r) => (
          <div key={r.key} data-slot="scheme-role">
            <Swatch label={r.name} value={custom[r.key]} onValueCommit={(hex) => onValueChange(withCustom(choice, { [r.key]: hex }))} />
            <span>
              <b>{r.name}</b> {custom[r.key]}
              <br />
              {r.says}
            </span>
          </div>
        ))}
      </div>
      <div data-slot="scheme-preview">
        <span data-slot="scheme" data-scheme="custom" style={cardStyle(own, dark)}>
          <b>Your own</b>
          <Bands choice={own} dark={dark} />
        </span>
        <span data-slot="scheme-reads" data-reads={reads ? "" : undefined} role="status">
          ink on paper {ratio.toFixed(1)} : 1 · {reads ? "reads well" : "too faint to read: make the ink darker or lighter than the paper"}
        </span>
      </div>
    </div>
  );
}
