// Bifrost Pocket's gain reduction: lofisounds' line from the right, named for hints
// and tests. It reads the engine's status every frame and never re-renders.
import { Reduction as LofiReduction } from "../lofisounds/react/Reduction";

export type ReductionProps = {
  /** Its `data-pocket` name. */
  name: string;
  /** The reduction now, dB (0 or less). */
  read: () => number;
  label: string;
};

export default function Reduction({ name, read, label }: ReductionProps) {
  return <LofiReduction read={read} label={label} rootProps={{ "data-pocket": name }} />;
}
