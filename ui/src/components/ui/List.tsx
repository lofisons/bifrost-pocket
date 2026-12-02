// A list to pick one from (the sounds on a shelf): ui-sdk's listbox. One tab
// stop, the arrows between items, typing to find one, Enter or a touch to
// pick it. Each item is named `<name>-item` and says which it is.
import { Listbox, ListboxItem } from "@ui-sdk/react/listbox";
import "./List.css";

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
    <Listbox
      className={className ? `list ${className}` : "list"}
      data-mjolnir={name}
      aria-label={label}
      value={value}
      activation="manual"
      onValueChange={(v: string | null) => v != null && onPick(v)}
    >
      {items.map((it) => (
        <ListboxItem key={it.value} value={it.value} data-mjolnir={`${name}-item`} data-value={it.value}>
          {it.label}
        </ListboxItem>
      ))}
    </Listbox>
  );
}
