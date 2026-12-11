// What shows rather than takes: tabs, tags, keys of the keyboard, the panel
// (a plate), the separator, messages, progress, and the number box.
import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { Tabs, TabsList as UiTabsList, TabsPanel, TabsTab, TabsTabIcon } from "@ui-sdk/react/tabs";
import { Separator } from "@ui-sdk/react/separator";
import { Progress as UiProgress, ProgressIndicator, ProgressLabel, ProgressTrack, ProgressValue } from "@ui-sdk/react/progress";
import { NumberInput, NumberInputControl, NumberInputDecrement, NumberInputIncrement, NumberInputScrubArea } from "@ui-sdk/react/number-input";
import { ICONS } from "../../core/icons";
import { percentText } from "../../core/geometry";

/** line: words on a hairline, the open one on a rule of ink · keys: two to four faces as keys, the open one inverted */
export function TabsList({ variant = "line", ...props }: ComponentProps<typeof UiTabsList> & { variant?: "line" | "keys" }) {
  return <UiTabsList data-variant={variant} {...props} />;
}

/** A view's one loud word (2.0): Dela Gothic One in capitals. `misprint` prints it a little off register, in peach; `size="title"` is a panel's head (OSC A, DRUMS). One loud word to a view. */
export function Display({ as: Tag = "h1", misprint, size, ...props }: ComponentProps<"h1"> & { as?: "h1" | "h2" | "h3" | "p" | "span"; misprint?: boolean; size?: "title" }) {
  return <Tag data-slot="display" data-misprint={misprint ? "" : undefined} data-size={size} {...props} />;
}

/** A name again in katakana, beside the word it names (2.0): an ornament a reader skips (`aria-hidden`), never the only label. `upright` stands it down a view's edge. */
export function Kana({ upright, ...props }: ComponentProps<"span"> & { upright?: boolean }) {
  return <span data-slot="kana" data-upright={upright ? "" : undefined} lang="ja" aria-hidden="true" {...props} />;
}

/** outline (the usual) · primary: the news, inverted · secondary · ghost · destructive: a state, with its LED · tone: a thing's own colour */
/** `soon` (2.0): what is not there yet, in dashes. */
export type BadgeVariant = "outline" | "primary" | "secondary" | "ghost" | "destructive" | "tone" | "soon";

export function Badge({ variant = "outline", ...props }: ComponentProps<"span"> & { variant?: BadgeVariant }) {
  return <span data-slot="badge" data-variant={variant} {...props} />;
}

/** A key of the keyboard: `<KbdGroup><Kbd>ctrl</Kbd><Kbd>z</Kbd></KbdGroup>`. */
export function Kbd(props: ComponentProps<"kbd">) {
  return <kbd data-slot="kbd" {...props} />;
}
export function KbdGroup(props: ComponentProps<"span">) {
  return <span data-slot="kbd-group" {...props} />;
}

/** A plate: a hairline box, its word engraved in a head of its own, keys at its foot. */
export function Card(props: ComponentProps<"section">) {
  return <section data-slot="card" {...props} />;
}
export function CardHeader(props: ComponentProps<"header">) {
  return <header data-slot="card-header" {...props} />;
}
export function CardTitle(props: ComponentProps<"h3">) {
  return <h3 data-slot="card-title" {...props} />;
}
export function CardDescription(props: ComponentProps<"p">) {
  return <p data-slot="card-description" {...props} />;
}
export function CardContent(props: ComponentProps<"div">) {
  return <div data-slot="card-content" {...props} />;
}
export function CardFooter(props: ComponentProps<"footer">) {
  return <footer data-slot="card-footer" {...props} />;
}

/** A message: its LED beside its first word is its only colour. */
export function Alert({ variant, role, ...props }: ComponentProps<"div"> & { variant?: "go" | "warn" | "stop" }) {
  return <div data-slot="alert" data-variant={variant} role={role ?? (variant === "stop" ? "alert" : "status")} {...props} />;
}
export function AlertTitle(props: ComponentProps<"div">) {
  return <div data-slot="alert-title" {...props} />;
}
export function AlertDescription(props: ComponentProps<"div">) {
  return <div data-slot="alert-description" {...props} />;
}
export function AlertAction(props: ComponentProps<"div">) {
  return <div data-slot="alert-action" {...props} />;
}

