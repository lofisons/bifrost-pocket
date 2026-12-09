// The fader's parts for React, on the UI SDK (`@ui-sdk/react`).
import { createParts } from "@ui-sdk/react/primitive";
import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { editableReadout, typedNumber as typedNumberOf, fader, type FaderPublicState } from "../core";

/** Which element each part is. */
const parts = createParts(fader, {
  control: "div",
  indicator: "div",
  input: "input",
  label: "div",
  mark: "div",
  root: "div",
  thumb: "div",
  track: "div",
  value: "output",
});

/** The thumb, with the native input that carries the fader's name inside it. */
function Thumb({
  "aria-label": label,
  children,
  getAriaValueText,
  ...rest
}: Omit<ComponentProps<typeof parts.Thumb>, "aria-label" | "children"> & {
  "aria-label"?: string;
  children?: (state: FaderPublicState) => ReactNode;
  getAriaValueText?: (formatted: string, value: number, index: number) => string;
}) {
  return (
    <parts.Thumb {...(rest as ComponentProps<typeof parts.Thumb>)}>
      {(state: FaderPublicState) => (
        <>
          {children?.(state)}
          <parts.Input aria-label={label} getAriaValueText={getAriaValueText} />
        </>
      )}
    </parts.Thumb>
  );
}

/** The value; `editable` lets you type it: a double click on the readout, or Enter or F2 while it has focus. */
function Value({
  children,
  editable = false,
  parse,
  ...rest
}: Omit<ComponentProps<typeof parts.Value>, "children"> & { children?: (state: FaderPublicState) => ReactNode; editable?: boolean; parse?: (text: string) => number | null }) {
  const el = useRef<HTMLOutputElement>(null);
  // the latest parse, without laying the field again when it changes
  const read = useRef(parse);
  read.current = parse;
  useEffect(() => (editable && el.current ? editableReadout(el.current, "fader", (t) => (read.current ? read.current(t) : typedNumberOf(t))) : undefined), [editable]);
  return (
    <parts.Value {...(rest as ComponentProps<typeof parts.Value>)} ref={el}>
      {(state: FaderPublicState) => (children ? children(state) : state.formatted)}
    </parts.Value>
  );
}

export const Fader = {
  Control: parts.Control,
  Indicator: parts.Indicator,
  Label: parts.Label,
  Mark: parts.Mark,
  Root: parts.Root,
  Thumb,
  Track: parts.Track,
  Value,
};
