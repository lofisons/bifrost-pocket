// Bifrost Pocket's waveform: lofisounds' recording to cut, named for hints and
// tests. The part carries its `data-pocket` name, each handle that name
// and `-handle` (which one says `data-handle`). One gesture is one step of
// undo: `onstart` at its first change, `onend` when it is let go.
import { Waveform as LofiWaveform, type WaveDetail, type WaveHandle, type WaveValue } from "../lofisounds/react/Waveform";
import { lang, tx } from "../../lib/i18n";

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

export default function Waveform({ name, title, onstart, onchange, onend, ...rest }: WaveformProps) {
  return (
    <LofiWaveform
      {...rest}
      name={title}
      // "start" is a verb elsewhere (empezar); here it is a place
      words={{ start: lang.code === "es" ? "inicio" : "start", end: tx("end"), loop: tx("loop"), seconds: "s", hits: tx("hits") }}
      rootProps={{ "data-pocket": name }}
      handleProps={() => ({ "data-pocket": `${name}-handle` })}
      onGestureStart={onstart}
      onValueChange={onchange}
      onValueCommitted={onend}
    />
  );
}
