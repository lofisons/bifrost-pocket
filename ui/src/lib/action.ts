// What Svelte called an action (`use:hold={…}`): a function given an element
// when it appears, returning what to do when it leaves or when its argument
// changes. `useAction` turns one into a ref for React; the action sees its
// latest argument without being torn down on every draw.
import { useCallback, useRef } from "react";

export type Action<P> = (node: HTMLElement, param: P) => { destroy?: () => void; update?: (p: P) => void } | void;

export function useAction<P>(action: Action<P>, param: P): (node: HTMLElement | null) => (() => void) | void {
  const latest = useRef(param);
  const live = useRef<ReturnType<Action<P>>>(undefined);
  if (latest.current !== param) {
    latest.current = param;
    if (typeof param !== "function") live.current?.update?.(param);
  }
  return useCallback(
    (node: HTMLElement | null) => {
      if (!node) return;
      // a function argument is read through this, so the latest one is called;
      // any other reaches the action through its `update`
      const p = latest.current;
      const arg = typeof p === "function" ? (((...a: unknown[]) => (latest.current as (...x: unknown[]) => unknown)(...a)) as P) : p;
      const handle = action(node, arg);
      live.current = handle;
      return () => {
        handle?.destroy?.();
        live.current = undefined;
      };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [action],
  );
}
