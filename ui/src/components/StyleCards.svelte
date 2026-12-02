<script lang="ts">
  // Start a beat: empty first, then a card per style. Touching a card makes
  // the set and plays its beat at once; another card replaces it.
  import { STYLES, type Style } from "../lib/styles.ts";
  import { app, newSet, startStyle } from "../lib/app.svelte";
  import { lang, tx } from "../lib/i18n.svelte";

  let { ondone }: { ondone: () => void } = $props();
  let busy = $state(false);
  let chosen = $state<string | null>(null);

  async function pick(s: Style | null) {
    busy = true;
    try {
      if (s) await startStyle(s);
      else {
        await newSet();
        app.style = null;
      }
      chosen = s?.id ?? "empty";
      if (!s) ondone();
    } finally {
      busy = false;
    }
  }
</script>

<div class="cards" data-mjolnir="style-cards" role="group" aria-label={tx("start a beat")}>
  <button class="card" data-mjolnir="style-card" data-style="empty" disabled={busy} onclick={() => pick(null)}>
    <span class="do">{tx("empty")}</span>
    <span class="what">{tx("drums, a bass, an air and a piano, ready")}</span>
  </button>
  {#each STYLES as s}
    <button class="card" data-mjolnir="style-card" data-style={s.id} aria-pressed={chosen === s.id} disabled={busy} onclick={() => pick(s)}>
      <span class="do">{lang.code === "es" ? s.es : s.en}</span>
      <span class="what">{s.bpm} bpm</span>
    </button>
  {/each}
</div>
{#if chosen && chosen !== "empty"}
  <button class="primary go" data-mjolnir="style-start" onclick={ondone}>{tx("start")}</button>
{/if}

<style>
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: var(--s2);
    width: 100%;
  }
  .card {
    height: auto;
    min-height: 56px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 2px;
    padding: var(--s2) var(--s3);
    white-space: normal;
    text-align: left;
  }
  .do {
    font: var(--ui-strong);
  }
  .what {
    font: var(--tick);
    opacity: 0.8;
  }
  .go {
    margin-top: var(--s3);
    width: 100%;
  }
</style>
