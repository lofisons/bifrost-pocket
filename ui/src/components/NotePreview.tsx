// A loop at a glance: its notes drawn small, repeated for as long as the
// clip lasts.
import { barTicks, type Pattern } from "../lib/api";
import { app } from "../lib/app";
import "./NotePreview.css";

export default function NotePreview({ pattern, drums = false, repeat = 1 }: { pattern: Pattern; drums?: boolean; repeat?: number }) {
  const len = pattern.bars * barTicks(app.project?.meter);
  const range = (() => {
    if (drums) return { lo: 36, hi: 51 };
    if (!pattern.notes.length) return { lo: 60, hi: 72 };
    let lo = 127;
    let hi = 0;
    for (const n of pattern.notes) {
      lo = Math.min(lo, n.pitch);
      hi = Math.max(hi, n.pitch);
    }
    // a minimum span, so a one-note line does not fill the whole height
    const pad = Math.max(0, 8 - (hi - lo)) / 2;
    return { lo: lo - pad - 1, hi: hi + pad + 1 };
  })();
  const rows = range.hi - range.lo + 1;
  const copies = Math.max(1, Math.ceil(repeat));

  return (
    <svg className="preview" data-s="NotePreview" viewBox={`0 0 ${len * repeat} ${rows}`} preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: copies }, (_, k) =>
        pattern.notes.map((n, j) => (
          <rect
            key={`${k}-${j}`}
            x={k * len + n.start}
            y={range.hi - n.pitch}
            width={Math.max(drums ? len / 64 : n.length, len / 128)}
            height="1"
            opacity={0.4 + n.velocity * 0.6}
          />
        )),
      )}
    </svg>
  );
}
