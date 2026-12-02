<script lang="ts" module>
  export type MenuItem = { label: string; pick: () => void; disabled?: boolean; danger?: boolean; on?: boolean; note?: string };
</script>

<script lang="ts">
  // A short menu where the hand is: what can be done with the thing just
  // pressed. ui-sdk's menu, opened at the point of the press: it keeps focus,
  // the arrows, typing to find an item, Escape and a touch elsewhere.
  import { onMount } from "svelte";
  import { createMenuController, Menu, MenuContent, MenuGroup, MenuGroupLabel, MenuItem as Item } from "@ui-sdk/svelte/menu";

  let { x, y, title = "", items, name = "menu", onclose }: { x: number; y: number; title?: string; items: MenuItem[]; name?: string; onclose: () => void } =
    $props();

  const menu = createMenuController();
  onMount(() => {
    void menu.open({ anchor: { x, y } }).then(() => onclose());
  });
  function act(value: string) {
    items[Number(value)]?.pick();
  }
</script>

<Menu controller={menu} onAction={(v: string) => act(v)}>
  <MenuContent side="bottom" align="start" collisionPadding={8} data-mjolnir={name} aria-label={title || "actions"}>
    <MenuGroup>
      {#if title}<MenuGroupLabel>{title}</MenuGroupLabel>{/if}
      {#each items as item, i}
        <Item value={String(i)} disabled={item.disabled} data-danger={item.danger ? "" : undefined} data-on={item.on ? "" : undefined} aria-current={item.on ? "true" : undefined}
          ><span>{item.label}</span>{#if item.note}<span class="note">{item.note}</span>{/if}</Item
        >
      {/each}
    </MenuGroup>
  </MenuContent>
</Menu>

<style>
  :global([data-mjolnir][role="menu"]) {
    z-index: 60;
    min-width: 168px;
    max-width: calc(100vw - 16px);
    display: flex;
    flex-direction: column;
    background: var(--popover);
    color: var(--popover-foreground);
    border: 1px solid var(--edge);
    font: var(--ui);
    outline: none;
  }
  :global([data-mjolnir][role="menu"] [role="group"] > [role="presentation"]),
  :global([data-mjolnir][role="menu"] [data-slot="menu-group-label"]) {
    padding: 8px 12px 6px;
    font: var(--tick);
    color: var(--soft);
    border-bottom: 1px solid var(--line);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  :global([data-mjolnir][role="menu"] [role="menuitem"]) {
    height: var(--h);
    padding: 0 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    cursor: pointer;
    outline: none;
  }
  :global([data-mjolnir][role="menu"] [role="menuitem"] + [role="menuitem"]) {
    border-top: 1px solid var(--line);
  }
  :global([data-mjolnir][role="menu"] [role="menuitem"][data-highlighted]) {
    background: var(--hover);
  }
  :global([data-mjolnir][role="menu"] [role="menuitem"][data-disabled]) {
    color: var(--faint);
    cursor: default;
  }
  /* what cannot be put back by hand says so with the one red light */
  :global([data-mjolnir][role="menu"] [role="menuitem"][data-danger]::before) {
    content: "";
    width: 6px;
    height: 6px;
    border-radius: 50%;
    margin-right: -8px;
    background: var(--stop);
    flex: none;
  }
  :global([data-mjolnir][role="menu"] [role="menuitem"][data-on]) {
    box-shadow: inset 2px 0 0 var(--ink);
    font: var(--ui-strong);
  }
  @media (pointer: coarse) {
    :global([data-mjolnir][role="menu"] [role="menuitem"]) {
      height: var(--h-big);
    }
  }
  .note {
    font: var(--tick);
    color: var(--soft);
  }
</style>
