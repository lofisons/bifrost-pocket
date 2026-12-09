// A colour of one's own: a key showing the colour, opening the UI SDK's
// colour picker (an area, a hue strip, the hex typed) on a hairline popover.
// The colour is the thing's, so it is the one place a picked value is shown.
import { ColorPicker, ColorPickerArea, ColorPickerAreaThumb, ColorPickerInput, ColorPickerSlider, ColorPickerSliderThumb, ColorPickerSwatch } from "@ui-sdk/react/color-picker";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-sdk/react/popover";

export type SwatchProps = {
  /** what the colour is for, said to a screen reader and in the key's title */
  label: string;
  /** #rrggbb */
  value: string;
  /** Let go, or typed: the colour (one step of undo). */
  onValueCommit: (hex: string) => void;
  disabled?: boolean;
};

export function Swatch({ label, value, onValueCommit, disabled }: SwatchProps) {
  return (
    <ColorPicker data-swatch="" aria-label={label} value={value} format="hex" disabled={disabled} onValueCommit={(v: string) => onValueCommit(v)}>
      <Popover>
        <PopoverTrigger data-size="icon" aria-label={label} title={label} disabled={disabled}>
          <ColorPickerSwatch />
        </PopoverTrigger>
        <PopoverContent data-swatch-panel="">
          <ColorPickerArea>
            <ColorPickerAreaThumb />
          </ColorPickerArea>
          <ColorPickerSlider channel="hue">
            <ColorPickerSliderThumb />
          </ColorPickerSlider>
          <ColorPickerInput aria-label={`${label} · hex`} />
        </PopoverContent>
      </Popover>
    </ColorPicker>
  );
}
