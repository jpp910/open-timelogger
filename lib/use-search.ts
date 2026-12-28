"use client";

import { useSearchParams } from "next/navigation";

/**
 * What follows "?" in the address, as state: the view and the day survive a reload and the "back"
 * button. `null` removes. The demo has its own version (demo/use-search.ts).
 */
export function useSearch() {
  const params = useSearchParams();
  const change = (values: Record<string, string | null>, { replace = false } = {}) => {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(values)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    const url = `${window.location.pathname}${next.size ? `?${next}` : ""}`;
    if (replace) window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
  };
  return [params, change] as const;
}
