<script lang="ts">
  // A level as a line of the thing's own colour (`--tone`), on the meter's
  // curve, with the highest level of the last moment held as a tick and a
  // clip that stays lit until it is touched. It paints itself from its
  // source, writing only what changed: nothing re-renders. `from="right"`
  // draws a gain reduction, in ink, from the right.
  import { levelShare } from "../core/geometry";
  import type { LevelSource } from "../core/level";

  let { source, from = "left", hold = 1500 }: { source: LevelSource; from?: "left" | "right"; hold?: number } = $props();
  let bar: HTMLSpanElement;
  let peak: HTMLSpanElement;
  let clipped = $state(false);

  $effect(() => {
    let shown = -1;
    let held = -1;
    let heldAt = 0;
    const paint = () => {
      let db = -120;
      for (const l of source.getSnapshot().levels) if (l > db) db = l;
      const share = Math.round(levelShare(db) * 500) / 500;
      if (share !== shown) {
        shown = share;
        bar.style.transform = `scaleX(${share})`;
      }
      const now = performance.now();
      if (share >= held || now - heldAt > hold) {
        const moved = share !== held;
        held = share;
        heldAt = now;
        if (moved) peak.style.left = from === "right" ? `${(1 - share) * 100}%` : `calc(${share * 100}% - 1px)`;
        if (moved) peak.style.opacity = share > 0 ? "1" : "0";
      }
      if (db > 0 && from === "left") clipped = true;
    };
    paint();
    return source.subscribe(paint);
  });
</script>

<!-- a moving level is shown, not announced: what it is the level of carries the name -->
<span class="lofi-level" data-from={from}>
  <span class="bar" bind:this={bar} aria-hidden="true"></span>
  <span class="peak" bind:this={peak} aria-hidden="true"></span>
  {#if clipped}<button class="clip" aria-label="clipped: touch to clear" title="clipped · touch to clear" onclick={() => (clipped = false)}></button>{/if}
</span>
