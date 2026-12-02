<script lang="ts">
  import { learnable } from "../../lib/controllers/index.svelte";
  // A level: audio-ui's fader lying down, with the meter of what it sets
  // under it. The meter paints itself from a live source, so it moves without
  // re-rendering anything. One gesture is one step of undo.
  import AuiFader from "../audio-ui/fader/Fader.svelte";
  import AuiMeter from "../audio-ui/meter/Meter.svelte";
  import type { MeterSource } from "../audio-ui/meter/core";

  let {
    value,
    label,
    name = undefined as string | undefined,
    reset = undefined as number | undefined,
    meter = undefined as MeterSource | undefined,
    onchange,
    onstart = () => {},
    onend = () => {},
  }: {
    /** 0..1 */
    value: number;
    label: string;
    name?: string;
    reset?: number;
    /** The live level of what this fader sets. */
    meter?: MeterSource;
    onchange: (v: number) => void;
    onstart?: () => void;
    onend?: () => void;
  } = $props();

  let moving = false;
  function change(u: number, details: { reason?: string }) {
    if (!moving) {
      moving = true;
      onstart();
    }
    onchange(Math.min(1, Math.max(0, u / 100)));
    if (details.reason === "keyboard" || details.reason === "wheel" || details.reason === "reset") end();
  }
  function end() {
    if (!moving) return;
    moving = false;
    onend();
  }
</script>

<div class="fader" use:learnable data-mjolnir={name ?? `fader-${label}`} data-value={value.toFixed(3)}>
  <AuiFader
    orientation="horizontal"
    size="sm"
    value={value * 100}
    min={0}
    max={100}
    step={0.1}
    largeStep={10}
    defaultValue={reset === undefined ? undefined : reset * 100}
    aria-label={label}
    formatValue={(u: number) => `${Math.round(u)}`}
    editableValue
    thumbMarks={false}
    onValueChange={change}
    onValueCommitted={end}
  />
  {#if meter}
    <div class="meter"><AuiMeter orientation="horizontal" size="sm" peakMarks="hidden" source={meter} aria-label="{label} meter" /></div>
  {/if}
</div>

<style>
  .fader {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    min-width: 64px;
    width: 100%;
    min-height: var(--row);
  }
  /* the groove is thin; the hand's target is the whole row */
  .fader :global([data-slot="fader"]) {
    width: 100%;
    min-height: var(--row);
  }
  .meter :global([data-slot="meter"]) {
    width: 100%;
  }
  /* the readout takes the pointer (to be typed in) only while it is shown:
     hidden, it must not cover what is next to it */
  .fader :global([data-slot="fader-value"]) {
    pointer-events: none;
  }
  .fader:is(:hover, :focus-within) :global([data-slot="fader-value"][data-editable]) {
    pointer-events: auto;
  }
</style>
