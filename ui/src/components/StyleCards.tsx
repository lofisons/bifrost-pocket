// Start a beat: empty first, then a card per style. Touching a card makes
// the set and plays its beat at once; another card replaces it.
import { useState } from "react";
import { STYLES, type Style } from "../lib/styles.ts";
import { app, newSet, startStyle } from "../lib/app";
import { lang, tx } from "../lib/i18n";
import "./StyleCards.css";
import { Button } from "./kit/Button";

export default function StyleCards({ ondone }: { ondone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);

  async function pick(s: Style | null) {
    setBusy(true);
    try {
      if (s) await startStyle(s);
      else {
        await newSet();
        app.style = null;
      }
      setChosen(s?.id ?? "empty");
      if (!s) ondone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="cards" data-mjolnir="style-cards" role="group" aria-label={tx("start a beat")} data-s="StyleCards">
        <Button className="card" data-mjolnir="style-card" data-style="empty" disabled={busy} onClick={() => pick(null)}>
          <span className="do">{tx("empty")}</span>
          <span className="what">{tx("drums, a bass, an air and a piano, ready")}</span>
        </Button>
        {STYLES.map((s, k) => (
          <Button key={k} className="card" data-mjolnir="style-card" data-style={s.id} aria-pressed={chosen === s.id} disabled={busy} onClick={() => pick(s)}>
            <span className="do">{lang.code === "es" ? s.es : s.en}</span>
            <span className="what">{s.bpm} bpm</span>
          </Button>
        ))}
      </div>
      {chosen && chosen !== "empty" && (
        <Button variant="primary" className="primary go" data-mjolnir="style-start" onClick={ondone} data-s="StyleCards">
          {tx("start")}
        </Button>
      )}
    </>
  );
}
