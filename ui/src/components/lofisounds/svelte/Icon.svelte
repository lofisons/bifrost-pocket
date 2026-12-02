<script lang="ts">
  // An icon by what it does: Remix's line icons on the 24 grid, in currentColor.
  import { ICONS, TUNING_FORK, type IconName } from "../core/icons";

  let { name, size = 16, label = undefined as string | undefined }: { name: IconName; size?: number; label?: string } = $props();
  const d = $derived(name === "tuner" ? TUNING_FORK : ICONS[name]);
</script>

<svg class="lofi-icon" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : "true"}>
  <path {d} />
</svg>
