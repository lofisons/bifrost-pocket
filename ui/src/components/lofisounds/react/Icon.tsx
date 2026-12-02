// An icon by what it does: Remix's line icons on the 24 grid (and lofisounds'
// own tuning fork and metronome), in currentColor.
import { ICONS, TUNING_FORK, type IconName } from "../core/icons";

export type IconProps = { name: IconName; size?: number; label?: string };

export function Icon({ name, size = 16, label }: IconProps) {
  const d = name === "tuner" ? TUNING_FORK : ICONS[name];
  return (
    <svg className="lofi-icon" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <path d={d} />
    </svg>
  );
}
