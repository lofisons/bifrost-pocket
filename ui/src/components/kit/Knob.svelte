<script lang="ts">
  import { learnable } from "../../lib/controllers/index.svelte";
  // Mjolnir's knob is audio/ui's, on a 0..1 scale: dragged up and down
  // (shift for fine), the wheel, the arrows and Page keys, a double click on
  // the dial or the word resets it, a double click or Enter on the readout
  // takes a typed value. One gesture is one step of undo: `onstart` before
  // its first change, `onend` when it is let go.
  import AuiKnob from "../audio-ui/knob/Knob.svelte";

  let {
    value,
    label,
    name = undefined as string | undefined,
    size = 44,
    reset = undefined as number | undefined,
    bipolar = false,
    format = undefined as ((v: number) => string) | undefined,
    range = [0, 100] as [number, number],
    onchange,
    onstart = () => {},
    onend = () => {},
  }: {
    /** 0..1 */
    value: number;
    label: string;
    /** The part's name, for hints, lessons and tests (`data-mjolnir`). */
    name?: string;
    size?: number;
    reset?: number;
    /** Drawn from the middle, as a pan is. */
    bipolar?: boolean;
    /** The value in its unit, shown while turning and read out to a screen reader. */
    format?: (v: number) => string;
    /** The value's span in the unit it is shown and typed in (a typed 120 on a tempo knob is 120 bpm). */
    range?: [number, number];
    onchange: (v: number) => void;
    onstart?: () => void;
    onend?: () => void;
  } = $props();

  let turning = false;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  // a finger needs 44 at least, whatever the size asked for
  const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  const variant = $derived(size <= 32 && !coarse ? "xs" : size <= 44 ? "sm" : "default");
  const [lo, hi] = $derived(range);
  // the dial turns in the unit; Mjolnir speaks 0..1
  const toUnit = (v: number) => lo + v * (hi - lo);
  const fromUnit = (u: number) => clamp((u - lo) / (hi - lo));
  const shown = (u: number) => (format ? format(fromUnit(u)) : `${Math.round(u)}`);

  function change(u: number, details: { reason?: string }) {
    if (!turning) {
      turning = true;
      onstart();
    }
    onchange(fromUnit(u));
    // a key or a notch of the wheel is a gesture of its own
    if (details.reason === "keyboard" || details.reason === "wheel" || details.reason === "reset") end();
  }
  function end() {
    if (!turning) return;
    turning = false;
    onend();
  }
  function resetTo() {
    if (reset === undefined) return;
    onstart();
    onchange(reset);
    onend();
  }
</script>

<div class="knob" use:learnable data-mjolnir={name ?? `knob-${label}`} data-value={value.toFixed(3)}>
  <AuiKnob
    value={toUnit(value)}
    min={lo}
    max={hi}
    step={(hi - lo) / 1000}
    largeStep={(hi - lo) / 10}
    defaultValue={reset === undefined ? undefined : toUnit(reset)}
    anchor={toUnit(bipolar ? 0.5 : 0)}
    dragMode="vertical"
    size={variant}
    aria-label={label}
    formatValue={shown}
    editableValue
    onValueChange={change}
    onValueCommitted={end}
  />
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <span class="name" ondblclick={resetTo}>{label}</span>
</div>

<style>
  .knob {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    min-width: 0;
    touch-action: none;
  }
  .name {
    font: var(--tick);
    color: var(--soft);
    white-space: nowrap;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    cursor: default;
  }
  /* the readout takes the pointer (to be typed in) only while it is shown:
     hidden, it must not cover what is next to it */
  .knob :global([data-slot="knob-value"]) {
    pointer-events: none;
  }
  .knob:is(:hover, :focus-within) :global([data-slot="knob-value"][data-editable]) {
    pointer-events: auto;
  }
</style>
