import { useEffect, useRef, useState } from "react";

/** Refresh data in place. Hidden tabs wait. Does not remount the page. */
export function useLiveReload(active: boolean, load: () => void, ms = 8000) {
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      loadRef.current();
    }, ms);
    return () => window.clearInterval(id);
  }, [active, ms]);
}

/** Keep loader data fresh without `router.invalidate()`, which jumps the scroll to the top. */
export function useFreshData<T>(loaded: T, load: () => Promise<T>, ms = 8000): T {
  const [data, setData] = useState(loaded);
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    setData(loaded);
  }, [loaded]);
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      void loadRef.current().then(setData).catch(() => undefined);
    }, ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return data;
}