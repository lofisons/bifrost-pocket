<script lang="ts">
  // The shelf of ready-made loops: what fits the track first (a kit: beats;
  // an instrument: bass, chords, arps or leads), then by genre and by part,
  // or found by typing. A touch hears one with the track's own sound in the
  // song's key and tempo; keep writes it into the cell as ordinary notes;
  // next tries another like it. Mjolnir's own grooves are first, under
  // essentials.
  import { onDestroy } from "svelte";
  import { app, act, live } from "../lib/app.svelte";
  import { GENRES, findLoops, type MidiLoop } from "../lib/loops/index.ts";
  import { place, type Song } from "../lib/loops/place.ts";
  import { audition, stopAudition } from "../lib/loops/audition.ts";
  import { barTicks } from "../lib/api";
  import { tx } from "../lib/i18n.svelte";

  const cell = $derived(app.shelf!);
  const track = $derived(app.project?.tracks[cell.track]);
  const drums = $derived(track?.kind === "drums");
  const ROLES = ["bass", "chords", "arp", "lead"] as const;
  const PARTS = ["main", "variation", "fill", "intro"];
  let role = $state<string>("chords");
  let genre = $state<string | null>(null);
  let part = $state<string | null>(null);
  let query = $state("");
  let picked = $state<MidiLoop | null>(null);
  // Mjolnir's own grooves, kept on the same shelf
  const grooves = $derived(drums ? (app.info?.catalog.grooves ?? []) : []);

  const song = $derived<Song>({
    beats: app.project?.meter?.beats ?? 4,
    unit: app.project?.meter?.unit ?? 4,
    root: app.project?.scale.root ?? 9,
    scale: app.project?.scale.kind ?? "minor",
    bpm: app.project?.bpm ?? 90,
  });
  const here = $derived(app.chords[cell.slot]);
  const list = $derived.by(() => {
    const found = findLoops({ query, genre: genre ?? undefined, role: drums ? "drums" : role }).filter((l) => !part || l.tags.part === part);
    // chords and bass lines that agree with what the section already plays, first
    if (!here?.length || drums) return found;
    const agrees = (l: MidiLoop) => JSON.stringify(place(l, song).chords) === JSON.stringify(here);
    return [...found.filter(agrees), ...found.filter((l) => !agrees(l))];
  });
  const placed = $derived(picked ? place(picked, song) : null);

  function hear(loop: MidiLoop) {
    picked = loop;
    const p = place(loop, song);
    if (!p.fits) return stopAudition();
    const t = cell.track;
    audition(p.notes, p.bars, barTicks(app.project?.meter), song.bpm, (on, pitch, velocity) => {
      if (drums) live(on ? { type: "pad_on", track: t, pad: pitch - 36, velocity } : { type: "pad_off", track: t, pad: pitch - 36 });
      else live(on ? { type: "note_on", track: t, pitch, velocity } : { type: "note_off", track: t, pitch });
    });
  }
  function next() {
    const i = picked ? list.indexOf(picked) : -1;
    const n = list.slice(i + 1).find((l) => place(l, song).fits) ?? list.find((l) => place(l, song).fits);
    if (n) hear(n);
  }
  async function keep() {
    if (!picked || !placed?.fits) return;
    stopAudition();
    await act({ type: "write_loop", track: cell.track, slot: cell.slot, bars: placed.bars, notes: placed.notes });
    if (placed.chords.length && !drums) app.chords[cell.slot] = placed.chords;
    app.shelf = null;
  }
  async function groove(id: string) {
    stopAudition();
    await act({ type: "load_groove", track: cell.track, slot: cell.slot, groove: id });
    app.shelf = null;
  }
  onDestroy(stopAudition);
</script>

<div class="shelf" data-mjolnir="loop-shelf" role="dialog" aria-label={tx("start from a loop")}>
  <header>
    <span class="title">{tx("start from a loop")} · {track?.name.toLowerCase()}</span>
    <button class="plain" data-mjolnir="loop-shelf-close" aria-label={tx("close")} onclick={() => (app.shelf = null)}>×</button>
  </header>
  <input data-mjolnir="loop-search" type="text" placeholder={tx("find: lo-fi, four on the floor, blues…")} bind:value={query} />
  <div class="chips" role="group" aria-label="genre">
    <button class="chip" aria-pressed={genre === null} onclick={() => (genre = null)}>{tx("all")}</button>
    {#each GENRES as g}<button class="chip" data-mjolnir="loop-genre" aria-pressed={genre === g} onclick={() => (genre = genre === g ? null : g)}>{g}</button>{/each}
  </div>
  <div class="chips" role="group" aria-label={drums ? "part" : "role"}>
    {#if drums}
      {#each PARTS as p}<button class="chip" aria-pressed={part === p} onclick={() => (part = part === p ? null : p)}>{tx(p)}</button>{/each}
    {:else}
      {#each ROLES as r}<button class="chip" data-mjolnir="loop-role" aria-pressed={role === r} onclick={() => (role = r)}>{tx(r)}</button>{/each}
    {/if}
  </div>
  <ul class="list">
    {#if drums && !query && (!genre || genre === "essentials") && !part}
      {#each grooves.filter((g) => g.kind !== "hats") as g}
        <li><button class="item" data-mjolnir="loop-item" onclick={() => groove(g.id)}><span>{g.label.toLowerCase()}</span><span class="label">essentials · mjolnir</span></button></li>
      {/each}
    {/if}
    {#each list as loop (loop.id)}
      {@const p = place(loop, song)}
      <li>
        <button class="item" data-mjolnir="loop-item" data-loop={loop.id} aria-pressed={picked === loop} disabled={!p.fits} title={p.why} onclick={() => hear(loop)}>
          <span>{loop.name.toLowerCase()}</span>
          <span class="label">{p.fits ? `${loop.tags.genre} · ${loop.tags.part} · ${p.bars} ${p.bars === 1 ? "bar" : "bars"}` : p.why}</span>
        </button>
      </li>
    {/each}
  </ul>
  <footer>
    <span class="label said">{placed ? (placed.chords.length ? placed.chords.join(" ") : placed.said) : tx("touch one to hear it")}</span>
    <button data-mjolnir="loop-next" onclick={next}>{tx("next")}</button>
    <button class="primary" data-mjolnir="loop-keep" disabled={!placed?.fits} onclick={keep}>{tx("keep")}</button>
  </footer>
</div>

<style>
  .shelf {
    position: absolute;
    inset: 0;
    z-index: 20;
    display: grid;
    grid-template-rows: auto auto auto auto minmax(0, 1fr) auto;
    gap: var(--s2);
    padding: var(--s3) var(--s4);
    background: var(--ground);
  }
  header,
  footer {
    display: flex;
    align-items: center;
    gap: var(--s2);
  }
  .title {
    flex: 1;
    font: var(--ui-strong);
  }
  input {
    width: 100%;
  }
  .chips {
    display: flex;
    gap: var(--s1);
    overflow-x: auto;
    scrollbar-width: none;
  }
  .chip {
    flex: none;
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    border-top: 1px solid var(--line);
  }
  .item {
    width: 100%;
    height: auto;
    min-height: var(--row);
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--s3);
    border: 0;
    border-bottom: 1px solid var(--line);
    padding: var(--s2) 0;
    text-align: left;
    white-space: normal;
  }
  .item[aria-pressed="true"] {
    background: var(--selected);
    color: inherit;
  }
  .said {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
