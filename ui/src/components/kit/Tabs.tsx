// Faces of one place (the app's faces, a track's tabs, the kinds of sound):
// lofisounds' tabs, words on a hairline with the open one on a rule of ink
// (or keys). The arrows move between them. Each tab carries the part's name
// and what it says (`data-value` or `data-at`); what is under them is the
// app's to draw.
import type { CSSProperties, ReactNode } from "react";
import { Tabs as LofiTabs, TabsList, TabsTab } from "../lofisounds/react/ui";

export type TabsProps = {
  /** The name every tab carries (`data-mjolnir`). */
  name: string;
  label: string;
  value: string;
  items: { value: string; label: ReactNode; style?: CSSProperties; at?: number }[];
  onChange: (value: string) => void;
  variant?: "line" | "keys";
  className?: string;
};

export default function Tabs({ name, label, value, items, onChange, variant = "line", className }: TabsProps) {
  return (
    <LofiTabs value={value} onValueChange={(v: string | null) => v != null && onChange(v)} activation="automatic">
      <TabsList variant={variant} className={className} aria-label={label}>
        {items.map((it) => (
          <TabsTab key={it.value} value={it.value} data-mjolnir={name} data-value={it.at == null ? it.value : undefined} data-at={it.at} style={it.style}>
            {it.label}
          </TabsTab>
        ))}
      </TabsList>
    </LofiTabs>
  );
}
