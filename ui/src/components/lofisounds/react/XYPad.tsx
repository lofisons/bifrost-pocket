// lofisounds' xy pad: two settings as one gesture (a sound's first two
// knobs). A ground outlined in ink, two hairlines of ink through the point
// from edge to edge, the quarter below and left of it printed with dots (how
// much of each setting there is), and the one handle (a square outlined in
// ink on the ground, solid ink in the hand, a 44 px target). Under it each axis names its setting and its value. The
// behaviour is the headless breakpoint envelope's with one point free on the
// whole pad (drag, arrows on both axes, shift for fine, a screen reader's
// value); a press elsewhere on the pad brings the point there. Controlled,
// as the knob is: one drag is one gesture, so one step of undo.
import { useRef, type PointerEvent } from "react";
import { xyAt, xyPad } from "../core/geometry";
import { Envelope as E } from "../primitives/envelope/react";
import type { Breakpoint, EnvelopePublicState } from "../primitives/envelope/core";

export type XYValue = { x: number; y: number };

export type XYPadProps = {
  /** Each setting as a share (0..1) of its travel: `x` across from the left, `y` up from the bottom. */
  value: XYValue;
  label: string;
  /** What each axis sets, in a person's words: "brightness", "body". */
  xLabel: string;
  yLabel: string;
  /** A setting's value in its unit, for the axes and a screen reader: "62". */
  format?: (axis: "x" | "y", share: number) => string;
  disabled?: boolean;
  /** Once a gesture, before its first change: a step of undo. */
  onGestureStart?: () => void;
  onValueChange: (value: XYValue) => void;
  onValueCommitted?: (value: XYValue) => void;
  className?: string;
};

export function XYPad({ value, label, xLabel, yLabel, format, disabled = false, onGestureStart = () => {}, onValueChange, onValueCommitted = () => {}, className }: XYPadProps) {
  const moving = useRef(false);
  const graph = useRef<HTMLDivElement>(null);
  const show = (axis: "x" | "y", share: number) => (format ? format(axis, share) : String(Math.round(share * 100)));
  const read = (pts: Breakpoint[]): XYValue => ({ x: pts[0]?.x ?? 0, y: pts[0]?.y ?? 0 });
  const at = xyPad(value.x, value.y);

  // a press on the pad, not on the point: the point comes there, one step
  const jump = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0 || (e.target as HTMLElement).closest('[data-slot="envelope-point"]')) return;
    const box = graph.current?.getBoundingClientRect();
    if (!box) return;
    const next = xyAt(e.clientX - box.left, e.clientY - box.top, box.width, box.height);
    onGestureStart();
    onValueChange(next);
    onValueCommitted(next);
  };

  return (
    <div className={className ? `lofi-xy ${className}` : "lofi-xy"} data-slot="xy-frame" data-disabled={disabled ? "" : undefined}>
      <div className="pad" ref={graph} data-slot="xy-pad" onPointerDown={jump}>
        <E.Root
          value={[{ x: at.x, y: at.y }]}
          minPoints={1}
          maxPoints={1}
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
          {({ value: pts }: EnvelopePublicState) => {
            const now = xyPad(pts[0]?.x ?? at.x, pts[0]?.y ?? at.y);
            return (
              <>
                {/* the graph the point is dragged over (the primitive measures it) */}
                <E.Graph data-slot="envelope-graph">
                  <span data-slot="xy-fill" aria-hidden="true" style={{ width: `${now.fill.width}%`, height: `${now.fill.height}%` }} />
                  <svg className="lines" data-slot="xy-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                    <line data-slot="xy-centre" x1={now.centre} y1={0} x2={now.centre} y2={100} />
                    <line data-slot="xy-centre" x1={0} y1={now.centre} x2={100} y2={now.centre} />
                    <line data-slot="xy-cross" x1={now.cross.across} y1={0} x2={now.cross.across} y2={100} />
                    <line data-slot="xy-cross" x1={0} y1={now.cross.down} x2={100} y2={now.cross.down} />
                  </svg>
                </E.Graph>
                <E.Point index={0} aria-label={`${xLabel} and ${yLabel}`} getAriaValueText={() => `${xLabel} ${show("x", now.x)}, ${yLabel} ${show("y", now.y)}`} />
              </>
            );
          }}
        </E.Root>
      </div>
      <div className="axes" data-slot="xy-axes">
        <span data-slot="xy-x">
          {xLabel} <b>{show("x", at.x)}</b> →
        </span>
        <span data-slot="xy-y">
          ↑ {yLabel} <b>{show("y", at.y)}</b>
        </span>
      </div>
    </div>
  );
}
