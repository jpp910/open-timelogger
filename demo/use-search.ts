import { useMemo } from "react";
import { go, useRoute } from "./route";

/** Same as lib/use-search.ts, with the address after "#". */
export function useSearch() {
  const { pathname, search } = useRoute();
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const change = (values: Record<string, string | null>, options?: { replace?: boolean }) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(values)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    go(`${pathname}${next.size ? `?${next}` : ""}`, options);
  };
  return [params, change] as const;
}
