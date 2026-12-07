// lofisounds' device: an effect's panel. An on key with its LED, the
// effect's name, its state in words (or "bypassed"), the app's own keys
// (remove, close) and its knobs in a grid that fits a phone. The knobs are
// the app's (lofisounds' Knob, with their values at rest, mix last).
import type { ReactNode } from "react";

export type DeviceProps = {
  /** The effect's name: "tape echo". */
  name: string;
  /** On, or bypassed. */
  on: boolean;
  /** Turns it on or off (bypass). The on key is left out without it. */
  onOn?: (on: boolean) => void;
  /** Its state in a few words (`deviceState`): "1/8. · ping pong". */
  state?: string;
  /** The knobs, switches and choices: one cell of the grid each. */
  children: ReactNode;
  /** The app's keys at the end of the head (remove, close). */
  tail?: ReactNode;
  words?: { on: string; bypassed: string };
  /** What the app hangs on the on key (its name for it). */
  onKeyProps?: Record<string, string | undefined>;
  rootProps?: Record<string, string | undefined>;
  className?: string;
};

const WORDS = { on: "on", bypassed: "bypassed" };

export function Device({ name, on, onOn, state, children, tail, words = WORDS, onKeyProps, rootProps, className }: DeviceProps) {
  return (
    <section {...rootProps} className={className ? `lofi-device ${className}` : "lofi-device"} data-slot="device" data-off={on ? undefined : ""} aria-label={name}>
      <header data-slot="device-head">
        {onOn && (
          <button {...onKeyProps} type="button" data-slot="device-on" aria-pressed={on} aria-label={`${name} ${words.on}`} onClick={() => onOn(!on)}>
            <span className="lofi-led" data-slot="led" data-led={on ? "go" : "off"} aria-hidden="true" />
            {words.on}
          </button>
        )}
        <span data-slot="device-name">{name}</span>
        <span data-slot="device-state">{on ? state : words.bypassed}</span>
        {tail}
      </header>
      <div data-slot="device-knobs">{children}</div>
    </section>
  );
}
