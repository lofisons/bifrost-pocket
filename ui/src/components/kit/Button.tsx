// lofisounds' key, as Bifrost Pocket presses it: an action that answers later (the
// engine's) never holds the key down. The UI SDK makes a key pending while
// its action's promise runs, and refuses presses meanwhile; here a press is
// always taken (a double click on a loop is two), and the action says what
// it did on the status line instead.
import { Button as LofiButton, type ButtonProps } from "../lofisounds/react/ui";

export type { ButtonProps };

export function Button({ onClick, ...props }: ButtonProps) {
  return <LofiButton {...props} onClick={onClick && ((event, details) => void onClick(event, details))} />;
}
