// Bifrost Pocket's keys: lofisounds' keys, two octaves from the track's own, the
// notes of the track's key marked, played into the track in hand.
import { app, live, track } from "../../lib/app";
import { scalePitches } from "../../lib/api";
import { Keys as LofiKeys } from "../lofisounds/react/Keys";

export default function Keys() {
  const t = track();
  const scale = t?.scale ?? app.project?.scale ?? { root: 0, kind: "minor" };
  const low = ((t?.octave ?? 4) + 1) * 12;
  // the key's notes as steps above its root
  const intervals = [...new Set(scalePitches(scale, 0, 127).map((p) => (((p - scale.root) % 12) + 12) % 12))];
  return (
    <div className="keys" data-pocket="keys" style={{ height: "100%" }}>
      <LofiKeys
        low={low}
        octaves={2}
        scale={{ root: scale.root, intervals }}
        computerKeyboard
        onNoteOn={(pitch, velocity) => live({ type: "note_on", track: app.track, pitch, velocity })}
        onNoteOff={(pitch) => live({ type: "note_off", track: app.track, pitch })}
      />
    </div>
  );
}
