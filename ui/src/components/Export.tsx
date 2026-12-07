import { useEffect, useState } from "react";
import { tx } from "../lib/i18n";
// The export sheet: what to bounce, and into which files.
import { app, exportAudio, type ExportChoice } from "../lib/app";
import Sheet from "./kit/Sheet";
import Setting from "./kit/Setting";
import "./Export.css";
import { Choice, DialogHeader, DialogTitle, Radio, RadioGroup } from "./lofisounds/react/ui";
import { Button } from "./kit/Button";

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
        <DialogHeader className="top">
          <DialogTitle className="title">{tx("export")}</DialogTitle>
          <Button data-mjolnir="export-close" onClick={() => (app.exporting = false)}>{tx("close")}</Button>
        </DialogHeader>
        <div className="line">
          <span className="label">{tx("what")}</span>
          <RadioGroup className="choices" aria-label={tx("what")} value={choice.scope} onValueChange={(scope) => scope && change({ scope: scope as typeof choice.scope })}>
            <Choice>
              <Radio data-mjolnir="export-song" value="song" disabled={!hasSong} />
              <span>{tx("the timeline")}</span>
            </Choice>
            <Choice>
              <Radio data-mjolnir="export-row" value="row" />
              <span>
                {tx("row")} {row} {tx("as a loop")}
              </span>
            </Choice>
          </RadioGroup>
        </div>
        <div className="line">
          <span className="label">{tx("as")}</span>
          <Setting kind="checkbox" name="export-mix" on={choice.mix} onChange={(mix) => change({ mix })}>
            {tx("the mix")}
          </Setting>
          <Setting kind="checkbox" name="export-stems" on={choice.stems} onChange={(stems) => change({ stems })}>
            {tx("one file per track")}
          </Setting>
          <Setting kind="checkbox" name="export-midi" on={choice.midi} onChange={(midi) => change({ midi })}>
            midi
          </Setting>
        </div>
        <div className="line end">
          <span className="note" role="status">
            {app.busy ? tx("rendering") : tx(app.note) || "24-bit wav, 44.1 kHz"}
          </span>
          <Button data-mjolnir="export-go" disabled={!!app.busy || !(choice.mix || choice.stems || choice.midi)} onClick={() => exportAudio(choice)}>
            {app.busy ? tx("rendering") : tx("export")}
          </Button>
        </div>
    </Sheet>
  );
}
