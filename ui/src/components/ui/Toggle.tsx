// A button that stays pressed (mute, solo, the metronome): ui-sdk's toggle,
// with the part's name on it.
import { Toggle as UiToggle } from "@ui-sdk/react/toggle";

export type ToggleProps = {
  /** Its `data-mjolnir` name. */
  name: string;
  pressed: boolean;
  onPressed: (pressed: boolean) => void;
  disabled?: boolean;
  className?: string;
  title?: string;
  "aria-label"?: string;
  children?: React.ReactNode;
};

export default function Toggle({ name, pressed, onPressed, children, ...rest }: ToggleProps) {
  return (
    <UiToggle data-mjolnir={name} pressed={pressed} onPressedChange={(p: boolean) => onPressed(p)} {...rest}>
      {children}
    </UiToggle>
  );
}
