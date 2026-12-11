// The interface's colour scheme on the set face: lofisounds' one line (the
// scheme chosen, a small card with its name and light), which opens the
// colours' sub-menu (components/Colours). As lofisounds prints it: never
// translated.
import { SchemeSummary } from "../lofisounds/react/ui";
import { scheme } from "../../lib/scheme";

export default function Scheme() {
  return (
    <div data-pocket="scheme">
      <SchemeSummary value={scheme.choice} onOpen={() => (scheme.open = "picker")} />
    </div>
  );
}
