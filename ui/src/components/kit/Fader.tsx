// Bifrost Pocket's fader: lofisounds' fader in dB on the engine's own law (gain =
// k × v², v the 0..1 level Bifrost Pocket keeps: 1.4 on a track, 1.5 on the
// master), with unity marked and the meter of what it sets. Named for
// hints, tests and controllers. One gesture is one step of undo.
import { learnable } from "../../lib/controllers/index";
import { useAction } from "../../lib/action";
import { Fader as LofiFader } from "../lofisounds/react/Fader";
import { dbTaper, dbText } from "../lofisounds/core/geometry";
import type { LevelSource } from "../lofisounds/core/level";
import { drawnWhenShownChanges } from "../../lib/memo";
import "./Fader.css";

export type FaderProps = {
  /** 0..1, as the engine keeps it. */
  value: number;
  label: string;
  name?: string;
  /** The gain at the top of the travel. */
  k?: number;
  /** The value in dB at rest beside the travel. */
  showValue?: boolean;
  meter?: LevelSource;
  onchange: (v: number) => void;
  onstart?: () => void;
  onend?: () => void;
};

function Fader({ value, label, name, k = 1.4, showValue = false, meter, onchange, onstart = () => {}, onend = () => {} }: FaderProps) {
  const taper = dbTaper(k);
  const db = taper.scale.from(value);
  const learn = useAction(learnable, undefined);
  return (
    <div className="fader" data-s="kit-Fader" ref={learn} data-pocket={name ?? `fader-${label.replace(/\s+/g, "-")}`} data-value={value.toFixed(3)} data-db={db.toFixed(1)} data-label={label}>
      <LofiFader
        value={db}
        taper={taper}
        defaultValue={0}
        label={label}
        showValue={showValue}
        level={meter}
        format={(d: number) => `${dbText(d)} dB`}
        onGestureStart={onstart}
        onValueChange={(d: number) => onchange(Math.min(1, Math.max(0, d <= taper.min ? 0 : taper.scale.to(d))))}
        onValueCommitted={onend}
      />
    </div>
  );
}

export default drawnWhenShownChanges(Fader);
