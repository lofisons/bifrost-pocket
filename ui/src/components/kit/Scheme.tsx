// The interface's colour scheme as a setting of this device: lofisounds'
// picker (the modes as keys, every scheme a card in its own colours) in the
// app's words, painting and keeping the choice through lib/scheme.
import { SchemePicker } from "../lofisounds/react/ui";
import type { ChoiceMode } from "../lofisounds/core/schemes";
import { scheme, setScheme } from "../../lib/scheme";
import { tx } from "../../lib/i18n";

const MODES: Record<ChoiceMode, string> = { system: "as the system", light: "light", dark: "dark", amoled: "amoled" };

export default function Scheme() {
  return (
    <div data-pocket="scheme">
      <SchemePicker value={scheme.choice} onValueChange={setScheme} modeLabel={(m) => tx(MODES[m])} modesLabel={tx("light or dark")} schemesLabel={tx("colours")} />
    </div>
  );
}
