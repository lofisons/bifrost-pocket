// The palette (ctrl k): every action, place and thing of an app by its name,
// typed and chosen with the keys. The UI SDK's command list in a dialog,
// drawn by ui.css as Bifrost Pocket's menu is: a field with the search icon on a
// hairline, rows of 32 (40 under a finger) parted by lines, each group's word
// engraved, the highlighted row on the hover ground.
import type { ComponentProps, ReactNode } from "react";
import {
  Command,
  CommandEmpty,
  CommandGroup as UiCommandGroup,
  CommandGroupLabel,
  CommandInput as UiCommandInput,
  CommandItem as UiCommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@ui-sdk/react/command";
import { Dialog, DialogBackdrop, DialogContent, DialogDescription, DialogTitle } from "@ui-sdk/react/dialog";
import { ICONS } from "../../core/icons";

export type CommandDialogProps = Omit<ComponentProps<typeof Dialog>, "children"> & {
  /** Its name for a screen reader ("command…"): not shown, the field says it. */
  title: string;
  description?: string;
  children: ReactNode;
};

/** The palette over the page, a third of the way down, its field first. */
export function CommandDialog({ title, description, children, ...props }: CommandDialogProps) {
  return (
    <Dialog {...props}>
      <DialogBackdrop />
      <DialogContent data-command-dialog="">
        <DialogTitle data-slot="dialog-title">{title}</DialogTitle>
        {description ? <DialogDescription data-slot="dialog-description">{description}</DialogDescription> : null}
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** The field: what to look for, after the search icon. `hint` (2.0) is a legend at its end (esc). */
export function CommandInput({ hint, ...props }: ComponentProps<typeof UiCommandInput> & { hint?: ReactNode }) {
  return (
    <div data-slot="command-input-wrapper">
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d={ICONS.search} />
      </svg>
      <UiCommandInput {...props} />
      {hint ? (
        <span data-slot="command-input-hint" aria-hidden="true">
          {hint}
        </span>
      ) : null}
    </div>
  );
}

/** A group of rows under its word (`heading`). */
export function CommandGroup({ heading, children, ...props }: Omit<ComponentProps<typeof UiCommandGroup>, "children"> & { heading?: ReactNode; children?: ReactNode }) {
  return (
    <UiCommandGroup {...props}>
      {heading ? <CommandGroupLabel>{heading}</CommandGroupLabel> : null}
      {children}
    </UiCommandGroup>
  );
}

/** The palette's foot (2.0), over a line of ink: what is said to it (a mention box) and its key. */
export function CommandFooter(props: ComponentProps<"div">) {
  return <div data-slot="command-footer" {...props} />;
}

export type CommandItemProps = ComponentProps<typeof UiCommandItem> & {
  /** 1.4 · the one that is on (the pattern playing): a rule of ink at its left, in bold */
  on?: boolean;
  /** 1.4 · what cannot be put back by hand: the one red light, as a menu's */
  danger?: boolean;
};

/** A row: 40 high, its icon before its words, no lines between; the one the arrows are on in negative, its shortcut a legend at its end. */
export function CommandItem({ on, danger, ...props }: CommandItemProps) {
  return <UiCommandItem data-on={on ? "" : undefined} data-danger={danger ? "" : undefined} aria-current={on ? "true" : undefined} {...props} />;
}

export { Command, CommandEmpty, CommandList, CommandSeparator, CommandShortcut };
