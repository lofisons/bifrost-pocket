// *mix it*: one key at the top of the mix face mixes the song for its genre.
// The first time it asks the genre (lo-fi chosen), and the project keeps it;
// the genre key beside it asks again. While it listens, the key fills as it
// goes and the song plays on; the mix it writes is one step of undo.
// *compare* beside them plays the song as it was, without every mix chain,
// as loud as the mix, while it is held.
import { useEffect, useState } from "react";
import { app, compare, mixSong } from "../lib/app";
import { tx } from "../lib/i18n";
import { css } from "../lib/dom";
import { Button } from "./kit/Button";
import Hold from "./kit/Hold";
import Sheet from "./kit/Sheet";
import List from "./kit/List";
import { DialogHeader, DialogTitle } from "./lofisounds/react/ui";
import "./MixIt.css";

export default function MixIt() {
  const p = app.project;
  const genres = app.info?.catalog.genres ?? [];
  const kept = p?.mix_genre ?? null;
  const [asking, setAsking] = useState(false);
  const [pick, setPick] = useState<string>(kept ?? "lofi");
  // leaving the mix face lets compare go
  useEffect(() => () => compare(false), []);
  if (!p || genres.length === 0) return null;
  const name = (id: string) => tx(genres.find((g) => g.id === id)?.name ?? id);
  const busy = app.mixing !== null;
  // there is something to compare with once a mix chain is on the song
  const mixed = [...(p.master_effects ?? []), ...p.tracks.flatMap((t) => t.effects ?? [])].some((e) => e.kind === "mix_chain");

  function ask() {
    setPick(kept ?? "lofi");
    setAsking(true);
  }
  function go(genre: string) {
    setAsking(false);
    void mixSong(genre);
  }

  return (
    <div className="mixit" data-s="MixIt">
      <Button
        data-mjolnir="mix-it"
        className="go"
        aria-busy={busy}
        disabled={busy}
        style={css(`--done: ${app.mixing ?? 0}`)}
        onClick={() => (kept ? go(kept) : ask())}
      >
        <span className="fill" aria-hidden="true"></span>
        <span className="words">{busy ? `${tx("mixing…")} ${Math.round((app.mixing ?? 0) * 100)} %` : tx("mix it")}</span>
      </Button>
      <Button data-mjolnir="mix-genre" className="genre" disabled={busy} aria-haspopup="dialog" aria-label={`${tx("genre")}: ${kept ? name(kept) : tx("not chosen")}`} onClick={ask}>
        {kept ? name(kept) : tx("genre")}
      </Button>
      <Hold name="mix-compare" className="compare" on={app.comparing} onHeld={compare} disabled={busy || !mixed}>
        {tx("compare")}
      </Hold>
      {asking && (
        <Sheet name="mix-genres" label={tx("mix it for which genre?")} part="MixIt" onClose={() => setAsking(false)}>
          <DialogHeader className="top">
            <DialogTitle className="title">{tx("mix it for which genre?")}</DialogTitle>
            <Button data-mjolnir="mix-genres-close" onClick={() => setAsking(false)}>
              {tx("close")}
            </Button>
          </DialogHeader>
          <List name="mix-genre-list" label={tx("genre")} className="genres" items={genres.map((g) => ({ value: g.id, label: name(g.id) }))} value={pick} onPick={setPick} />
          <div className="end">
            <span className="note">
              {tx("aiming")} {genres.find((g) => g.id === pick)?.target_lufs} LUFS
            </span>
            <Button data-mjolnir="mix-genres-go" onClick={() => go(pick)}>
              {tx("mix it")}
            </Button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
