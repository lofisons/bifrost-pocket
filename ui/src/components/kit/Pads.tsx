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
  // what the loop hits now, at full strength
  const struck: Record<number, number> = {};
  for (const i of lit ?? []) struck[i] = 1;
  return (
    <LofiPads
      className="pads"
      rootProps={{ "data-pocket": "pads" }}
      pads={app.pads.map((pad, i) => ({ id: i, label: pad.label.toLowerCase(), used: used?.has(pad.pitches[0]), root: pad.root }))}
      selected={numbered ? app.pad : null}
      lit={struck}
      computerKeyboard
      padRef={(_, el) => learn(el)}
      padProps={(pad, i) => ({ "data-pocket": "pad", "data-numbered": numbered ? "" : undefined, "aria-label": `pad ${i + 1}: ${pad.label}` })}
      onStrike={(id, velocity) => {
        const i = Number(id);
        app.pad = i;
        live({ type: "pad_on", track: app.track, pad: i, velocity });
      }}
      onRelease={(id) => live({ type: "pad_off", track: app.track, pad: Number(id) })}
    />
  );
}
