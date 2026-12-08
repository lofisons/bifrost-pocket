// Bifrost Pocket's keys: lofisounds' keys, two octaves from the track's own, the
// notes of the track's key marked, played into the track in hand.
import { app, live, track } from "../../lib/app";
import { scalePitches } from "../../lib/api";
import { Keys as LofiKeys } from "../lofisounds/react/Keys";

export default function Keys() {
  const t = track();
  const scale = t?.scale ?? app.project?.scale ?? { root: 0, kind: "minor" };
  const low = ((t?.octave ?? 4) + 1) * 12;
  const inKey = new Set(scalePitches(scale, 0, 127));
  return (
    <div className="keys" data-pocket="keys" style={{ height: "100%" }}>
      <LofiKeys
        low={low}
        octaves={2}
        inKey={(p) => inKey.has(p)}
        root={scale.root}
        computerKeys
        onNoteOn={(pitch, velocity) => live({ type: "note_on", track: app.track, pitch, velocity })}
        onNoteOff={(pitch) => live({ type: "note_off", track: app.track, pitch })}
      />
    </div>
  );
}
