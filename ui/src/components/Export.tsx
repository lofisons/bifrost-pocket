import { useEffect, useState } from "react";
import { tx } from "../lib/i18n";
// The export sheet: what to bounce, and into which files.
import { app, exportAudio, type ExportChoice } from "../lib/app";
import Sheet from "./ui/Sheet";
import Toggle from "./ui/Toggle";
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
    <Sheet name="export" label={tx("export")} part="Export" onClose={() => (app.exporting = false)}>
        <div className="top">
          <span className="title">{tx("export")}</span>
          <button data-mjolnir="export-close" onClick={() => (app.exporting = false)}>{tx("close")}</button>
        </div>
        <div className="line">
          <span className="label">{tx("what")}</span>
          <button data-mjolnir="export-song" aria-pressed={choice.scope === "song"} disabled={!hasSong} onClick={() => change({ scope: "song" })}>
            {tx("the timeline")}
          </button>
          <button data-mjolnir="export-row" aria-pressed={choice.scope === "row"} onClick={() => change({ scope: "row" })}>
            {tx("row")} {row} {tx("as a loop")}
          </button>
        </div>
        <div className="line">
          <span className="label">{tx("as")}</span>
          <Toggle name="export-mix" pressed={choice.mix} onPressed={(mix) => change({ mix })}>
            {tx("the mix")}
          </Toggle>
          <Toggle name="export-stems" pressed={choice.stems} onPressed={(stems) => change({ stems })}>
            {tx("one file per track")}
          </Toggle>
          <Toggle name="export-midi" pressed={choice.midi} onPressed={(midi) => change({ midi })}>
            midi
          </Toggle>
        </div>
        <div className="line end">
          <span className="note" role="status">
            {app.busy ? tx("rendering") : tx(app.note) || "24-bit wav, 44.1 kHz"}
          </span>
          <button data-mjolnir="export-go" disabled={!!app.busy || !(choice.mix || choice.stems || choice.midi)} onClick={() => exportAudio(choice)}>
            {app.busy ? tx("rendering") : tx("export")}
          </button>
        </div>
    </Sheet>
  );
}
