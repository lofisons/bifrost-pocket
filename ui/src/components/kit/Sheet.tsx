// A sheet over the screen (export, how to play): lofisounds' dialog, drawn in
// place so the part's own styles reach it. It keeps the focus inside, gives
// it back where it was, and closes on Escape or a touch outside.
import { Dialog, DialogContent } from "../lofisounds/react/ui";

export type SheetProps = {
  /** Its `data-mjolnir` name. */
  name: string;
  /** What a screen reader calls it. */
  label: string;
  /** The part that draws it (`data-s`), for its styles. */
  part: string;
  onClose: () => void;
  children: React.ReactNode;
};

/** Its head: `<DialogHeader className="top"><DialogTitle>…</DialogTitle>` and the close key. */
export default function Sheet({ name, label, part, onClose, children }: SheetProps) {
  return (
    <Dialog open onOpenChange={(open: boolean) => !open && onClose()}>
      <div className="veil" data-slot="dialog-backdrop" data-s={part} data-mjolnir={`${name}-veil`} role="presentation">
        <DialogContent inline className="sheet" data-mjolnir={name} aria-label={label}>
          {children}
        </DialogContent>
      </div>
    </Dialog>
  );
}
