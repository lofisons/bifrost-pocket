// lofisounds' step lanes: one lane of steps per sound, its name to play it,
// a step lit where it is written, every beat's first step marked, the
// playhead's step outlined. A touch writes or clears a step; a long press or
// a right click on a lit step picks it (its detail is the app's) without
// clearing it; Enter or space toggles the focused step.
import { useRef } from "react";

export type StepLanesProps = {
  lanes: { name: string; steps: ReadonlySet<number>; picked?: boolean }[];
  /** Steps shown in each lane. */
  steps?: number;
  stepsPerBeat?: number;
  /** The step being played, or −1. */
  playhead?: number;
  isPicked?: (lane: number, step: number) => boolean;
  label?: string;
  onToggle: (lane: number, step: number) => void;
  onPick?: (lane: number, step: number) => void;
  onLaneDown?: (lane: number) => void;
  onLaneUp?: (lane: number) => void;
  /** What the app hangs on the part as a whole (its name for it). */
  rootProps?: Record<string, string | undefined>;
  className?: string;
  children?: React.ReactNode;
};

export function StepLanes({ lanes, steps = 16, stepsPerBeat = 4, playhead = -1, isPicked = () => false, label = "steps", onToggle, onPick, onLaneDown, onLaneUp, rootProps, className, children }: StepLanesProps) {
  const pressing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const picked = useRef(false);
  const cancel = () => {
    if (pressing.current) clearTimeout(pressing.current);
    pressing.current = null;
  };
  return (
    <div {...rootProps} className={className ? `lofi-steps ${className}` : "lofi-steps"} role="group" aria-label={label} style={{ "--steps": steps } as React.CSSProperties}>
      {lanes.map((lane, l) => (
        <div className="lane" key={l}>
          <button
            type="button"
            className="who"
            aria-pressed={!!lane.picked}
            aria-label={`${lane.name}: play`}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture?.(e.pointerId);
              onLaneDown?.(l);
            }}
            onPointerUp={() => onLaneUp?.(l)}
            onPointerCancel={() => onLaneUp?.(l)}
            onContextMenu={(e) => e.preventDefault()}
          >
            {lane.name}
          </button>
          {Array.from({ length: steps }, (_, i) => {
            const on = lane.steps.has(i);
            return (
              <button
                key={i}
                type="button"
                data-slot="step"
                data-beat={i % stepsPerBeat === 0 ? "" : undefined}
                data-head={playhead === i ? "" : undefined}
                data-picked={isPicked(l, i) ? "" : undefined}
                aria-pressed={on}
                aria-label={`${lane.name}, step ${i + 1}`}
                onPointerDown={(e) => {
                  // the right button asks about a step; it never writes one
                  if (e.pointerType === "mouse" && e.button !== 0) return void (picked.current = true);
                  picked.current = false;
                  if (!on) return;
                  pressing.current = setTimeout(() => {
                    picked.current = true;
                    onPick?.(l, i);
                  }, 320);
                }}
                onPointerUp={() => {
                  cancel();
                  if (!picked.current) onToggle(l, i);
                }}
                onPointerLeave={cancel}
                onContextMenu={(e) => {
                  e.preventDefault();
                  if (on) onPick?.(l, i);
                }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" && e.key !== " ") return;
                  e.preventDefault();
                  onToggle(l, i);
                }}
              />
            );
          })}
        </div>
      ))}
      {children}
    </div>
  );
}
