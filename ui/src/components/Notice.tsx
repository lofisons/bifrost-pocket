// What an opened song has that Bifrost Pocket keeps and does not play: one sheet,
// once per opening, a line each, and where to hear them.
import { app } from "../lib/app";
import type { Thing } from "../lib/api";
import { tx, lang } from "../lib/i18n";
import Sheet from "./kit/Sheet";
import "./Notice.css";
import { DialogHeader, DialogTitle } from "./lofisounds/react/ui";
import { Button } from "./kit/Button";

/** One thing, said in the language on screen. */
export function line(t: Thing, es: boolean): string {
  const on = (en: string, sp: string) => (t.on ? (es ? `${sp} en ${t.on}` : `${en} on ${t.on}`) : es ? `${sp} en la canción` : `${en} on the song`);
  switch (t.what) {
    case "plugin":
      return on("a plugin", "un plugin");
    case "effect":
      return on("an effect", "un efecto");
    case "takes":
      return on("takes", "tomas");
    case "stretched":
      return on("a stretched recording", "una grabación estirada");
    case "sidechain":
      return on("a sidechain", "un sidechain");
    case "automation":
      return on("automation", "automatización");
    case "bus":
      return es ? `un bus: ${t.on}` : `a bus: ${t.on}`;
    case "tracks":
      return es ? `${t.on}: más de 16 pistas` : `${t.on}: more than 16 tracks`;
    case "long":
      return es ? `${t.on}: más grabación de la que suena en este aparato` : `${t.on}: more recordings than this device plays`;
    case "missing":
      return es ? `${t.on}: su grabación no está en el archivo` : `${t.on}: its recording is not in the file`;
    default:
      return `${t.what}: ${t.on}`;
  }
}

export default function Notice() {
  const notice = app.notice;
  if (!notice) return null;
  const es = lang.code === "es";
  const n = notice.things.length;
  const close = () => (app.notice = null);
  const head = es
    ? `esta canción tiene ${n} ${n === 1 ? "cosa" : "cosas"} que bifrost pocket no toca:`
    : `this song has ${n} ${n === 1 ? "thing" : "things"} bifrost pocket can't play:`;
  return (
    <Sheet name="notice" label={tx("what does not play")} part="Notice" onClose={close}>
      <DialogHeader className="top">
        <DialogTitle className="title">{tx("what does not play")}</DialogTitle>
        <Button data-pocket="notice-close" onClick={close}>
          {tx("close")}
        </Button>
      </DialogHeader>
      {notice.newer && <p className="newer">{tx(notice.newer)}</p>}
      {n > 0 && (
        <>
          <p className="head">{head}</p>
          <ul className="things">
            {notice.things.map((t, i) => (
              <li key={i} className="thing" data-pocket="notice-thing" data-what={t.what}>
                {line(t, es)}
              </li>
            ))}
          </ul>
          <p className="end">{tx("they are still in the file → open it in Bifrost to hear them")}</p>
        </>
      )}
    </Sheet>
  );
}
