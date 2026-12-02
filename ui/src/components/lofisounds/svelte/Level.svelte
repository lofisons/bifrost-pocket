<script lang="ts">
  // A level as a line of the thing's own colour (`--tone`), its length the
  // level on the meter's curve. It paints itself on every push from its
  // source by setting one style: no re-render, of it or of anything else.
  import { levelShare } from "../core/geometry";
  import type { LevelSource } from "../core/level";

  let { source, label }: { source: LevelSource; label: string } = $props();
  let line: HTMLSpanElement;

  $effect(() => {
    const paint = () => {
      const db = Math.max(...source.getSnapshot().levels, -120);
      line.style.transform = `scaleX(${levelShare(db)})`;
      line.toggleAttribute("data-clip", db > 0);
    };
    paint();
    return source.subscribe(paint);
  });
</script>

<!-- a moving level is shown, not announced: what it is level of carries the name -->
<span class="lofi-level" aria-hidden="true" data-label={label}><span bind:this={line}></span></span>
