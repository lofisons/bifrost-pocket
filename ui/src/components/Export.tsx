import { useEffect, useState } from "react";
import { tx } from "../lib/i18n";
// The export sheet: what to bounce, and into which files.
import { app, exportAudio, type ExportChoice } from "../lib/app";
import "./Export.css";

export default function Export() {
  const hasSong = (app.project?.song.clips.length ?? 0) > 0;
  const [choice, setChoice] = useState<ExportChoice>({ scope: "song", mix: true, stems: false, midi: false });
  const change = (c: Partial<ExportChoice>) => setChoice((o) => ({ ...o, ...c }));
  useEffect(() => {
    if (!hasSong) setChoice((o) => (o.scope === "row" ? o : { ...o, scope: "row" }));
  }, [hasSong]);
  const row = (app.project?.scenes[app.section]?.name ?? "").toLowerCase();

  return (
    <div className="veil" data-s="Export" role="presentation" onClick={() => (app.exporting = false)}>
      <div className="sheet" role="dialog" aria-label="export" tabIndex={-1} onClick={(e) => e.stopPropagation()} onKeyDown={() => {}}>
        <div className="top">
          <span className="title">{tx("export")}</span>
          <button onClick={() => (app.exporting = false)}>{tx("close")}</button>
        </div>
        <div className="line">
          <span className="label">{tx("what")}</span>
          <button aria-pressed={choice.scope === "song"} disabled={!hasSong} onClick={() => change({ scope: "song" })}>
            {tx("the timeline")}
          </button>
          <button aria-pressed={choice.scope === "row"} onClick={() => change({ scope: "row" })}>
            {tx("row")} {row} {tx("as a loop")}
          </button>
        </div>
        <div className="line">
          <span className="label">{tx("as")}</span>
          <button aria-pressed={choice.mix} onClick={() => change({ mix: !choice.mix })}>
            {tx("the mix")}
          </button>
          <button aria-pressed={choice.stems} onClick={() => change({ stems: !choice.stems })}>
            {tx("one file per track")}
          </button>
          <button aria-pressed={choice.midi} onClick={() => change({ midi: !choice.midi })}>
            midi
          </button>
        </div>
        <div className="line end">
          <span className="note" role="status">
            {app.busy ? tx("rendering") : tx(app.note) || "24-bit wav, 44.1 kHz"}
          </span>
          <button disabled={!!app.busy || !(choice.mix || choice.stems || choice.midi)} onClick={() => exportAudio(choice)}>
            {app.busy ? tx("rendering") : tx("export")}
          </button>
        </div>
      </div>
    </div>
  );
}
