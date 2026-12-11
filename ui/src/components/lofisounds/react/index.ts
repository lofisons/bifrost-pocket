// lofisounds for React, on the UI SDK. The look is lofisounds.css.
export { Knob, type KnobProps } from "./Knob";
export { Fader, type FaderProps } from "./Fader";
export { Level, type LevelProps } from "./Level";
export { StereoMeter, type StereoMeterProps } from "./StereoMeter";
export { Icon, type IconProps } from "./Icon";
export {
  dbTaper, dbText, faderMarks, knob, knobSize, levelMarks, levelShare, stereoShares, keyboard, keys, tuning,
  clock, clockText, barBeat, positionMarks, positionShare, transportLeds, position, type Led,
  envelopePoints, envelopeStages, STAGE_SHARE, plot, plotX, plotY, wavetable, xyPad, xyAt,
} from "../core/geometry";
export { ICONS, TUNING_FORK, type IconName } from "../core/icons";
export type { LevelSource } from "../core/level";

// 1.2 · the audio surfaces, extracted from Bifrost Pocket: controlled, with callbacks, painting live data from sources.
export { Keys, type KeysProps } from "./Keys";
export { Pads, StepLane, type Pad, type PadId, type PadsProps, type Step, type StepLaneProps } from "./Pads";
export { PianoRoll, usePlayhead, type PianoRollProps, type RollMarquee } from "./PianoRoll";
export { Timeline, type TimelineProps, type TimelineTrack, type TimelineClip, type ClipMove, type Section } from "./Timeline";
export { Tuner, type TunerProps } from "./Tuner";
export { Scope, ScopeLabel, type ScopeProps } from "./Scope";
export { noteName, inScale, SCALES, C_MAJOR, snap, type Scale, type RollNote, type DrawnNote, type PlayheadSource } from "../core/grid";
export { noteSpoken, scaleMark, strike, VELOCITY, PIANO_ROW } from "../core/keys";
export { pitch, hzToMidi, midiToHz, centsText, hzText, A4, A4_RANGE, type Pitch, type PitchSource } from "../core/pitch";
export { type WaveSource } from "../core/scope";

// a song's bar (drawn for lowkey) and a player's position (Ragnarok)
export { Position, useTenths, type PositionProps } from "./Position";
export { Disc, type DiscProps } from "./Disc";
export { Transport, type TransportProps, type TransportWords } from "./Transport";
export type { TimeSource } from "../core/time";
export type { PositionSource } from "../core/position";

// Bifrost Pocket's foot and its screen's readings
export { TransportKeys, type TransportKeysProps } from "./TransportKeys";
export { Readout, ReadoutGroup, type ReadoutProps } from "./Readout";

// drawn for Valkyria 0.8.0
export { Envelope, type EnvelopeProps, type Stages } from "./Envelope";
export { XYPad, type XYPadProps, type XYValue } from "./XYPad";
export { Plot, type PlotProps, type PlotBand, type PlotChange } from "./Plot";
export { Reduction, type ReductionProps } from "./Reduction";
export { Waveform, type WaveformProps, type WaveHandle, type WaveHit } from "./Waveform";
export { Wavetable, type WavetableProps } from "./Wavetable";

// an effect's panel and a track's effects, drawn from their proposals for Bifrost Pocket
export { Device, type DeviceProps } from "./Device";
export { Chain, type ChainProps, type ChainItem } from "./Chain";
export { chainDrop, deviceState } from "../core/geometry";

// a song's loops as a grid, drawn for Bifrost 1.0 (Bifrost Pocket's loops face)
export { LoopGrid, type LoopGridProps, type LoopGridTrack, type LoopGridRow, type LoopGridCell } from "./LoopGrid";
export { gridMove, loopLength, cellName, type GridAt } from "../core/loopgrid";
