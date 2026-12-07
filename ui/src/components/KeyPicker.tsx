// The set's key: a root and a scale. The roll, the pads and the chords all
// follow it, so it is worth having within reach.
import { app, act, refreshPads } from "../lib/app";
import { NOTE_NAMES } from "../lib/api";
import "./KeyPicker.css";
import { Button } from "./kit/Button";

export default function KeyPicker() {
  const scale = app.project?.scale ?? { root: 0, kind: "minor" };
  const kinds = app.info?.catalog.scales ?? [];
  async function set(root: number, kind: string) {
    await act({ type: "set_scale", root, kind, track: null });
    await refreshPads();
  }

  return (
    <div className="key" data-s="KeyPicker">
      <div className="roots" role="group" aria-label="root">
        {NOTE_NAMES.map((n, i) => (
          <Button data-mjolnir="key-root" data-at={i} key={i} aria-pressed={scale.root === i} onClick={() => set(i, scale.kind)}>
            {n}
          </Button>
        ))}
      </div>
      <div className="kinds" role="group" aria-label="scale">
        {kinds.map((k, i) => (
          <Button data-mjolnir="key-kind" data-at={k.id} key={i} aria-pressed={scale.kind === k.id} onClick={() => set(scale.root, k.id)}>
            {k.label.toLowerCase()}
          </Button>
        ))}
      </div>
    </div>
  );
}
