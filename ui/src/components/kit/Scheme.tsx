// The interface's colour scheme as a setting of this device: lofisounds'
// picker (the four lights as keys, under each the schemes printed in it as
// cards in their own colours) in the app's words, painting and keeping the
// choice through lib/scheme. The picture's card asks for a picture; with
// your own chosen, its three colours are swatches under the cards.
import { SchemePicker, Swatch } from "../lofisounds/react/ui";
import { CUSTOM, SCHEMES, type ChoiceMode } from "../lofisounds/core/schemes";
import { scheme, setScheme, setCustom, pickPicture } from "../../lib/scheme";
import { tx } from "../../lib/i18n";
import { Button } from "./Button";

const MODES: Record<ChoiceMode, string> = { system: "as the system", light: "light", dark: "dark", amoled: "amoled" };
const NAMES: Record<string, string> = { picture: "from a picture", custom: "your own" };
const COLOURS = [
  ["paper", "paper"],
  ["ink", "ink"],
  ["accent", "accent"],
] as const;

export default function Scheme() {
  const choice = scheme.choice;
  const custom = choice.custom ?? CUSTOM;
  return (
    <div data-pocket="scheme">
      <SchemePicker
        value={choice}
        onValueChange={setScheme}
        modeLabel={(m) => tx(MODES[m])}
        modesLabel={tx("light or dark")}
        schemesLabel={tx("colours")}
        nameLabel={(n) => SCHEMES[n]?.label ?? tx(NAMES[n] ?? n)}
        onPickPicture={() => void pickPicture()}
      />
      {choice.scheme === "custom" && (
        <div className="own" data-pocket="scheme-own">
          {COLOURS.map(([key, word]) => (
            <span key={key} className="colour">
              <Swatch label={tx(word)} value={custom[key]} onValueCommit={(hex) => setCustom({ ...custom, [key]: hex })} />
              <span className="label">{tx(word)}</span>
            </span>
          ))}
        </div>
      )}
      {choice.scheme === "picture" && (
        <div className="own">
          <Button data-pocket="scheme-picture" onClick={() => void pickPicture()}>
            {tx("another picture")}
          </Button>
        </div>
      )}
    </div>
  );
}
