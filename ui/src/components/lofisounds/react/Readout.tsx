// lofisounds' readout (LCD): a value in tabular figures, the word engraved
// beside or above it, and what goes with it under it (the time under the
// position). A value that can be set is a button with a dotted underline:
// a touch opens what sets it (the app's). A measurement has no underline.
export type ReadoutProps = {
  /** The engraved word ("bar", "bpm"); `unit` sits after the value instead. It may hold a key of its own (tap the tempo: 1.4). */
  label?: React.ReactNode;
  value: React.ReactNode;
  unit?: string;
  /** What goes with it, smaller (the time under a position). */
  sub?: React.ReactNode;
  /** Settable: a touch calls it. */
  onPress?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  /** Whether what sets it is open. */
  open?: boolean;
  /** How it reads aloud ("tempo: 84 bpm"); the text by default. */
  ariaLabel?: string;
  /** "screen" stands on a screen's corner (13 px); "lcd" is the large one (24 px). */
  size?: "screen" | "lcd";
  /** What the app hangs on it (its name for it). */
  rootProps?: Record<string, string | undefined>;
  className?: string;
};

export function Readout({ label, value, unit, sub, onPress, open, ariaLabel, size = "screen", rootProps, className }: ReadoutProps) {
  const cls = className ? `lofi-readout ${className}` : "lofi-readout";
  const body = (
    <>
      {label != null && label !== "" && <span data-slot="readout-label">{label}</span>}
      <span data-slot="readout-value">{value}</span>
      {unit && <span data-slot="readout-label">{unit}</span>}
      {sub != null && <span data-slot="readout-sub">{sub}</span>}
    </>
  );
  return onPress ? (
    <button {...rootProps} type="button" className={cls} data-slot="readout" data-size={size} data-settable="" aria-label={ariaLabel} aria-expanded={open} onClick={onPress}>
      {body}
    </button>
  ) : (
    <span {...rootProps} className={cls} data-slot="readout" data-size={size} aria-label={ariaLabel} role={ariaLabel ? "group" : undefined}>
      {body}
    </span>
  );
}

/** Readings side by side on one screen (1.4): a top bar's position, tempo, metre and key. Named for a screen reader. */
export function ReadoutGroup({ "aria-label": label, className, ...props }: React.ComponentProps<"div"> & { "aria-label": string }) {
  return <div role="group" aria-label={label} data-slot="readout-group" className={className ? `lofi-readout-group ${className}` : "lofi-readout-group"} {...props} />;
}
