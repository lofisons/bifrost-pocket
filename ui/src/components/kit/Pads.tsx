// Bifrost Pocket's pads: lofisounds' pads over the track's sixteen (a kit's sounds,
// or the notes and chords of an instrument in its key), played into the
// track in hand, each one learnable by a controller.
import { learnable } from "../../lib/controllers/index";
import { app, live } from "../../lib/app";
import { Pads as LofiPads } from "../lofisounds/react/Pads";

// learnable on each pad: attached once per element, let go when it goes
const learnt = new WeakMap<HTMLElement, { destroy(): void }>();
let attached: HTMLElement[] = [];
function learn(node: HTMLElement | null) {
  attached = attached.filter((n) => {
    if (n.isConnected) return true;
    learnt.get(n)?.destroy();
    learnt.delete(n);
    return false;
  });
  if (!node || learnt.has(node)) return;
  learnt.set(node, learnable(node));
  attached.push(node);
}

export default function Pads({ used, lit, numbered = true }: { used?: ReadonlySet<number>; lit?: ReadonlySet<number>; numbered?: boolean }) {
  return (
    <LofiPads
      className="pads"
      rootProps={{ "data-pocket": "pads" }}
      pads={app.pads.map((pad) => ({ name: pad.label.toLowerCase(), used: used?.has(pad.pitches[0]), root: pad.root }))}
      picked={numbered ? app.pad : -1}
      lit={lit}
      computerKeys
      padRef={(_, el) => learn(el)}
      padProps={() => ({ "data-pocket": "pad", "data-numbered": numbered ? "" : undefined })}
      onPadOn={(i, velocity) => {
        app.pad = i;
        live({ type: "pad_on", track: app.track, pad: i, velocity });
      }}
      onPadOff={(i) => live({ type: "pad_off", track: app.track, pad: i })}
    />
  );
}
