// lofisounds' transport keys (Bifrost Pocket's foot; 1.2's `Transport` is a song's bar): the keys every app's foot has, in one row, and the
// position as a readout. Play is pressed while it plays; the LED beside a
// key says the state (`transportLeds`): off when stopped, go when playing,
// blinking stop when armed or counting in, steady stop while recording.
// Space playing and stopping is the app's (its shortcuts), not the bar's.
import { position as at, transportLeds } from "../core/geometry";
import { Icon } from "./Icon";

type Key = Record<string, string | undefined>;

export type TransportKeysProps = {
  playing: boolean;
  /** Recording is armed (rec is pressed). */
  armed?: boolean;
  countingIn?: boolean;
  onPlay: () => void;
  onRecord?: () => void;
  /** The song goes round: shown when given. */
  loop?: boolean;
  onLoop?: (loop: boolean) => void;
  /** Back to the start: shown when given. */
  onStart?: () => void;
  /** The position, from 0: shown when given. */
  position?: { bar: number; beat: number; seconds: number };
  /** Words, for another language. */
  words?: { play: string; stop: string; rec: string; loop: string; start: string };
  /** What the app hangs on each key (its name for it). */
  keyProps?: { play?: Key; rec?: Key; loop?: Key; start?: Key; position?: Key };
  /** Each key's element, for what the app hangs on it (a controller to learn). */
  keyRef?: (key: "play" | "rec" | "loop" | "start", el: HTMLButtonElement | null) => void;
  /** The app's own keys, after the transport's (fx, hints). */
  children?: React.ReactNode;
  /** The app's own keys before the transport's. */
  before?: React.ReactNode;
  rootProps?: Record<string, string | undefined>;
  className?: string;
};

const WORDS = { play: "play", stop: "stop", rec: "rec", loop: "loop", start: "back to the start" };

export function TransportKeys({ playing, armed = false, countingIn = false, onPlay, onRecord, loop, onLoop, onStart, position, words = WORDS, keyProps = {}, keyRef, children, before, rootProps, className }: TransportKeysProps) {
  const led = transportLeds({ playing, armed, countingIn });
  const p = position && at(position.bar, position.beat, position.seconds);
  return (
    <div {...rootProps} className={className ? `lofi-foot ${className}` : "lofi-foot"} role="group" aria-label="transport">
      {before}
      {onStart && (
        <button {...keyProps.start} ref={keyRef ? (el) => void keyRef("start", el) : undefined} type="button" data-slot="transport-start" aria-label={words.start} onClick={onStart}>
          <Icon name="back" size={16} />
        </button>
      )}
      {p && (
        <span {...keyProps.position} className="lofi-readout" data-slot="transport-position" data-size="screen">
          <span data-slot="readout-value">{p.at}</span>
          <span data-slot="readout-sub">{p.time}</span>
        </span>
      )}
      {children}
      {onLoop && (
        <button {...keyProps.loop} ref={keyRef ? (el) => void keyRef("loop", el) : undefined} type="button" data-slot="transport-loop" aria-pressed={!!loop} onClick={() => onLoop(!loop)}>
          <Icon name="loop" size={16} />
          {words.loop}
        </button>
      )}
      {onRecord && (
        <button {...keyProps.rec} ref={keyRef ? (el) => void keyRef("rec", el) : undefined} type="button" data-slot="transport-rec" aria-pressed={armed} onClick={onRecord}>
          <span className="lofi-led" data-led={led.rec} aria-hidden="true" />
          {words.rec}
        </button>
      )}
      <button {...keyProps.play} ref={keyRef ? (el) => void keyRef("play", el) : undefined} type="button" data-slot="transport-play" aria-pressed={playing} aria-label={playing ? words.stop : words.play} onClick={onPlay}>
        <span className="lofi-led" data-led={led.play} aria-hidden="true" />
        <Icon name={playing ? "stop" : "play"} size={12} />
        {playing ? words.stop : words.play}
      </button>
    </div>
  );
}
