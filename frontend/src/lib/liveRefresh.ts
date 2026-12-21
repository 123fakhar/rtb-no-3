import { useEffect, useRef } from "react";

/** Reload while the tab is open so a new sale or CRM entry shows up without a manual refresh. */
export function useLiveRefresh(refresh: () => void, ms = 5000) {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      refreshRef.current();
    }, ms);
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshRef.current();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [ms]);
}
