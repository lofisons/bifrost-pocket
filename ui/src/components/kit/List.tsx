// A choice of one from many (the sounds on a shelf): lofisounds' keys side by
// side (a toggle group), the chosen one inverted. The arrows move between
// them, Enter or a touch picks one; picking the chosen one again keeps it.
// Each key is named `<name>-item` and says which it is.
import { Toggle, ToggleGroup } from "../lofisounds/react/ui";

export type ListProps = {
  /** Its `data-mjolnir` name. */
  name: string;
  label: string;
  items: { value: string; label: string }[];
  /** The item picked, if any. */
  value: string | null;
  onPick: (value: string) => void;
  className?: string;
};

export default function List({ name, label, items, value, onPick, className }: ListProps) {
  return (
    <ToggleGroup
      className={className ? `list ${className}` : "list"}
      data-mjolnir={name}
      aria-label={label}
      value={value == null ? [] : [value]}
      onValueChange={(v: string[]) => v.length > 0 && onPick(v[v.length - 1])}
    >
      {items.map((it) => (
        <Toggle key={it.value} value={it.value} data-mjolnir={`${name}-item`} data-value={it.value}>
          {it.label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
