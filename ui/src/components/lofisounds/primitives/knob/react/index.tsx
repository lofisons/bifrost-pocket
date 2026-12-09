// The knob's parts for React, on the UI SDK (`@ui-sdk/react`): the same
// primitive as every other adapter, its slots rendered as elements.
import { createParts } from "@ui-sdk/react/primitive";
import { createContext, useContext, useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { DEFAULT_ARC_STROKE_WIDTH, editableReadout, typedNumber as typedNumberOf, knob, type KnobPrimitiveOptions, type KnobPublicState } from "../core";

/** Which element each part is. */
const parts = createParts(knob, {
  control: "div",
  indicator: "svg",
  input: "input",
  label: "div",
  mark: "div",
  root: "div",
  thumb: "div",
  track: "svg",
  value: "output",
});

/** What a provider gives every knob below it. UI SDK has no such thing. */
type Defaults = Pick<KnobPrimitiveOptions, "dragMode">;
const DefaultsContext = createContext<Defaults>({});

function Provider({ children, dragMode }: Defaults & { children: ReactNode }) {
  return <DefaultsContext.Provider value={{ dragMode }}>{children}</DefaultsContext.Provider>;
}

type RootProps = ComponentProps<typeof parts.Root>;
function Root(props: RootProps) {
  const defaults = useContext(DefaultsContext);
  return <parts.Root {...props} dragMode={props.dragMode ?? defaults.dragMode} />;
}

function Arc({ d, strokeWidth }: { d: string | null; strokeWidth: number }) {
  return d ? <path d={d} fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth={strokeWidth} /> : null;
}

type ArcPartProps<P> = Omit<P, "children" | "strokeWidth"> & { strokeWidth?: number };
function Indicator({ strokeWidth, ...rest }: ArcPartProps<ComponentProps<typeof parts.Indicator>>) {
  return (
    <parts.Indicator {...(rest as ComponentProps<typeof parts.Indicator>)} strokeWidth={strokeWidth}>
      {(state: { arc: string | null }) => <Arc d={state.arc} strokeWidth={strokeWidth ?? DEFAULT_ARC_STROKE_WIDTH} />}
    </parts.Indicator>
  );
}
function Track({ strokeWidth, ...rest }: ArcPartProps<ComponentProps<typeof parts.Track>>) {
  return (
    <parts.Track {...(rest as ComponentProps<typeof parts.Track>)} strokeWidth={strokeWidth}>
      {(state: { arc: string | null }) => <Arc d={state.arc} strokeWidth={strokeWidth ?? DEFAULT_ARC_STROKE_WIDTH} />}
    </parts.Track>
  );
}

/** The thumb, with the native input that carries the knob's name inside it. */
function Thumb({
  "aria-label": label,
  children,
  getAriaValueText,
  ...rest
}: Omit<ComponentProps<typeof parts.Thumb>, "aria-label" | "children"> & {
  "aria-label"?: string;
  children?: (state: KnobPublicState) => ReactNode;
  getAriaValueText?: (formatted: string, value: number) => string;
}) {
  return (
    <parts.Thumb {...(rest as ComponentProps<typeof parts.Thumb>)}>
      {(state: KnobPublicState) => (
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
}: Omit<ComponentProps<typeof parts.Value>, "children"> & { children?: (state: KnobPublicState) => ReactNode; editable?: boolean; parse?: (text: string) => number | null }) {
  const el = useRef<HTMLOutputElement>(null);
  // an editable readout lays a field over the text React keeps drawing
  // the latest parse, without laying the field again when it changes
  const read = useRef(parse);
  read.current = parse;
  useEffect(() => (editable && el.current ? editableReadout(el.current, "knob", (t) => (read.current ? read.current(t) : typedNumberOf(t))) : undefined), [editable]);
  return (
    <parts.Value {...(rest as ComponentProps<typeof parts.Value>)} ref={el}>
      {(state: KnobPublicState) => (children ? children(state) : state.formatted)}
    </parts.Value>
  );
}

export const Knob = {
  Control: parts.Control,
  Indicator,
  Label: parts.Label,
  Mark: parts.Mark,
  Provider,
  Root,
  Thumb,
  Track,
  Value,
};