export type ProgressProps = Omit<ComponentProps<typeof UiProgress>, "children"> & {
  children?: ReactNode;
  /** 2.0.1: work under way (a burn, an export): 14 high, 2 px of ink, what is done peach hatched (the same as `data-working`) */
  working?: boolean;
  /** 2.0.1: its word, a legend over the bar at its left ("burning · track 07 of 11") */
  label?: ReactNode;
  /** 2.0.1: its share as "64 %" over the bar at its right, in the pixel face while working; nothing while unknown */
  percent?: boolean;
};

/**
 * A bar outlined in ink that fills with ink (`--tone` when the thing has one); with no value, a block that steps along it.
 * Its word and its figure go over it, as `label` and `percent` (2.0.1) or as children (`data-slot="progress-label"`,
 * `"progress-value"`: a figure of its own, "43:08 of 80 min"). With `working` (or `data-working`), work under way: 14 high
 * as board 02's burn, what is done peach and hatched, its percent in the pixel face.
 */
export function Progress({ children, working, label, percent, ...props }: ProgressProps) {
  return (
    <UiProgress data-working={working ? "" : undefined} {...props}>
      {label != null && <ProgressLabel>{label}</ProgressLabel>}
      {percent && <ProgressValue>{(state) => percentText(state.percent)}</ProgressValue>}
      {children}
      <ProgressTrack>
        {/* its share as --value: ui.css draws the travel as the groove scaled, on the compositor, not by its width */}
        <ProgressIndicator style={(state) => (state.percent == null ? undefined : ({ "--value": state.percent / 100 } as CSSProperties))} />
      </ProgressTrack>
    </UiProgress>
  );
}

export type NumberBoxProps = Omit<ComponentProps<typeof NumberInput>, "children"> & {
  /** the word engraved before the number (tempo, swing, bars) */
  label: string;
  /** its unit, faint after it (bpm, %, st) */
  unit?: string;
  /** 1.4: "sm" is 24 high, beside dense keys (a strip's, a track's header) · 2.0: "lg" is 40 high, its numerals at 22 px (board 02's) */
  size?: "default" | "sm" | "lg";
  /** 1.4: "plain" has no box, its number dotted under (a reading, a knob's value at rest) */
  variant?: "default" | "plain";
  /** 2.0: the keys that step it, one over the other at the box's end past a line of ink */
  steps?: boolean;
};

/**
 * Tempo, swing, transpose, bars: a small screen under its word (2.0): the
 * word a legend above, a number in the pixel face to drag up and down or to
 * type; with a unit, the number and the unit in bold mono. Change while dragging (onValueChange), commit when let go
 * or typed (onValueCommit): one gesture, one step of undo.
 */
export function NumberBox({ label, unit, size, variant, steps, ...props }: NumberBoxProps) {
  return (
    <NumberInput data-number-box="" data-size={size === "sm" || size === "lg" ? size : undefined} data-variant={variant === "plain" ? "plain" : undefined} {...props}>
      <NumberInputScrubArea orientation="vertical">
        <span data-slot="number-box-label">{label}</span>
      </NumberInputScrubArea>
      <NumberInputControl aria-label={label} />
      {unit && <span data-slot="number-box-unit">{unit}</span>}
      {steps && (
        <span data-slot="number-box-steps">
          <NumberInputIncrement tabIndex={-1} aria-label={`${label}: more`}>
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d={ICONS.up} />
            </svg>
          </NumberInputIncrement>
          <NumberInputDecrement tabIndex={-1} aria-label={`${label}: less`}>
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d={ICONS.down} />
            </svg>
          </NumberInputDecrement>
        </span>
      )}
    </NumberInput>
  );
}

export { Tabs, TabsPanel, TabsTab, TabsTabIcon, Separator };
