// Bifrost Pocket's waveform: lofisounds' recording to cut, named for hints and
// tests. The part carries its `data-pocket` name, each handle that name and
// `-handle` (which one says `data-handle`). Places are shares of the sound
// (0..1) here and seconds in the part. One gesture is one step of undo:
// `onstart` at its first change, `onend` when it is let go. Shift held while
// a handle moves says `free` (off the zero crossings).
import { useRef } from "react";
import { Waveform as LofiWaveform } from "../lofisounds/react/Waveform";
import { lang, tx } from "../../lib/i18n";

export type WaveHandle = "start" | "loop" | "end";
export type WaveValue = { start: number; end: number; loop: number | null };
export type WaveDetail = { handle: WaveHandle; free: boolean };

export type WaveformProps = {
  /** Its `data-pocket` name. */
  name: string;
  peaks: ArrayLike<number>;
  seconds: number;
  start: number;
  end: number;
  loop?: number | null;
  hits?: readonly number[];
  label: string;
  title?: string;
  height?: number;
  disabled?: boolean;
  onstart?: (handle: WaveHandle) => void;
  onchange: (value: WaveValue, detail: WaveDetail) => void;
  onend?: (value: WaveValue, detail: WaveDetail) => void;
};

// shift, held while a handle moves
let shift = false;
if (typeof window !== "undefined") {
  const held = (e: KeyboardEvent) => (shift = e.shiftKey);
  addEventListener("keydown", held, true);
  addEventListener("keyup", held, true);
  addEventListener("blur", () => (shift = false));
}

const unit = (v: number) => Math.min(1, Math.max(0, v));

export default function Waveform({ name, title, peaks, seconds, start, end, loop = null, hits = [], label, height, disabled, onstart, onchange, onend }: WaveformProps) {
  const began = useRef(false);
  // "start" is a verb elsewhere (empezar); here it is a place
  const words = { start: lang.code === "es" ? "inicio" : "start", end: tx("end"), loop: tx("loop"), hits: tx("hits") };
  const s = Math.max(1e-6, seconds);
  const value: WaveValue = { start, end, loop };
  const moved = (id: string, at: number): WaveValue => ({ ...value, [id]: unit(at / s) });
  const handles: { id: WaveHandle; at: number; label: string; kind?: "edge" | "loop" }[] = disabled
    ? []
    : [
        { id: "start", at: start * s, label: words.start },
        ...(loop !== null ? [{ id: "loop" as const, at: loop * s, label: words.loop, kind: "loop" as const }] : []),
        { id: "end", at: end * s, label: words.end },
      ];
  const time = (share: number) => `${(share * s).toFixed(3)} s`;
  return (
    <LofiWaveform
      data-pocket={name}
      label={label}
      peaks={Array.from(peaks)}
      seconds={s}
      from={start * s}
      to={end * s}
      loop={loop !== null ? [loop * s, end * s] : null}
      hits={hits.map((h, i) => ({ at: h * s, label: `${words.hits} ${i + 1}` }))}
      handles={handles}
      handleProps={() => ({ "data-pocket": `${name}-handle` })}
      style={height ? { minHeight: height } : undefined}
      readings={{
        tl: title,
        tr: hits.length ? (
          <>
            <span className="legend">{words.hits}</span> {hits.length}
          </>
        ) : undefined,
        bl: disabled ? undefined : (
          <>
            <span className="legend">{words.start}</span> {time(start)}
          </>
        ),
        br: disabled ? undefined : (
          <>
            <span className="legend">{words.end}</span> {time(end)}
          </>
        ),
      }}
      onHandleMove={(id, at) => {
        if (at === null) return;
        if (!began.current) {
          began.current = true;
          onstart?.(id as WaveHandle);
        }
        onchange(moved(id, at), { handle: id as WaveHandle, free: shift });
      }}
      onHandleChange={(id, at) => {
        if (!began.current) onstart?.(id as WaveHandle);
        began.current = false;
        onend?.(moved(id, at), { handle: id as WaveHandle, free: shift });
      }}
    />
  );
}
