// What shows rather than takes: tabs, tags, keys of the keyboard, the panel
// (a plate), the separator, messages, progress, and the number box.
import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { Tabs, TabsList as UiTabsList, TabsPanel, TabsTab, TabsTabIcon } from "@ui-sdk/react/tabs";
import { Separator } from "@ui-sdk/react/separator";
import { Progress as UiProgress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { NumberInput, NumberInputControl, NumberInputScrubArea } from "@ui-sdk/react/number-input";

/** line: words on a hairline, the open one on a rule of ink · keys: two to four faces as keys, the open one inverted */
export function TabsList({ variant = "line", ...props }: ComponentProps<typeof UiTabsList> & { variant?: "line" | "keys" }) {
  return <UiTabsList data-variant={variant} {...props} />;
}

/** outline (the usual) · primary: the news, inverted · secondary · ghost · destructive: a state, with its LED · tone: a thing's own colour */
export type BadgeVariant = "outline" | "primary" | "secondary" | "ghost" | "destructive" | "tone";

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

export type ProgressProps = Omit<ComponentProps<typeof UiProgress>, "children"> & { children?: ReactNode };

/** The fader's groove without a cap; with no value, a block that steps along it. In `--tone` when the thing has one. */
export function Progress({ children, ...props }: ProgressProps) {
  return (
    <UiProgress {...props}>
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
};

/**
 * Tempo, swing, transpose, bars: a word, a number to drag up and down or to
 * type, its unit. Change while dragging (onValueChange), commit when let go
 * or typed (onValueCommit): one gesture, one step of undo.
 */
export function NumberBox({ label, unit, ...props }: NumberBoxProps) {
  return (
    <NumberInput data-number-box="" {...props}>
      <NumberInputScrubArea orientation="vertical">
        <span data-slot="number-box-label">{label}</span>
      </NumberInputScrubArea>
      <NumberInputControl aria-label={label} />
      {unit && <span data-slot="number-box-unit">{unit}</span>}
    </NumberInput>
  );
}

export { Tabs, TabsPanel, TabsTab, TabsTabIcon, Separator };
