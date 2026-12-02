<script lang="ts">
  // lofisounds' fader: a hairline groove, the travel as a heavier line, a
  // narrow cap, a tick at unity, and the level of what it sets as a line of
  // the thing's own colour under it. Its behaviour is the headless fader's.
  // A level is set in dB on a square-law travel: pass `dbTaper(k)` from the
  // geometry as `taper`. Controlled, as the knob is.
  import { Fader } from "../primitives/fader/svelte";
  import Level from "./Level.svelte";
  import type { LevelSource } from "../core/level";
  import type { dbTaper } from "../core/geometry";

  type Details = { reason?: string };
  let {
    value,
    min = 0,
    max = 1,
    step = undefined as number | undefined,
    largeStep = undefined as number | undefined,
    defaultValue = undefined as number | undefined,
    taper = undefined as ReturnType<typeof dbTaper> | undefined,
    label,
    disabled = false,
    showValue = false,
    format = undefined as ((value: number) => string) | undefined,
    level = undefined as LevelSource | undefined,
    onGestureStart = () => {},
    onValueChange,
    onValueCommitted = () => {},
  }: {
    value: number;
    min?: number;
    max?: number;
    step?: number;
    largeStep?: number;
    defaultValue?: number;
    /** A level in dB: the travel, its range and where unity is (`dbTaper`). Overrides min and max. */
    taper?: ReturnType<typeof dbTaper>;
    label: string;
    disabled?: boolean;
    /** The value at rest beside the travel, for a mixer read at a glance (and on a phone, which cannot hover). */
    showValue?: boolean;
    format?: (value: number) => string;
    /** The live level (dB) of what it sets. */
    level?: LevelSource;
    onGestureStart?: () => void;
    onValueChange: (value: number, details: Details) => void;
    onValueCommitted?: (value: number, details: Details) => void;
  } = $props();

  const lo = $derived(taper ? taper.min : min);
  const hi = $derived(taper ? taper.max : max);
  let moving = false;
  const show = (v: number) => (format ? format(v) : String(Math.round(v * 100) / 100));
</script>

<div class="lofi-fader" data-show-value={showValue || undefined} style={taper ? `--lofi-unity: ${taper.unity}; --lofi-unity-shown: block` : undefined}>
  <Fader.Root
    orientation="horizontal"
    {value}
    min={lo}
    max={hi}
    step={step ?? (taper ? 0.1 : (hi - lo) / 1000)}
    largeStep={largeStep ?? (taper ? 3 : (hi - lo) / 10)}
    {defaultValue}
    scale={taper?.scale ?? "linear"}
    {disabled}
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
    <Fader.Control>
      <Fader.Track><Fader.Indicator /></Fader.Track>
      <Fader.Thumb aria-label={label} getAriaValueText={(_: string, v: number) => show(v)} />
    </Fader.Control>
    <Fader.Value editable>
      {#snippet children(state: { value: number })}{show(state.value)}{/snippet}
    </Fader.Value>
  </Fader.Root>
  {#if level}<Level source={level} />{/if}
</div>
