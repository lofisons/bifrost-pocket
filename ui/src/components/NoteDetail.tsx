// The note that is picked: how hard it is played, how often it sounds, how
// many times it strikes.
import { useEffect, useReducer, useRef } from "react";
import { tx } from "../lib/i18n";
import Knob from "./kit/Knob";
import { app, act, pattern } from "../lib/app";
import { noteName, type Note } from "../lib/api";
import { cx } from "../lib/dom";
import "./NoteDetail.css";
import { Button } from "./kit/Button";

export default function NoteDetail({ named = true, inline = false }: { named?: boolean; inline?: boolean }) {
  const note = pattern()?.notes.find((n) => n.start === app.pick?.start && n.pitch === app.pick?.pitch) ?? null;

  // what the knobs show while they turn; committed when let go
  const draft = useRef<Note | null>(null);
  const [, redraw] = useReducer((x: number) => x + 1, 0);
  const shown = draft.current ?? note;

  function turn(patch: Partial<Note>) {
    if (!note) return;
    draft.current = { ...(draft.current ?? note), ...patch };
    redraw();
  }
  async function commit() {
    if (!note || !draft.current) return;
    const next = draft.current;
    draft.current = null;
    redraw();
    await act({ type: "move_note", track: app.track, slot: app.section, start: note.start, pitch: note.pitch, note: next });
  }
  async function remove() {
    if (!note) return;
    await act({ type: "remove_note", track: app.track, slot: app.section, start: note.start, pitch: note.pitch });
    app.pick = null;
  }
  function key(e: KeyboardEvent) {
    if ((e.target as HTMLElement).tagName === "INPUT" || !note) return;
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      void remove();
    }
  }
  const onKey = useRef(key);
  onKey.current = key;
  useEffect(() => {
    const k = (e: KeyboardEvent) => onKey.current(e);
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []);

  if (!shown) return null;
  return (
    <div className={cx("detail", { inline, "from-right": !inline })} data-s="NoteDetail" data-mjolnir="note-detail">
      {named && <span className="what">{noteName(shown.pitch).toLowerCase()}</span>}
      <Knob size={28} value={shown.velocity} name="step-level" label={tx("level")} reset={0.8} onchange={(v) => turn({ velocity: Math.max(0.05, v) })} onend={commit} />
      <Knob
        size={28}
        value={(shown.chance ?? 100) / 100}
        name="step-chance" label={tx("chance")}
        reset={1}
        format={(v) => `${Math.max(5, Math.round(v * 20) * 5)} %`}
        onchange={(v) => turn({ chance: Math.max(5, Math.round(v * 20) * 5) })}
        onend={commit}
      />
      <Knob
        size={28}
        value={((shown.repeat ?? 1) - 1) / 3}
        name="step-repeat" label={tx("repeat")}
        reset={0}
        format={(v) => `× ${1 + Math.round(v * 3)}`}
        onchange={(v) => turn({ repeat: 1 + Math.round(v * 3) })}
        onend={commit}
      />
      <span className="grow"></span>
      <Button data-mjolnir="note-remove" onClick={remove}>{tx("remove")}</Button>
      <Button variant="ghost" data-mjolnir="note-done" className="plain" aria-label="done" onClick={() => (app.pick = null)}>
        ×
      </Button>
    </div>
  );
}
