import { useEffect, useState } from "react";
import { tx, lang, setLang } from "../lib/i18n";
// The first time Mjolnir opens: two ways in, and nothing else to read.
import { app, playRow } from "../lib/app";
import StyleCards from "./StyleCards";
import "./Welcome.css";

export default function Welcome() {
  const [styles, setStyles] = useState(false);

  const busy = false;
  // asked once
  useEffect(() => {
    try {
      localStorage.setItem("mjolnir.welcomed", "1");
    } catch {
      /* private window */
    }
  }, []);
  async function listen() {
    app.welcome = false;
    // the finished piece is already open: let it be heard
    await playRow(2);
  }

  return (
    <div className="veil" data-s="Welcome">
      <div className="sheet" role="dialog" aria-modal="true" aria-label="mjolnir">
        <div className="name">mjolnir</div>
        <p className="say">{tx("An instrument for sketching beats.")}</p>
        {styles ? (
          <StyleCards ondone={() => (app.welcome = false)} />
        ) : (
          <div className="ways">
            <button className="way primary" data-mjolnir="welcome-start" disabled={busy} onClick={() => setStyles(true)}>
              <span className="do">{tx("start a beat")}</span>
              <span className="what">{tx("pick a style and hear it at once, or start empty")}</span>
            </button>
            <button data-mjolnir="welcome-listen" className="way" disabled={busy} onClick={listen}>
              <span className="do">{tx("listen first")}</span>
              <span className="what">{tx("a finished piece, to hear what it does and take apart")}</span>
            </button>
          </div>
        )}
        <div className="foot">
          <span className="label">{tx("language")}</span>
          <button data-mjolnir="lang-en" className="mini" aria-pressed={lang.code === "en"} onClick={() => setLang("en")}>
            english
          </button>
          <button data-mjolnir="lang-es" className="mini" aria-pressed={lang.code === "es"} onClick={() => setLang("es")}>
            español
          </button>
        </div>
      </div>
    </div>
  );
}
