<script lang="ts">
  // The tuner: a view of its own over the face. It takes the microphone while
  // it is open (the song stops) and gives it back when it closes. The note,
  // the string and how far off it is, on a ruler of ±50 cents.
  import { onDestroy, onMount } from "svelte";
  import { app, act, engine } from "../lib/app.svelte";
  import { NOTE_NAMES, type Tuning } from "../lib/api";
  import { lang, tx } from "../lib/i18n.svelte";
  import Knob from "./kit/Knob.svelte";

  let tunings = $state<Tuning[]>([]);
  let instrument = $state(0);
  let string = $state<number | null>(null);
  let a4 = $state(440);
  let tone = $state(false);
  let level = $state(0.35);
  let refused = $state("");

  const KEY = "mjolnir.tuner";
  const reading = $derived(app.status?.tuner);
  const heard = $derived(!!reading && reading.hz > 0);
  const strings = $derived(tunings[instrument]?.notes ?? []);
  const inTune = $derived(heard && Math.abs(reading!.cents) <= 5);
  const name = (midi: number) => NOTE_NAMES[midi % 12].replace("#", "♯").toLowerCase();

  function send() {
    void act({ type: "tuner", on: true, instrument, string, a4, tone, level });
    try {
      localStorage.setItem(KEY, JSON.stringify({ instrument, a4, level }));
    } catch {
      /* private window */
    }
  }

  onMount(async () => {
    try {
      const kept = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (kept) ({ instrument, a4, level } = kept);
    } catch {
      /* first time */
    }
    tunings = (await act<Tuning[]>({ type: "tunings" })) ?? [];
    send();
    try {
      await engine.listen();
    } catch {
      refused = tx("the microphone was refused → allow it in the system's settings, then open the tuner again");
    }
  });
  onDestroy(() => {
    engine.stopListening();
    void act({ type: "tuner", on: false });
  });
</script>

<div class="tuner" data-mjolnir="tuner" role="dialog" aria-label="tuner">
  <header>
    <select data-mjolnir="tuner-instrument" aria-label={tx("instrument")} bind:value={instrument} onchange={() => ((string = null), send())}>
      {#each tunings as t, i}<option value={i}>{lang.code === "es" ? t.es : t.en}</option>{/each}
    </select>
    <button class="plain" data-mjolnir="tuner-close" aria-label={tx("close")} onclick={() => (app.tuning = false)}>×</button>
  </header>

  {#if refused}<p class="refused">{refused}</p>{/if}

  <div class="reading" data-mjolnir="tuner-reading" data-in-tune={inTune ? "" : undefined} data-heard={heard ? "" : undefined}>
    <span class="note" data-mjolnir="tuner-note">{heard ? name(reading!.note) : "–"}</span>
    <span class="cents">{heard ? `${reading!.cents > 0 ? "+" : ""}${reading!.cents.toFixed(0)} ct` : tx("play a string")}</span>
    <div class="ruler" aria-hidden="true">
      {#each [-50, -25, 0, 25, 50] as c}<span class="tick" style="left: {50 + c}%"></span>{/each}
      {#if heard}<span class="needle" style="left: {50 + Math.max(-50, Math.min(50, reading!.cents))}%"></span>{/if}
    </div>
    <span class="verdict">{inTune ? tx("in tune") : heard ? (reading!.cents < 0 ? tx("tighten") : tx("loosen")) : ""}</span>
  </div>

  <div class="strings" role="group" aria-label={tx("string")}>
    <button data-mjolnir="tuner-string-auto" aria-pressed={string === null} onclick={() => ((string = null), send())}>auto</button>
    {#each strings as n, i}
      <button data-mjolnir="tuner-string" aria-pressed={string === i || (string === null && heard && reading!.string === i)} onclick={() => ((string = i), send())}
        >{name(n)}</button
      >
    {/each}
  </div>

  <div class="more">
    <label class="a4">A4 <input data-mjolnir="tuner-a4" type="number" min="430" max="450" step="1" bind:value={a4} onchange={send} /> Hz</label>
    <button data-mjolnir="tuner-tone" aria-pressed={tone} onclick={() => ((tone = !tone), send())}>{tx("reference tone")}</button>
    <Knob size={32} name="tuner-tone-level" value={level} label={tx("level")} reset={0.35} onchange={(v) => ((level = v), send())} />
  </div>
</div>

<style>
  .tuner {
    position: absolute;
    inset: 0;
    z-index: 20;
    display: flex;
    flex-direction: column;
    gap: var(--s4);
    padding: var(--s4);
    background: var(--ground);
    overflow: auto;
  }
  header {
    display: flex;
    gap: var(--s2);
    justify-content: space-between;
  }
  select,
  input {
    font: inherit;
    color: inherit;
    background: var(--ground);
    border: 1px solid var(--edge);
    border-radius: 0;
    height: var(--row);
    padding: 0 var(--s2);
    min-width: 0;
  }
  select {
    flex: 1;
    max-width: 360px;
  }
  .a4 input {
    width: 72px;
  }
  .refused {
    color: var(--warn);
    margin: 0;
  }
  .reading {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--s2);
    padding: var(--s4) 0;
  }
  .note {
    font: 600 var(--t-reading) / 1 var(--font-heading);
    min-height: var(--t-reading);
  }
  [data-in-tune] .note,
  [data-in-tune] .verdict {
    color: var(--go);
  }
  .cents,
  .verdict {
    color: var(--soft);
    min-height: 18px;
  }
  .ruler {
    position: relative;
    width: min(100%, 480px);
    height: 32px;
    border-bottom: 1px solid var(--edge);
  }
  .tick {
    position: absolute;
    bottom: 0;
    width: 1px;
    height: 12px;
    background: var(--edge);
  }
  .tick:nth-child(3) {
    height: 24px;
    background: var(--ink);
  }
  .needle {
    position: absolute;
    bottom: 0;
    width: 3px;
    height: 32px;
    margin-left: -1px;
    background: var(--ink);
  }
  [data-in-tune] .needle {
    background: var(--go);
  }
  .strings,
  .more {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    justify-content: center;
    align-items: center;
  }
  .strings button {
    min-width: 48px;
  }
</style>
