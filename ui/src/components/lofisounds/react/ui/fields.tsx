// Fields: its word a legend above, help under it; an error on the word's line,
// in vermilion, the field outlined in vermilion and hatched (2.0, board 02). Input, textarea and select are the UI SDK's,
// drawn by ui.css.
import type { ComponentProps, ReactNode } from "react";
import { Field as UiField, FieldControl, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@ui-sdk/react/field";
import { Input, InputClear, InputGroup } from "@ui-sdk/react/input";
import { Textarea } from "@ui-sdk/react/textarea";
import { Select, SelectContent, SelectGroup, SelectGroupLabel, SelectItem, SelectItemText, SelectLabel, SelectSeparator, SelectTrigger as UiSelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { ICONS } from "../../core/icons";

export type FieldProps = ComponentProps<typeof UiField> & { orientation?: "vertical" | "horizontal" };

/** A field. Horizontal for a switch or a checkbox with its word beside it. */
export function Field({ orientation = "vertical", ...props }: FieldProps) {
  return <UiField data-orientation={orientation} {...props} />;
}

/** A unit or a key inside a field, engraved: `<InputGroup><Input /><InputAddon>bpm</InputAddon></InputGroup>`. */
export function InputAddon(props: ComponentProps<"span">) {
  return <span data-slot="input-group-addon" {...props} />;
}

/** The select's trigger: its word (`label`, 2.0: a legend inside the field, before what is chosen), the chosen value and an arrow. Open, it is printed in negative. `data-size="lg"` is 40 high. */
export function SelectTrigger({ children, label, ...props }: ComponentProps<typeof UiSelectTrigger> & { children?: ReactNode; label?: ReactNode }) {
  return (
    <UiSelectTrigger {...props}>
      {label ? <span data-slot="label">{label}</span> : null}
      {children ?? <SelectValue />}
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d={ICONS.down} />
      </svg>
    </UiSelectTrigger>
  );
}

export {
  FieldControl,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  Input,
  InputClear,
  InputGroup,
  Textarea,
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectItemText,
  SelectLabel,
  SelectSeparator,
  SelectValue,
};
