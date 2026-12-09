// A panel that folds: the UI SDK's collapsible, drawn by ui.css as a plate's
// head (its icon, its word, what it holds, a chevron) over its body. The
// head is a key the width of the panel; the body opens to its own height.
import type { ComponentProps, ReactNode } from "react";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { ICONS } from "../../core/icons";

/** `<Fold><FoldTrigger aside="2">songs</FoldTrigger><FoldPanel>…</FoldPanel></Fold>`; `variant="quiet"` for a fold inside a panel (more choices). */
export function Fold({ variant = "panel", ...props }: ComponentProps<typeof Collapsible> & { variant?: "panel" | "quiet" }) {
  return <Collapsible data-fold="" data-variant={variant} {...props} />;
}

export function FoldTrigger({ icon, aside, children, ...props }: Omit<ComponentProps<typeof CollapsibleTrigger>, "children"> & { icon?: ReactNode; aside?: ReactNode; children?: ReactNode }) {
  return (
    <CollapsibleTrigger {...props}>
      {icon}
      <span data-slot="fold-word">{children}</span>
      {aside != null ? <span data-slot="fold-aside">{aside}</span> : null}
      <svg data-slot="fold-chevron" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d={ICONS.expand} />
      </svg>
    </CollapsibleTrigger>
  );
}

export function FoldPanel(props: ComponentProps<typeof CollapsiblePanel>) {
  return <CollapsiblePanel {...props} />;
}
