// Choices: the switch and the checkbox (square), the radio (round, as board 02 draws it).
// A setting that acts at once is a switch; one that waits for a save is a
// checkbox. Wrap each with its word in a <label> (or a horizontal Field).
import type { ComponentProps } from "react";
import { Switch as UiSwitch, SwitchThumb } from "@ui-sdk/react/switch";
import { Checkbox as UiCheckbox, CheckboxGroup, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { Radio as UiRadio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio";
import { ICONS } from "../../core/icons";

export type SwitchProps = Omit<ComponentProps<typeof UiSwitch>, "children"> & { size?: "sm" | "default" };

/** A box of 38 × 20 outlined in ink with a 12 px square slider: ink at the left when off; the box ink and the slider, in the paper's colour, at the right when on. */
export function Switch({ size = "default", ...props }: SwitchProps) {
  return (
    <UiSwitch data-size={size} {...props}>
      <SwitchThumb />
    </UiSwitch>
  );
}

export type CheckboxProps = Omit<ComponentProps<typeof UiCheckbox>, "children">;

/** Square, 18 with a 40 px target; checked, ink with its tick in the paper's colour. */
export function Checkbox(props: CheckboxProps) {
  return (
    <UiCheckbox {...props}>
      <CheckboxIndicator aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="currentColor">
          <path d={ICONS.check} />
        </svg>
      </CheckboxIndicator>
    </UiCheckbox>
  );
}

export type RadioProps = Omit<ComponentProps<typeof UiRadio>, "children">;

/** Round, 18: chosen, an 8 px dot of ink inside it. */
export function Radio(props: RadioProps) {
  return (
    <UiRadio {...props}>
      <RadioIndicator />
    </UiRadio>
  );
}

/** A choice with its word: the word is part of the target. */
export function Choice(props: ComponentProps<"label">) {
  return <label data-slot="choice" {...props} />;
}

export { CheckboxGroup, RadioGroup };
