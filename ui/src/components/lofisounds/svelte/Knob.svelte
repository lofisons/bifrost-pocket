<script lang="ts">
  // lofisounds' knob: a ring of eleven ticks, a hairline circle, the travel
  // as an arc and a needle. Its behaviour is the headless knob's (audio/ui on
  // the UI SDK): a vertical drag (shift for fine), the wheel, arrows and Page
  // keys, a double click to reset, a typed value in the readout, change while
  // turning and commit when let go. Controlled: `value` in, `onValueChange`
  // and `onValueCommitted` out, in the knob's own unit.
  import { Knob } from "../primitives/knob/svelte";
  import { fractionOf, knob, knobSize } from "../core/geometry";

  type Details = { reason?: string };
  let {
    value,
    min = 0,
    max = 1,
    step = (max - min) / 1000,
    largeStep = (max - min) / 10,
    defaultValue = undefined as number | undefined,
    anchor = undefined as number | undefined,
    scale = "linear" as "linear" | "log",
    label,
    size = 44,
    format = undefined as ((value: number) => string) | undefined,
    onValueChange,
    onValueCommitted = () => {},
    ...rest
  }: {
    value: number;
    min?: number;
    max?: number;
    step?: number;
    largeStep?: number;
    defaultValue?: number;
    /** Where the travel is drawn from: the middle for a pan. */
    anchor?: number;
    scale?: "linear" | "log";
    /** The word under it, and its accessible name. */
    label: string;
    size?: number;
    /** The value in its unit, for the readout and a screen reader: "8.7 kHz". */
    format?: (value: number) => string;
    onValueChange: (value: number, details: Details) => void;
    onValueCommitted?: (value: number, details: Details) => void;
    [attr: string]: unknown;
  } = $props();

  const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  const px = $derived(knobSize(size, coarse));
  const drawing = $derived(knob(px, fractionOf(value, min, max, scale), anchor === undefined ? 0 : fractionOf(anchor, min, max, scale)));
  const needle = $derived(knob(px, 0.5));
</script>

<Knob.Root
  {...rest}
  {value}
  {min}
  {max}
  {step}
  {largeStep}
  {defaultValue}
  {anchor}
  {scale}
  dragMode="vertical"
  class="lofi-knob"
  style="--lofi-knob: {px}px"
  onValueChange={(v: number, d: Details) => onValueChange(v, d)}
  onValueCommitted={(v: number, d: Details) => onValueCommitted(v, d)}
>
  <Knob.Control class="lofi-knob-dial">
    <svg width={px} height={px} viewBox="0 0 {px} {px}" aria-hidden="true">
      {#each drawing.ticks as t}<line class="tick" x1={t.from[0]} y1={t.from[1]} x2={t.to[0]} y2={t.to[1]} />{/each}
      <circle class="ring" cx={drawing.ring.c} cy={drawing.ring.c} r={drawing.ring.r} />
      {#if drawing.travel}<path class="travel" d={drawing.travel} />{/if}
    </svg>
    <!-- the thumb turns with the value; the needle is drawn pointing up in it -->
    <Knob.Thumb aria-label={label} getAriaValueText={format ? (_: string, v: number) => format(v) : undefined} class="lofi-knob-thumb">
      <svg width={px} height={px} viewBox="0 0 {px} {px}" aria-hidden="true">
        <line class="needle" x1={needle.needle.from[0]} y1={needle.needle.from[1]} x2={needle.needle.to[0]} y2={needle.needle.to[1]} />
      </svg>
    </Knob.Thumb>
  </Knob.Control>
  <Knob.Value editable class="lofi-knob-value">
    {#snippet children(state: { value: number; formatted: string })}{format ? format(state.value) : state.formatted}{/snippet}
  </Knob.Value>
  <span class="lofi-knob-name">{label}</span>
</Knob.Root>
