// lofisounds' disc (2.0): one flat CD, drawn as its outline. Inside it goes
// its picture (a cover); with no picture, its title bends over the hub and
// its artist under it, on the disc's own curve. Nothing is filled, nothing
// casts a shadow, and there is only this one disc: what tells two discs apart
// is what is on them. Under 120 px (64 in a list, 40 in a bar) it is its
// picture and its rings without the fine ones, with no words, and whoever
// places it writes its name beside it. Which part of the picture shows is
// `--lofi-disc-at` in its `style` (an `object-position`: "22% 50%").
//
// It turns while it plays (`spinning`, one turn every `turn` seconds, 0 keeps
// it still) and stops when less motion is asked for. Pressed, it does what it
// is given (`onPress`): then it is a key, with its name said.
import { useId, type CSSProperties } from "react";
import { disc } from "../core/disc";

export type DiscProps = {
  /** The side of its box, in px. */
  size: number;
  /** What it is called: read out, and written over the hub when there is no picture. */
  title: string;
  /** Who it is by, written under the hub when there is no picture (lofisons writes it in katakana). */
  artist?: string;
  /** Its cover, a URL: it fills the band between the mirror and the edge. */
  picture?: string | null;
  spinning?: boolean;
  /** Seconds a turn takes; 0 keeps it still. */
  turn?: number;
  onPress?: () => void;
  className?: string;
  style?: CSSProperties;
};

export function Disc({ size, title, artist, picture, spinning = false, turn = 3.2, onPress, className, style }: DiscProps) {
  const id = useId();
  const d = disc(size);
  const name = artist ? `${title}, ${artist}` : title;
  const vars = { "--lofi-disc": `${size}px`, "--lofi-disc-turn": `${turn}s`, "--lofi-disc-from": `${d.picture.from * 100}%`, "--lofi-disc-to": `${d.picture.to * 100}%`, ...style } as CSSProperties;
  const drawing = (
    <>
      {picture ? <img data-slot="disc-picture" src={picture} alt="" draggable={false} decoding="async" /> : null}
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        {d.rings.map((ring) => (
          <circle key={ring.r} data-weight={ring.weight} cx={d.c} cy={d.c} r={ring.r} />
        ))}
        {!picture && d.words ? (
          <>
            <path id={`${id}t`} d={d.title.path} />
            <path id={`${id}a`} d={d.artist.path} />
            <text data-slot="disc-title" fontSize={d.title.size} textAnchor="middle">
              <textPath href={`#${id}t`} startOffset="50%">
                {title}
              </textPath>
            </text>
            {artist ? (
              <text data-slot="disc-artist" fontSize={d.artist.size} textAnchor="middle">
                <textPath href={`#${id}a`} startOffset="50%">
                  {artist}
                </textPath>
              </text>
            ) : null}
          </>
        ) : null}
      </svg>
    </>
  );
  const shared = { "data-slot": "disc", "data-size": d.words ? undefined : "small", "data-spinning": spinning && turn > 0 ? "" : undefined, className: className ? `lofi-disc ${className}` : "lofi-disc", style: vars };
  return onPress ? (
    <button type="button" {...shared} aria-label={name} onClick={onPress}>
      {drawing}
    </button>
  ) : (
    <div {...shared} role="img" aria-label={name}>
      {drawing}
    </div>
  );
}
