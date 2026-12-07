// The shelf of ready-made loops: what fits the track first (a kit: beats;
// an instrument: bass, chords, arps or leads), then by genre and by part,
// or found by typing. A touch hears one with the track's own sound in the
// song's key and tempo; keep writes it into the cell as ordinary notes;
// next tries another like it. Mjolnir's own grooves are first, under
// essentials.
import { useEffect, useMemo, useState } from "react";
import { app, act, live } from "../lib/app";
import { GENRES, findLoops, type MidiLoop } from "../lib/loops/index.ts";
import { place, type Song } from "../lib/loops/place.ts";
import { audition, stopAudition } from "../lib/loops/audition.ts";
import { barTicks } from "../lib/api";
import { tx } from "../lib/i18n";
import "./LoopShelf.css";
import { Card, CardHeader, CardTitle, Input } from "./lofisounds/react/ui";
import { Button } from "./kit/Button";

const ROLES = ["bass", "chords", "arp", "lead"] as const;
const PARTS = ["main", "variation", "fill", "intro"];

export default function LoopShelf() {
  const cell = app.shelf!;
  const track = app.project?.tracks[cell.track];
  const drums = track?.kind === "drums";
  const [role, setRole] = useState<string>("chords");
  const [genre, setGenre] = useState<string | null>(null);
  const [part, setPart] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<MidiLoop | null>(null);
  // Mjolnir's own grooves, kept on the same shelf
  const grooves = drums ? (app.info?.catalog.grooves ?? []) : [];

  const beats = app.project?.meter?.beats ?? 4;
  const unit = app.project?.meter?.unit ?? 4;
  const root = app.project?.scale.root ?? 9;
  const scale = app.project?.scale.kind ?? "minor";
  const bpm = app.project?.bpm ?? 90;
  const song = useMemo<Song>(() => ({ beats, unit, root, scale, bpm }), [beats, unit, root, scale, bpm]);
  const here = app.chords[cell.slot];
  const hereKey = JSON.stringify(here ?? null);
  // the whole tree draws on every change: the shelf only sorts again when what it reads has changed
  const list = useMemo(() => {
    const found = findLoops({ query, genre: genre ?? undefined, role: drums ? "drums" : role }).filter((l) => !part || l.tags.part === part);
    // chords and bass lines that agree with what the section already plays, first
    if (!here?.length || drums) return found;
    const agrees = (l: MidiLoop) => JSON.stringify(place(l, song).chords) === JSON.stringify(here);
    return [...found.filter(agrees), ...found.filter((l) => !agrees(l))];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, genre, drums, role, part, hereKey, song]);
  const rows = useMemo(() => list.map((loop) => ({ loop, p: place(loop, song) })), [list, song]);
  const placed = useMemo(() => (picked ? place(picked, song) : null), [picked, song]);

  function hear(loop: MidiLoop) {
    setPicked(loop);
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
  useEffect(() => stopAudition, []);

  return (
    <Card className="shelf" data-mjolnir="loop-shelf" role="region" aria-label={tx("start from a loop")} data-s="LoopShelf">
      <CardHeader>
        <CardTitle className="title">
          {tx("start from a loop")} · {track?.name.toLowerCase()}
        </CardTitle>
        <Button variant="ghost" className="plain" data-mjolnir="loop-shelf-close" aria-label={tx("close")} onClick={() => (app.shelf = null)}>
          ×
        </Button>
      </CardHeader>
      <Input data-mjolnir="loop-search" type="text" placeholder={tx("find: lo-fi, four on the floor, blues…")} value={query} onChange={(e) => setQuery(e.currentTarget.value)} />
      <div className="chips" role="group" aria-label="genre">
        <Button data-mjolnir="loop-genre-all" className="chip" aria-pressed={genre === null} onClick={() => setGenre(null)}>
          {tx("all")}
        </Button>
        {GENRES.map((g, k) => (
          <Button key={k} className="chip" data-mjolnir="loop-genre" aria-pressed={genre === g} onClick={() => setGenre(genre === g ? null : g)}>
            {g}
          </Button>
        ))}
      </div>
      <div className="chips" role="group" aria-label={drums ? "part" : "role"}>
        {drums
          ? PARTS.map((p, k) => (
              <Button data-mjolnir="loop-part" data-at={p} key={k} className="chip" aria-pressed={part === p} onClick={() => setPart(part === p ? null : p)}>
                {tx(p)}
              </Button>
            ))
          : ROLES.map((r, k) => (
              <Button key={k} className="chip" data-mjolnir="loop-role" aria-pressed={role === r} onClick={() => setRole(r)}>
                {tx(r)}
              </Button>
            ))}
      </div>
      <ul className="list">
        {drums &&
          !query &&
          (!genre || genre === "essentials") &&
          !part &&
          grooves
            .filter((g) => g.kind !== "hats")
            .map((g, k) => (
              <li key={`g${k}`}>
                <Button className="item" data-mjolnir="loop-item" onClick={() => groove(g.id)}>
                  <span>{g.label.toLowerCase()}</span>
                  <span className="label">essentials · mjolnir</span>
                </Button>
              </li>
            ))}
        {rows.map(({ loop, p }) => (
          <li key={loop.id}>
            <Button className="item" data-mjolnir="loop-item" data-loop={loop.id} aria-pressed={picked === loop} disabled={!p.fits} title={p.why} onClick={() => hear(loop)}>
              <span>{loop.name.toLowerCase()}</span>
              <span className="label">{p.fits ? `${loop.tags.genre} · ${loop.tags.part} · ${p.bars} ${p.bars === 1 ? "bar" : "bars"}` : p.why}</span>
            </Button>
          </li>
        ))}
      </ul>
      <footer>
        <span className="label said" data-mjolnir="loop-said">{placed ? (placed.chords.length ? placed.chords.join(" ") : placed.said) : tx("touch one to hear it")}</span>
        <Button data-mjolnir="loop-next" onClick={next}>
          {tx("next")}
        </Button>
        <Button variant="primary" className="primary" data-mjolnir="loop-keep" disabled={!placed?.fits} onClick={keep}>
          {tx("keep")}
        </Button>
      </footer>
    </Card>
  );
}
