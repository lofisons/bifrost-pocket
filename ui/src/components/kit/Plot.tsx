// Bifrost Pocket's plot: lofisounds' EQ curve, named for hints and tests. The part
// carries its `data-pocket` name, each band's square that name and `-band`.
// One gesture is one step of undo: `onstart` at its first change, `onend`
// when it is let go.
import { Plot as LofiPlot, type PlotDetail } from "../lofisounds/react/Plot";
import type { PlotBand, PlotCuts } from "../lofisounds/core/geometry";
import { tx } from "../../lib/i18n";

export type { PlotBand, PlotDetail };

export type PlotProps = {
  /** Its `data-pocket` name. */
  name: string;
  bands: readonly PlotBand[];
  cuts?: PlotCuts;
  label: string;
  /** What each band is called. */
  names?: readonly string[];
  height?: number;
  disabled?: boolean;
  onstart?: (index: number) => void;
  onchange: (bands: PlotBand[], detail: PlotDetail) => void;
  onend?: (bands: PlotBand[], detail: PlotDetail) => void;
};

export default function Plot({ name, onstart, onchange, onend, ...rest }: PlotProps) {
  return (
    <LofiPlot
      {...rest}
      words={{ band: tx("band"), q: "Q" }}
      rootProps={{ "data-pocket": name }}
      handleProps={() => ({ "data-pocket": `${name}-band` })}
      onGestureStart={onstart}
      onValueChange={onchange}
      onValueCommitted={onend}
    />
  );
}
