// A key that stays down (mute, solo, loop, follow, the fx key): lofisounds'
// toggle, with the part's name on it.
import { Toggle as LofiToggle } from "../lofisounds/react/ui";

export type ToggleProps = {
  /** Its `data-mjolnir` name. */
  name: string;
  pressed: boolean;
  onPressed: (pressed: boolean) => void;
  disabled?: boolean;
  className?: string;
  title?: string;
  size?: "sm" | "default" | "lg";
  "aria-label"?: string;
  children?: React.ReactNode;
};

export default function Toggle({ name, pressed, onPressed, children, ...rest }: ToggleProps) {
  return (
    <LofiToggle data-mjolnir={name} pressed={pressed} onPressedChange={(p: boolean) => void onPressed(p)} {...rest}>
      {children}
    </LofiToggle>
  );
}
