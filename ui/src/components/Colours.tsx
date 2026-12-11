// The colours' sub-menu, over the set face: lofisounds' picker (the lights,
// then the schemes printed in the one chosen, AMOLED among the darks), and
// from it a further one where your own three colours are made. In English,
// as lofisounds prints it; back steps out one level (and the phone's back).
import { DialogHeader, DialogTitle, SchemePicker, CustomSchemeEditor } from "./lofisounds/react/ui";
import Sheet from "./kit/Sheet";
import { Button } from "./kit/Button";
import { scheme, setScheme, schemeBack } from "../lib/scheme";
import "./Colours.css";

export default function Colours() {
  if (!scheme.open) return null;
  const own = scheme.open === "custom";
  return (
    <Sheet name="colours" label={own ? "your own colours" : "colour scheme"} part="Colours" onClose={() => (scheme.open = "")}>
      <DialogHeader className="top">
        <DialogTitle className="title">{own ? "your own" : "colour scheme"}</DialogTitle>
        <Button data-pocket="colours-back" onClick={() => schemeBack()}>
          {own ? "‹ back" : "done"}
        </Button>
      </DialogHeader>
      {own ? (
        <CustomSchemeEditor value={scheme.choice} onValueChange={setScheme} />
      ) : (
        <SchemePicker value={scheme.choice} onValueChange={setScheme} onEditCustom={() => (scheme.open = "custom")} />
      )}
    </Sheet>
  );
}
