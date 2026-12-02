<script lang="ts">
  // Mjolnir's fader: lofisounds' fader on a 0..1 scale with the meter of what
  // it sets, named for hints, tests and controllers. One gesture is one step of undo.
  import { learnable } from "../../lib/controllers/index.svelte";
  import LofiFader from "../lofisounds/svelte/Fader.svelte";
  import type { LevelSource } from "../lofisounds/core/level";

  let {
    value,
    label,
    name = undefined as string | undefined,
    reset = undefined as number | undefined,
    meter = undefined as LevelSource | undefined,
    onchange,
    onstart = () => {},
    onend = () => {},
  }: {
    value: number;
    label: string;
    name?: string;
    reset?: number;
    meter?: LevelSource;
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

<div class="fader" use:learnable data-mjolnir={name ?? `fader-${label}`} data-value={value.toFixed(3)} aria-label={label}>
  <LofiFader
    value={value * 100}
    min={0}
    max={100}
    step={0.1}
    largeStep={10}
    defaultValue={reset === undefined ? undefined : reset * 100}
    {label}
    level={meter}
    format={(u: number) => `${Math.round(u)}`}
    onValueChange={change}
    onValueCommitted={end}
  />
</div>

<style>
  .fader {
    width: 100%;
    min-width: 64px;
  }
</style>
