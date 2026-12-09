// Keys: a button, a toggle, keys side by side, and the LED beside a word.
// The behaviour is the UI SDK's; the look is ui.css, by data-slot,
// data-variant and data-size.
import type { ComponentProps } from "react";
import { Button as UiButton } from "@ui-sdk/react/button";
import { Toggle as UiToggle, ToggleGroup as UiToggleGroup, ToggleIcon } from "@ui-sdk/react/toggle";

/** default: Bifrost Pocket's outlined key · primary: inverted, one to a view · ghost: an edge only under the pointer · destructive: said in its word and edge · link */
/** `add` (2.0) is the dashed key that adds a thing. */
export type KeyVariant = "default" | "primary" | "ghost" | "destructive" | "link" | "add";
/** sm: 24 (dense) · default: 32, set at 11 px · lg: 40, set at 12 px (board 02's key, and every key under a finger) · icon*: square (icon 32, icon-lg 40) */
export type KeySize = "sm" | "default" | "lg" | "icon" | "icon-sm" | "icon-lg";

export type ButtonProps = ComponentProps<typeof UiButton> & { variant?: KeyVariant; size?: KeySize };

/** A key. An icon-only key takes an aria-label, and a title with its shortcut ("undo · ctrl z"). */
export function Button({ variant = "default", size = "default", ...props }: ButtonProps) {
  return <UiButton data-variant={variant} data-size={size} {...props} />;
}

export type ToggleProps = ComponentProps<typeof UiToggle> & { variant?: "default" | "outline"; size?: KeySize };

/** A key that stays down: inverted while pressed. Outlined by default, as Bifrost Pocket's are; `variant="default"` is quiet until pressed. */
export function Toggle({ variant = "outline", size = "default", ...props }: ToggleProps) {
  return <UiToggle data-variant={variant} data-size={size} {...props} />;
}

/** Keys of one choice, one thing: one outline round them all, a hairline of ink between each, the one on in ink. Give each Toggle a `value`. */
export function ToggleGroup(props: ComponentProps<typeof UiToggleGroup>) {
  return <UiToggleGroup {...props} />;
}

export { ToggleIcon };

/** Keys that belong together (a transport): side by side, sharing their edges. */
export function ButtonGroup({ "aria-label": label, ...props }: ComponentProps<"div"> & { "aria-label": string }) {
  return <div role="group" aria-label={label} data-slot="button-group" {...props} />;
}

/** `peach` (2.0): what plays, on a tag. */
export type Signal = "off" | "go" | "warn" | "stop" | "ink" | "peach";

/** Eight points ringed in ink, filled with a signal colour when lit, always beside the word it lights. A blink is a step, never a fade. */
export function Led({ signal = "off", blink = false }: { signal?: Signal; blink?: boolean }) {
  return <span data-slot="led" data-signal={signal === "off" ? undefined : signal} data-blink={blink ? "" : undefined} aria-hidden="true" />;
}
