<script lang="ts">
  // Mjolnir's knob: lofisounds' knob on a 0..1 scale, named for hints,
  // lessons, tests and controllers. The value is shown and typed in `range`
  // (a tempo knob in bpm); one gesture is one step of undo: `onstart` before
  // its first change, `onend` when it is let go.
  import { learnable } from "../../lib/controllers/index.svelte";
  import LofiKnob from "../lofisounds/svelte/Knob.svelte";

  let {
    value,
    label,
    name = undefined as string | undefined,
    size = 44,
    reset = undefined as number | undefined,
    bipolar = false,
    showValue = false,
    format = undefined as ((v: number) => string) | undefined,
    range = [0, 100] as [number, number],
    onchange,
    onstart = () => {},
    onend = () => {},
  }: {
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
    onchange: (v: number) => void;
    onstart?: () => void;
    onend?: () => void;
  } = $props();

  const [lo, hi] = $derived(range);
  const toUnit = (v: number) => lo + v * (hi - lo);
  const fromUnit = (u: number) => Math.min(1, Math.max(0, (u - lo) / (hi - lo)));
</script>

<div class="knob" use:learnable data-mjolnir={name ?? `knob-${label}`} data-value={value.toFixed(3)} data-label={label}>
  <LofiKnob
    value={toUnit(value)}
    min={lo}
    max={hi}
    defaultValue={reset === undefined ? undefined : toUnit(reset)}
    anchor={bipolar ? toUnit(0.5) : undefined}
    {label}
    {size}
    {showValue}
    format={(u: number) => (format ? format(fromUnit(u)) : `${Math.round(u)}`)}
    onGestureStart={onstart}
    onValueChange={(u: number) => onchange(fromUnit(u))}
    onValueCommitted={onend}
  />
</div>

<style>
  .knob {
    display: flex;
    justify-content: center;
    min-width: 0;
  }
</style>
