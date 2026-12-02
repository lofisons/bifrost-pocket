// What can be done to the loop on screen: its length, and, on demand,
// copy, paste, snap to the grid, clear.
import { useState } from "react";
import { tx } from "../lib/i18n";
import { app, act, pattern, setBars, pasteLoop } from "../lib/app";
import "./LoopTools.css";

export default function LoopTools() {
  const pat = pattern();
  const bars = pat?.bars ?? 1;
  const [more, setMore] = useState(false);
  const copied = app.clip?.track === app.track && app.clip?.slot === app.section;

  return (
    <>
      <span className="group end" data-s="LoopTools">
        <span className="label">bars</span>
        {[1, 2, 4, 8].map((b, i) => (
          <button data-mjolnir="loop-bars" data-at={b} key={i} className="mini" aria-pressed={bars === b} onClick={() => setBars(b)}>
            {b}
          </button>
        ))}
        <button data-mjolnir="loop-tools-more" className="mini" aria-expanded={more} aria-pressed={more} onClick={() => setMore(!more)}>
          loop
        </button>
      </span>
      {more && (
        <span className="group wide from-right" data-s="LoopTools">
          <button data-mjolnir="loop-copy" className="mini" disabled={!pat} aria-pressed={copied} onClick={() => (app.clip = { track: app.track, slot: app.section })}>
            {copied ? tx("copied") : tx("copy")}
          </button>
          <button data-mjolnir="loop-paste" className="mini" disabled={!app.clip || copied} onClick={pasteLoop}>
            {tx("paste")}
          </button>
          <button data-mjolnir="loop-snap" className="mini" disabled={!pat} onClick={() => act({ type: "quantize", track: app.track, slot: app.section })}>
            {tx("snap")}
          </button>
          {!!pat?.automation.length && (
            <button data-mjolnir="loop-forget-moves" className="mini" onClick={() => act({ type: "clear_automation", track: app.track, slot: app.section, param: null })}>
              {tx("forget knob moves")}
            </button>
          )}
          <button data-mjolnir="loop-clear" className="mini" disabled={!pat} onClick={() => act({ type: "delete_pattern", track: app.track, slot: app.section })}>
            {tx("clear")}
          </button>
        </span>
      )}
    </>
  );
}
