// What opens over the page: Bifrost Pocket's menu, the tooltip (the knob's readout
// for a word), the popover (1.4), the dialog, and toasts. The UI SDK's parts,
// drawn by ui.css. The command list is command.tsx.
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
import { Dialog, DialogBackdrop, DialogClose as UiDialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@ui-sdk/react/dialog";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose as UiAlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
  confirm,
} from "@ui-sdk/react/alert-dialog";
import { Toast, ToastAction as UiToastAction, ToastClose, ToastDescription, ToastRegion, ToastTitle, toast } from "@ui-sdk/react/toast";
import { Popover, PopoverClose, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";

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

/** 1.4 · primary: the dialog's answer, the one primary key of the view (inverted) · destructive: said in its word and edge · default: an outlined key */
export type CloseVariant = "default" | "primary" | "destructive";

/** A key that closes the dialog: its answer is `variant="primary"`, the safe one first and plain. */
export function DialogClose({ variant, ...props }: ComponentProps<typeof UiDialogClose> & { variant?: CloseVariant }) {
  return <UiDialogClose data-variant={variant} {...props} />;
}
export function AlertDialogClose({ variant, ...props }: ComponentProps<typeof UiAlertDialogClose> & { variant?: CloseVariant }) {
  return <UiAlertDialogClose data-variant={variant} {...props} />;
}
/** A toast's action, a key; `variant="primary"` when it is the one thing to do. */
export function ToastAction({ variant, ...props }: ComponentProps<typeof UiToastAction> & { variant?: CloseVariant }) {
  return <UiToastAction data-variant={variant} {...props} />;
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
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
  confirm,
  Toast,
  ToastClose,
  ToastDescription,
  ToastRegion,
  ToastTitle,
  toast,
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
};
