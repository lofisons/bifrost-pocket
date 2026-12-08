// Bifrost Pocket's knob: lofisounds' knob on a 0..1 scale, named for hints,
// lessons, tests and controllers. The value is shown and typed in `range`
// (a tempo knob in bpm); one gesture is one step of undo: `onstart` before
// its first change, `onend` when it is let go.
import { learnable } from "../../lib/controllers/index";
import { useAction } from "../../lib/action";
import { Knob as LofiKnob } from "../lofisounds/react/Knob";
import { drawnWhenShownChanges } from "../../lib/memo";
import "./Knob.css";

export type KnobProps = {
  /** 0..1 */
  value: number;
  label: string;
  name?: string;
  size?: number;
  reset?: number;
  bipolar?: boolean;
  /** The value under the word at rest. */
  showValue?: boolean;
  format?: (v: number) => string;
  range?: [number, number];
  /** The step of an arrow key, in `range`'s units (1 for a choice or a whole number). */
  step?: number;
  onchange: (v: number) => void;
  onstart?: () => void;
  onend?: () => void;
};

function Knob({ value, label, name, size = 44, reset, bipolar = false, showValue = false, format, range = [0, 100], step, onchange, onstart = () => {}, onend = () => {} }: KnobProps) {
  const [lo, hi] = range;
  const toUnit = (v: number) => lo + v * (hi - lo);
  const fromUnit = (u: number) => Math.min(1, Math.max(0, (u - lo) / (hi - lo)));
  const learn = useAction(learnable, undefined);
  return (
    <div className="knob" data-s="kit-Knob" ref={learn} data-pocket={name ?? `knob-${label.replace(/\s+/g, "-")}`} data-value={value.toFixed(3)} data-label={label}>
      <LofiKnob
        value={toUnit(value)}
        min={lo}
        max={hi}
        step={step}
        defaultValue={reset === undefined ? undefined : toUnit(reset)}
        anchor={bipolar ? toUnit(0.5) : undefined}
        label={label}
        size={size}
        showValue={showValue}
        format={(u: number) => (format ? format(fromUnit(u)) : `${Math.round(u)}`)}
        onGestureStart={onstart}
        onValueChange={(u: number) => onchange(fromUnit(u))}
        onValueCommitted={onend}
      />
    </div>
  );
}

export default drawnWhenShownChanges(Knob);
