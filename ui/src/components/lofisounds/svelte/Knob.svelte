<script lang="ts">
  // lofisounds' knob: a ring of ticks, a hairline circle, the travel as an
  // arc and a needle. Its behaviour is the headless knob's: a vertical drag
  // (shift for fine), the wheel, arrows and Page keys, a double click to
  // reset, a typed value in the readout. Everything drawn comes from the
  // primitive's own state, so the drawing never disagrees with the behaviour.
  //
  // Controlled, in the knob's own unit: `value` in; `onGestureStart` before
  // the first change of a gesture, `onValueChange` while it lasts (to hear
  // it), `onValueCommitted` when it ends (for undo and saving).
  import { Knob } from "../primitives/knob/svelte";
  import type { KnobPublicState } from "../primitives/knob/core";
  import { knob, knobSize } from "../core/geometry";

  type Details = { reason?: string };
  let {
    value,
    min = 0,
    max = 1,
    step = undefined as number | undefined,
    largeStep = undefined as number | undefined,
    defaultValue = undefined as number | undefined,
    anchor = undefined as number | undefined,
    scale = "linear" as "linear" | "log",
    label,
    size = 44,
    disabled = false,
    showValue = false,
    format = undefined as ((value: number) => string) | undefined,
    onGestureStart = () => {},
    onValueChange,
    onValueCommitted = () => {},
  }: {
    value: number;
    min?: number;
    max?: number;
    /** The grid a value snaps to; none on a log scale, where keys move a share of the travel. */
    step?: number;
    largeStep?: number;
    /** Where a double click returns. */
    defaultValue?: number;
    /** Where the travel is drawn from: the middle for a pan. */
    anchor?: number;
    scale?: "linear" | "log";
    /** The word under it, and its accessible name. */
    label: string;
    size?: number;
    disabled?: boolean;
    /** Show the value under the word at rest, for a row read at a glance. */
    showValue?: boolean;
    /** The value in its unit, for the readout and a screen reader: "8.7 kHz". */
    format?: (value: number) => string;
    onGestureStart?: () => void;
    onValueChange: (value: number, details: Details) => void;
    onValueCommitted?: (value: number, details: Details) => void;
  } = $props();

  // a finger gets 44 px at least
  const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  const px = $derived(knobSize(size, coarse));
  const upright = $derived(knob(px, 0.5).needleUp);
  const span = $derived(max - min);
  let moving = false;
  const show = (v: number) => (format ? format(v) : String(Math.round(v * 100) / 100));
</script>

<Knob.Root
  {value}
  {min}
  {max}
  step={step ?? (scale === "log" ? 0 : span / 1000)}
  largeStep={largeStep ?? span / 10}
  {defaultValue}
  {anchor}
  {scale}
  {disabled}
  dragMode="vertical"
  class="lofi-knob"
  style="--lofi-knob: {px}px"
  onValueChange={(v: number, d: Details) => {
    if (!moving) {
      moving = true;
      onGestureStart();
    }
    onValueChange(v, d);
  }}
  onValueCommitted={(v: number, d: Details) => {
    moving = false;
    onValueCommitted(v, d);
  }}
>
  {#snippet children(state: KnobPublicState)}
    {@const drawing = knob(px, state.percent, state.anchorPercent)}
    <Knob.Control>
      <svg width={px} height={px} viewBox="0 0 {px} {px}" aria-hidden="true">
        {#each drawing.ticks as t}<line class="tick" class:long={t.long} x1={t.from[0]} y1={t.from[1]} x2={t.to[0]} y2={t.to[1]} />{/each}
        <circle class="ring" cx={drawing.ring.c} cy={drawing.ring.c} r={drawing.ring.r} />
        {#if drawing.travel}<path class="travel" d={drawing.travel} />{/if}
      </svg>
      <!-- the thumb is turned by the primitive; the needle is drawn upright in it -->
      <Knob.Thumb aria-label={label} getAriaValueText={(_: string, v: number) => show(v)}>
        <svg width={px} height={px} viewBox="0 0 {px} {px}" aria-hidden="true">
          <line class="needle" x1={upright.from[0]} y1={upright.from[1]} x2={upright.to[0]} y2={upright.to[1]} />
        </svg>
      </Knob.Thumb>
    </Knob.Control>
    <Knob.Value editable>
      {#snippet children(s: KnobPublicState)}{show(s.value)}{/snippet}
    </Knob.Value>
    <span class="lofi-knob-name">{label}</span>
    {#if showValue}<span class="lofi-knob-at-rest">{show(state.value)}</span>{/if}
  {/snippet}
</Knob.Root>
