// A short menu where the hand is: what can be done with the thing just
// pressed. ui-sdk's menu, opened at the point of the press: it keeps focus,
// the arrows, typing to find an item, Escape and a touch elsewhere.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createMenuController, Menu as UiMenu, MenuContent, MenuGroup, MenuGroupLabel, MenuItem as Item } from "@ui-sdk/react/menu";
import "./Menu.css";

export type MenuItem = { label: string; pick: () => void; disabled?: boolean; danger?: boolean; on?: boolean; note?: string };
export type MenuProps = { x: number; y: number; title?: string; items: MenuItem[]; name?: string; onclose: () => void };

export default function Menu({ x, y, title = "", items, name = "menu", onclose }: MenuProps) {
  const [menu] = useState(() => createMenuController());
  useEffect(() => {
    void menu.open({ anchor: { x, y } }).then(() => onclose());
    // opened once, where it was asked for
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <UiMenu controller={menu} onAction={(v: string) => items[Number(v)]?.pick()}>
      <MenuContent side="bottom" align="start" collisionPadding={8} data-mjolnir={name} aria-label={title || "actions"}>
        <MenuGroup>
          {title && <MenuGroupLabel>{title}</MenuGroupLabel>}
          {items.map((item, i) => (
            <Item key={i} value={String(i)} disabled={item.disabled} data-danger={item.danger ? "" : undefined} data-on={item.on ? "" : undefined} aria-current={item.on ? "true" : undefined}>
              <span>{item.label}</span>
              {item.note && <span className="note">{item.note}</span>}
            </Item>
          ))}
        </MenuGroup>
      </MenuContent>
    </UiMenu>
  );
}

/** Open a menu outside any component (a part's right button): it closes itself. */
export function openMenu(props: Omit<MenuProps, "onclose">): void {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const close = () => {
    queueMicrotask(() => {
      root.unmount();
      host.remove();
    });
  };
  root.render(<Menu {...props} onclose={close} />);
}
