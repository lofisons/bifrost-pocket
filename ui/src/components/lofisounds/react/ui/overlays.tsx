// What opens over the page: Bifrost Pocket's menu, the tooltip (the knob's readout
// for a word), the dialog, and toasts. The UI SDK's parts, drawn by ui.css.
import type { ComponentProps } from "react";
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuContextTrigger,
  MenuGroup,
  MenuGroupLabel,
  MenuItem as UiMenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuShortcut,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from "@ui-sdk/react/menu";
import { Tooltip, TooltipContent, TooltipShortcut, TooltipTrigger } from "@ui-sdk/react/tooltip";
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@ui-sdk/react/dialog";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
  confirm,
} from "@ui-sdk/react/alert-dialog";
import { Toast, ToastAction, ToastClose, ToastDescription, ToastRegion, ToastTitle, toast } from "@ui-sdk/react/toast";

export type MenuItemProps = ComponentProps<typeof UiMenuItem> & {
  /** what cannot be put back by hand: the one red light */
  danger?: boolean;
  /** the one that is on: a rule of ink at its left, in bold */
  on?: boolean;
};

export function MenuItem({ danger, on, ...props }: MenuItemProps) {
  return <UiMenuItem data-danger={danger ? "" : undefined} data-on={on ? "" : undefined} aria-current={on ? "true" : undefined} {...props} />;
}

/** A line of help engraved at an item's end. */
export function MenuNote(props: ComponentProps<"span">) {
  return <span data-slot="menu-note" {...props} />;
}

/** The dialog's title and what happens, in full. */
export function DialogHeader(props: ComponentProps<"div">) {
  return <div data-slot="dialog-header" {...props} />;
}
export function DialogBody(props: ComponentProps<"div">) {
  return <div data-slot="dialog-body" {...props} />;
}
/** The keys at its foot on a line, the safe one first. */
export function DialogFooter(props: ComponentProps<"div">) {
  return <div data-slot="dialog-footer" {...props} />;
}

export {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuContextTrigger,
  MenuGroup,
  MenuGroupLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuShortcut,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
  Tooltip,
  TooltipContent,
  TooltipShortcut,
  TooltipTrigger,
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
  confirm,
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastRegion,
  ToastTitle,
  toast,
};
