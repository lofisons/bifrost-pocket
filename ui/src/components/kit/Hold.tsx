// A key that is on while it is held (compare): lofisounds' toggle, lit while
// on. Held with the mouse or the keys (Space, Enter), it is on until let go.
// Under a finger a long press latches it, so the phone can be put down; the
// next touch lets it go.
import { useRef } from "react";
import { Toggle as LofiToggle } from "../lofisounds/react/ui";
import { latch, type Press } from "../../lib/latch";

export type HoldProps = {
  /** Its `data-mjolnir` name. */
  name: string;
  on: boolean;
  onHeld: (on: boolean) => void;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
  children?: React.ReactNode;
};

export default function Hold({ name, on, onHeld, disabled, children, ...rest }: HoldProps) {
  const press = useRef<Press | null>(null);
  const set = (next: boolean) => next !== on && onHeld(next);
  function down(e: React.PointerEvent<HTMLButtonElement>) {
    if (disabled || e.button > 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const p = latch.down(on, e.pointerType === "mouse" ? "mouse" : "touch", e.timeStamp);
    press.current = p;
    set(p.on);
  }
  function up(e: React.PointerEvent<HTMLButtonElement>) {
    const p = press.current;
    press.current = null;
    if (p) set(latch.up(p, e.timeStamp));
  }
  function key(e: React.KeyboardEvent<HTMLButtonElement>, isDown: boolean) {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    if (disabled || (isDown && e.repeat)) return;
    set(isDown);
  }
  return (
    <LofiToggle
      data-mjolnir={name}
      pressed={on}
      // the press is the pointer's and the keys' own: a click changes nothing
      onPressedChange={() => {}}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={up}
      onContextMenu={(e: React.MouseEvent) => e.preventDefault()}
      onKeyDown={(e: React.KeyboardEvent<HTMLButtonElement>) => key(e, true)}
      onKeyUp={(e: React.KeyboardEvent<HTMLButtonElement>) => key(e, false)}
      disabled={disabled}
      {...rest}
    >
      {children}
    </LofiToggle>
  );
}
