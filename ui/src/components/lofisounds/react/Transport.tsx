// The transport, at an app's foot: its keys side by side (to the start, play
// with its LED, stop, and the app's own after them), the position as a
// readout (bar.beat with a tempo, then the time), the song's position bar,
// and what plays now at the end. Space plays and stops is the app's to bind.
// Play is a toggle, pressed while it plays; stop, when stopped, returns to
// the start. The keys are the interface's (react/ui), drawn by ui.css.
import type { ReactNode } from "react";
import { barBeat, clockText } from "../core/geometry";
import type { TimeSource } from "../core/time";
import { Icon } from "./Icon";
import { Position, useTenths } from "./Position";
import { Button, ButtonGroup, Led, Toggle } from "./ui/keys";

export type TransportWords = {
  start: string;
  play: string;
  stop: string;
  position: string;
};

const ENGLISH: TransportWords = { start: "to the start", play: "play", stop: "stop", position: "position" };

export type TransportProps = {
  playing: boolean;
  time: TimeSource;
  duration: number;
  onPlay: () => void;
  onStop: () => void;
  /** While dragging the bar too: where to hear it from. */
  onSeek: (seconds: number) => void;
  /** Let go: where it stays (one step of undo, where the app keeps one). */
  onSeekCommitted?: (seconds: number) => void;
  /** With a tempo, the readout says bar.beat before the time. */
  bpm?: number;
  beatsPerBar?: number;
  downbeat?: number;
  /** Sections, or the songs of a set, marked on the bar. */
  marks?: readonly number[];
  disabled?: boolean;
  /** The words, in the app's language. */
  words?: Partial<TransportWords>;
  /** Keys of the app's own after stop (loop, rec, click), in the same group. */
  children?: ReactNode;
  /** What plays now, at the row's end (a song, a scene). */
  aside?: ReactNode;
};

function Readout({ time, duration, bpm, beatsPerBar, downbeat }: { time: TimeSource; duration: number; bpm?: number; beatsPerBar?: number; downbeat?: number }) {
  const now = useTenths(time);
  return (
    <span className="lofi-transport-pos" aria-hidden="true">
      {bpm ? <b>{barBeat(now, bpm, beatsPerBar, downbeat)}</b> : null}
      <span>{clockText(now)}</span>
      <span className="of">/ {clockText(duration)}</span>
    </span>
  );
}

export function Transport({ playing, time, duration, onPlay, onStop, onSeek, onSeekCommitted, bpm, beatsPerBar = 4, downbeat = 0, marks, disabled, words, children, aside }: TransportProps) {
  const w = { ...ENGLISH, ...words };
  return (
    <div className="lofi-transport" role="group" aria-label={w.position}>
      <div className="lofi-transport-keys">
        <ButtonGroup aria-label={w.position}>
          <Button size="icon" aria-label={w.start} title={`${w.start} · home`} disabled={disabled} onClick={() => onSeek(0)} data-transport="start">
            <Icon name="start" />
          </Button>
          <Toggle pressed={playing} title={`${w.play} · space`} disabled={disabled} onPressedChange={(p: boolean) => (p ? onPlay() : onStop())} data-transport="play">
            <Led signal={playing ? "go" : "off"} />
            <Icon name="play" />
            {w.play}
          </Toggle>
          <Button size="icon" aria-label={w.stop} title={w.stop} disabled={disabled} onClick={() => (playing ? onStop() : onSeek(0))} data-transport="stop">
            <Icon name="stop" />
          </Button>
          {children}
        </ButtonGroup>
        <Readout time={time} duration={duration} bpm={bpm} beatsPerBar={beatsPerBar} downbeat={downbeat} />
      </div>
      <Position time={time} duration={duration} label={w.position} marks={marks} disabled={disabled} onSeek={(t) => onSeek(t)} onSeekCommitted={(t) => onSeekCommitted?.(t)} />
      {aside ? <span className="lofi-transport-aside">{aside}</span> : null}
    </div>
  );
}
