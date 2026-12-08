import { useEffect, useState } from "react";
import { tx } from "../lib/i18n";
// The export sheet: what to bounce (the song, this section as a loop, one file
// per track, MIDI, the project file) and how (a WAV of 16 or 24 bits). It opens
// on the choices made last time, says how far the bounce is, and stops it.
import { app, cancelExport, exportAudio, hasSong, lastExport, rowNow, type ExportChoice, type ExportWhat } from "../lib/app";
import Sheet from "./kit/Sheet";
import "./Export.css";
import { Choice, DialogHeader, DialogTitle, Radio, RadioGroup } from "./lofisounds/react/ui";
import { Button } from "./kit/Button";

export default function Export() {
  const filled = hasSong(app.project);
  const [choice, setChoice] = useState<ExportChoice>(lastExport);
  const change = (c: Partial<ExportChoice>) => setChoice((o) => ({ ...o, ...c }));
  const needsSong = (what: ExportWhat) => what === "song" || what === "stems" || what === "midi";
  useEffect(() => {
    if (!filled && needsSong(choice.what)) change({ what: "row" });
  }, [filled, choice.what]);
  const row = (app.project?.scenes[rowNow()]?.name ?? "").toLowerCase();
  const wav = choice.what !== "midi" && choice.what !== "project";
  const busy = !!app.busy;
  const progress = app.exportProgress;
  const whats: [ExportWhat, string][] = [
    ["song", tx("the song")],
    ["row", `${tx("row")} ${row} ${tx("as a loop")}`],
    ["stems", tx("one file per track")],
    ["midi", "midi"],
    ["project", tx("the project as .lf")],
  ];

  return (
    <Sheet name="export" label={tx("export")} part="Export" onClose={() => !busy && (app.exporting = false)}>
      <DialogHeader className="top">
        <DialogTitle className="title">{tx("export")}</DialogTitle>
        <Button data-mjolnir="export-close" disabled={busy} onClick={() => (app.exporting = false)}>
          {tx("close")}
        </Button>
      </DialogHeader>
      <div className="line">
        <span className="label">{tx("what")}</span>
        <RadioGroup className="choices" aria-label={tx("what")} value={choice.what} onValueChange={(what) => what && change({ what: what as ExportWhat })}>
          {whats.map(([what, words]) => (
            <Choice key={what}>
              <Radio data-mjolnir={`export-${what}`} value={what} disabled={busy || (needsSong(what) && !filled)} />
              <span>{words}</span>
            </Choice>
          ))}
        </RadioGroup>
      </div>
      <div className="line">
        <span className="label">{tx("how")}</span>
        <RadioGroup className="choices" aria-label={tx("how")} value={String(choice.bits)} onValueChange={(bits) => bits && change({ bits: bits === "16" ? 16 : 24 })}>
          <Choice>
            <Radio data-mjolnir="export-16" value="16" disabled={busy || !wav} />
            <span>{tx("16-bit wav")}</span>
          </Choice>
          <Choice>
            <Radio data-mjolnir="export-24" value="24" disabled={busy || !wav} />
            <span>{tx("24-bit wav")}</span>
          </Choice>
        </RadioGroup>
      </div>
      <div className="line end">
        <span className="note" role="status" data-mjolnir="export-note">
          {busy ? `${tx("rendering")} ${Math.round((progress ?? 0) * 100)} %` : tx(app.note) || (wav ? `${choice.bits}-bit wav, 44.1 kHz` : "")}
        </span>
        {busy ? (
          <Button data-mjolnir="export-cancel" onClick={cancelExport}>
            {tx("cancel")}
          </Button>
        ) : (
          <Button data-mjolnir="export-go" onClick={() => exportAudio(choice)}>
            {tx("export")}
          </Button>
        )}
      </div>
      {busy && <div className="bar" data-mjolnir="export-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((progress ?? 0) * 100)} style={{ "--done": progress ?? 0 } as React.CSSProperties} />}
    </Sheet>
  );
}
