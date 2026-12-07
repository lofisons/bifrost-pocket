// A setting with its word beside it. One that acts at once is lofisounds'
// switch; one that waits for a key to carry it out (export) is its
// checkbox. The word is part of the target; the part's name is on the box.
import { useId } from "react";
import { Checkbox, Choice, Switch } from "../lofisounds/react/ui";

export type SettingProps = {
  /** Its `data-mjolnir` name. */
  name: string;
  on: boolean;
  onChange: (on: boolean) => void;
  /** `switch`: acts at once · `checkbox`: waits for the key that carries it out. */
  kind?: "switch" | "checkbox";
  disabled?: boolean;
  children: React.ReactNode;
};

export default function Setting({ name, on, onChange, kind = "switch", disabled, children }: SettingProps) {
  const word = useId();
  const box =
    kind === "switch" ? (
      <Switch data-mjolnir={name} aria-labelledby={word} checked={on} disabled={disabled} onCheckedChange={(v: boolean) => void onChange(v)} />
    ) : (
      <Checkbox data-mjolnir={name} aria-labelledby={word} checked={on} disabled={disabled} onCheckedChange={(v) => void onChange(v === true)} />
    );
  return (
    <Choice className="setting">
      {box}
      <span id={word}>{children}</span>
    </Choice>
  );
}
