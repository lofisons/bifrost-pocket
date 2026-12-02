<script lang="ts">
  // lofisounds' fader: a hairline groove, the travel as a heavier line, a
  // narrow cap, and the level of what it sets as a line of the thing's own
  // colour under it. Its behaviour is the headless fader's (audio/ui on the
  // UI SDK). The meter paints itself from a live source: it never re-renders.
  import { Fader } from "../primitives/fader/svelte";
  import Level from "./Level.svelte";
  import type { LevelSource } from "../core/level";

  type Details = { reason?: string };
  let {
    value,
    min = 0,
    max = 1,
    step = (max - min) / 1000,
    largeStep = (max - min) / 10,
    defaultValue = undefined as number | undefined,
    label,
    format = undefined as ((value: number) => string) | undefined,
    level = undefined as LevelSource | undefined,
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
    label: string;
    format?: (value: number) => string;
    /** The live level (dB) of what it sets. */
    level?: LevelSource;
    onValueChange: (value: number, details: Details) => void;
    onValueCommitted?: (value: number, details: Details) => void;
    [attr: string]: unknown;
  } = $props();
</script>

<div class="lofi-fader" {...rest}>
  <Fader.Root
    orientation="horizontal"
    {value}
    {min}
    {max}
    {step}
    {largeStep}
    {defaultValue}
    onValueChange={(v: number, d: Details) => onValueChange(v, d)}
    onValueCommitted={(v: number, d: Details) => onValueCommitted(v, d)}
  >
    <Fader.Control>
      <Fader.Track><Fader.Indicator /></Fader.Track>
      <Fader.Thumb aria-label={label} getAriaValueText={format ? (_: string, v: number) => format(v) : undefined}>
        <Fader.Value editable>
          {#snippet children(state: { value: number; formatted: string })}{format ? format(state.value) : state.formatted}{/snippet}
        </Fader.Value>
      </Fader.Thumb>
    </Fader.Control>
  </Fader.Root>
  {#if level}<Level source={level} label="{label} level" />{/if}
</div>
