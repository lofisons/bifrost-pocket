// The punch strip: eight effects over the whole mix, each one sounding
// only while its key is held (a finger, or the number keys).
import { useCallback, useEffect, useReducer, useRef } from "react";
import { learnable } from "../lib/controllers/index";
import { app, punch } from "../lib/app";
import { capture } from "../lib/api";
import { cx } from "../lib/dom";
import "./Punch.css";
import { Button } from "./kit/Button";

const NAMES: Record<string, string> = {
  loop: "loop",
  stutter: "stutter",
  tape: "tape",
  lpf: "low",
  hpf: "high",
  crush: "crush",
  dub: "dub",
  freeze: "freeze",
};

export default function Punch() {
  const keys = app.info?.catalog.punch ?? [];
  const held = useRef<Record<string, boolean>>({});
  const [, redraw] = useReducer((x: number) => x + 1, 0);

  function down(e: React.PointerEvent, k: string) {
    capture(e.nativeEvent);
    hold(k, true);
  }
  function hold(k: string, on: boolean) {
    if (!!held.current[k] === on) return;
    held.current[k] = on;
    redraw();
    punch(k, on);
  }
  function keydown(e: KeyboardEvent) {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || !e.shiftKey) return;
    if ((e.target as HTMLElement).tagName === "INPUT") return;
    const i = "12345678".indexOf(e.code.replace("Digit", ""));
    if (e.code.startsWith("Digit") && i >= 0 && keys[i]) {
      e.preventDefault();
      e.stopPropagation();
      hold(keys[i], true);
    }
  }
  function keyup(e: KeyboardEvent) {
    const i = "12345678".indexOf(e.code.replace("Digit", ""));
    if (e.code.startsWith("Digit") && i >= 0 && keys[i]) hold(keys[i], false);
    // letting go of shift lets go of everything
    if (e.key === "Shift") for (const k of keys) hold(k, false);
  }
  const handlers = useRef({ keydown, keyup });
  handlers.current = { keydown, keyup };
  useEffect(() => {
    const kd = (e: KeyboardEvent) => handlers.current.keydown(e);
    const ku = (e: KeyboardEvent) => handlers.current.keyup(e);
    addEventListener("keydown", kd, true);
    addEventListener("keyup", ku);
    return () => {
      removeEventListener("keydown", kd, true);
      removeEventListener("keyup", ku);
    };
  }, []);
  // nothing stays held when the strip goes away
  useEffect(
    () => () => {
      for (const k of Object.keys(held.current)) if (held.current[k]) punch(k, false);
    },
    [],
  );

  // use:learnable on each key
  const learn = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    const h = learnable(node);
    return () => h.destroy();
  }, []);

  return (
    <div className="punch from-right" data-s="Punch" role="group" aria-label="punch effects">
      {keys.map((k, i) => (
        <Button
          key={i}
          ref={learn}
          className={cx("key", { held: held.current[k] })}
          data-mjolnir="punch-key"
          aria-label={`${NAMES[k] ?? k}: hold`}
          onPointerDown={(e) => down(e, k)}
          onPointerUp={() => hold(k, false)}
          onPointerCancel={() => hold(k, false)}
          onContextMenu={(e) => e.preventDefault()}
        >
          <span className="n">{i + 1}</span> {NAMES[k] ?? k}
        </Button>
      ))}
    </div>
  );
}
