// lofisounds' envelope: the shape of a sound over time, drawn and dragged.
// A frame outlined in ink with a grid of hairlines, the shape as a 2 px line
// of ink (the thing's own colour when it has one) over a flat fill (peach, or
// that colour), and one handle per stage (a square outlined in ink on the
// ground, solid ink in the hand, a 44 px target): the attack's peak across,
// the hold's end across, the decay's end across and the sustain up and down,
// the plateau's end the sustain up and down, the release across from the
// plateau. Each handle says only its own stage. Under the frame, every
// stage's reading: its letter and its value ("A 12 ms"). The behaviour is the headless breakpoint envelope's (drag,
// arrows, shift for fine), on the UI SDK. Controlled, as the knob is.
import { useRef } from "react";
import { envelopePoints, envelopeStages, type Stages } from "../core/geometry";
import { Envelope as E } from "../primitives/envelope/react";
import type { Breakpoint } from "../primitives/envelope/core";

export type { Stages } from "../core/geometry";

type Stage = keyof Stages;

export type EnvelopeProps = {
  /** Each stage as a share (0..1) of its travel; the sustain is a level. Leave out `hold` for an ADSR. */
  value: Stages;
  label: string;
  /** A stage's value in its unit, for its handle's label and a screen reader: "12 ms". */
  format?: (stage: Stage, share: number) => string;
  disabled?: boolean;
  /** Once a gesture, before its first change: a step of undo. */
  onGestureStart?: () => void;
  onValueChange: (value: Stages) => void;
  onValueCommitted?: (value: Stages) => void;
  className?: string;
};

const READ: Stage[] = ["attack", "decay", "sustain", "release"];
const READ_HELD: Stage[] = ["attack", "hold", "decay", "sustain", "release"];
const NAMES: Record<Stage, string> = { attack: "attack", hold: "hold", decay: "decay", sustain: "sustain", release: "release" };

export function Envelope({ value, label, format, disabled = false, onGestureStart = () => {}, onValueChange, onValueCommitted = () => {}, className }: EnvelopeProps) {
  const points = envelopePoints(value);
  const held = value.hold !== undefined;
  const moving = useRef(false);
  const show = (s: Stage) => (format ? format(s, value[s] ?? 0) : `${Math.round((value[s] ?? 0) * 100)} %`);
  // which point is whose handle: the start has none; the plateau's end is the sustain's own
  const handles: { index: number; stages: Stage[] }[] = held
    ? [
        { index: 1, stages: ["attack"] },
        { index: 2, stages: ["hold"] },
        { index: 3, stages: ["decay", "sustain"] },
        { index: 4, stages: ["sustain"] },
        { index: 5, stages: ["release"] },
      ]
    : [
        { index: 1, stages: ["attack"] },
        { index: 2, stages: ["decay", "sustain"] },
        { index: 3, stages: ["sustain"] },
        { index: 4, stages: ["release"] },
      ];
  const read = (pts: Breakpoint[]) => envelopeStages(pts, value);
  return (
    <div className={className ? `lofi-envelope ${className}` : "lofi-envelope"} data-slot="envelope-frame">
      {/* the frame: its outline and its grid; the shape is drawn inside it, inset so a handle at an end is whole */}
      <div data-slot="envelope-box">
        <E.Root
          value={points}
          minPoints={points.length}
          maxPoints={points.length}
          handles={handles.map((hd) => hd.index)}
          disabled={disabled}
          role="group"
          aria-label={label}
          onValueChange={(pts: Breakpoint[]) => {
            if (!moving.current) {
              moving.current = true;
              onGestureStart();
            }
            onValueChange(read(pts));
          }}
          onValueCommitted={(pts: Breakpoint[]) => {
            moving.current = false;
            onValueCommitted(read(pts));
          }}
        >
          {() => (
            <>
              <E.Graph data-slot="envelope-graph">
                <E.Fill data-slot="envelope-fill" />
                <E.Line data-slot="envelope-line" strokeWidth={2} />
              </E.Graph>
              {handles.map((hd) => (
                <E.Point
                  key={hd.index}
                  index={hd.index}
                  aria-label={hd.stages.map((s) => NAMES[s]).join(" and ")}
                  getAriaValueText={() => hd.stages.map(show).join(", ")}
                  data-stage={hd.stages[0]}
                >
                  <span className="value" aria-hidden="true" data-below={points[hd.index].y > 0.75 ? "" : undefined}>
                    {hd.stages.map(show).join(" · ")}
                  </span>
                </E.Point>
              ))}
            </>
          )}
        </E.Root>
      </div>
      {/* the readings under the frame: a screen reader has them from the handles */}
      <div data-slot="envelope-readings" aria-hidden="true">
        {(held ? READ_HELD : READ).map((st) => (
          <span key={st} data-stage={st}>
            <b>{NAMES[st][0]}</b> {show(st)}
          </span>
        ))}
      </div>
    </div>
  );
}
