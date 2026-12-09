import { useEffect, useState } from "react";
import { tx, lang, setLang } from "../lib/i18n";
// The first time Bifrost Pocket opens: two ways in, and nothing else to read.
import { app, playRow } from "../lib/app";
import StyleCards from "./StyleCards";
import "./Welcome.css";
import { ButtonGroup, Display } from "./lofisounds/react/ui";
import { Button } from "./kit/Button";
import Sheet from "./kit/Sheet";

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
    <Sheet name="welcome" label="bifrost pocket" part="Welcome" onClose={() => (app.welcome = false)}>
        <div className="name">pocket</div>
        {/* the welcome's one loud word, printed off register */}
        <Display as="p" misprint className="say">
          {tx("An instrument for sketching beats.")}
        </Display>
        {styles ? (
          <StyleCards ondone={() => (app.welcome = false)} />
        ) : (
          <div className="ways">
            <div className="way">
              <Button variant="primary" data-pocket="welcome-start" disabled={busy} onClick={() => setStyles(true)}>
                {tx("start a beat")}
              </Button>
              <span className="what">{tx("pick a style and hear it at once, or start empty")}</span>
            </div>
            <div className="way">
              <Button data-pocket="welcome-listen" disabled={busy} onClick={listen}>
                {tx("listen first")}
              </Button>
              <span className="what">{tx("a finished piece, to hear what it does and take apart")}</span>
            </div>
          </div>
        )}
        <div className="foot">
          <span className="label">{tx("language")}</span>
          <ButtonGroup aria-label={tx("language")}>
            <Button size="sm" data-pocket="lang-en" className="mini" aria-pressed={lang.code === "en"} onClick={() => setLang("en")}>
              english
            </Button>
            <Button size="sm" data-pocket="lang-es" className="mini" aria-pressed={lang.code === "es"} onClick={() => setLang("es")}>
              español
            </Button>
          </ButtonGroup>
        </div>
    </Sheet>
  );
}
