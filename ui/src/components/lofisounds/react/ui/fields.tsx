// Fields: its word engraved above, help under it, an error in its own words
// beside the one red light. Input, textarea and select are the UI SDK's,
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

/** The select's trigger: the chosen value and a chevron. */
export function SelectTrigger({ children, ...props }: ComponentProps<typeof UiSelectTrigger> & { children?: ReactNode }) {
  return (
    <UiSelectTrigger {...props}>
      {children ?? <SelectValue />}
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d={ICONS.expand} />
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
