// One of a few (a fade's length, an instrument's tuning): lofisounds' select,
// its list Mjolnir's menu. The part's name is on the trigger; each item is
// named `<name>-item` and says which it is.
import { Select, SelectContent, SelectItem, SelectTrigger } from "../lofisounds/react/ui";

export type ChooseProps = {
  /** Its `data-mjolnir` name. */
  name: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  size?: "sm" | "default";
};

export default function Choose({ name, label, value, options, onChange, size = "default" }: ChooseProps) {
  return (
    <Select value={value} onValueChange={(v: string | null) => v != null && onChange(v)}>
      <SelectTrigger data-mjolnir={name} data-size={size} aria-label={label} />
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} data-mjolnir={`${name}-item`} data-value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
