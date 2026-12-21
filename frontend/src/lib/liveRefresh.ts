import { createContext, useContext, useEffect, useRef } from "react";

export const TabActiveContext = createContext(true);

export function useTabActive() {
  return useContext(TabActiveContext);
}

/** Reload while the tab is open so a new sale or CRM entry shows up without a manual refresh. */
export function useLiveRefresh(refresh: () => void | Promise<unknown>, ms = 10000) {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const active = useTabActive();
  const busy = useRef(false);
  const started = useRef(false);

  useEffect(() => {
    if (!active) return;
    const run = () => {
      if (busy.current || document.visibilityState === "hidden") return;
      const result = refreshRef.current();
      if (result && typeof result.then === "function") {
        busy.current = true;
        result.finally(() => {
          busy.current = false;
        });
      }
    };
    if (started.current) run();
    started.current = true;
    const timer = window.setInterval(run, ms);
    const onVisible = () => {
      if (document.visibilityState === "visible") run();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [active, ms]);
}
