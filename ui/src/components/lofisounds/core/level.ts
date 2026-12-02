// A live level, outside any framework's reactivity: an engine pushes, a
// meter paints. The same contract as audio/ui's MeterSource, read in dB.
export type LevelSource = {
  /** The level now, in dB (−60 and below is nothing). */
  getSnapshot: () => { levels: readonly number[] };
  subscribe: (listener: () => void) => () => void;
};
