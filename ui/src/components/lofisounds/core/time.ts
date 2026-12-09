// A position in time, outside any framework's reactivity: the app's clock
// pushes, the transport paints. The same shape as a level's source, in seconds.
export type TimeSource = {
  /** Where the song is now, in seconds. */
  getSnapshot: () => number;
  subscribe: (listener: () => void) => () => void;
};
