import { useSyncExternalStore } from "react";

// Where we are, after "#" (#/costs?view=week): any static host can serve the demo.

const EVENT = "demo:route";

/** Another "#" (the "skip to content" link) is not a place. */
let last = "/hours";
export function current() {
  const hash = window.location.hash;
  if (hash.startsWith("#/")) last = hash.slice(1);
  return last;
}

export function go(route: string, { replace = false } = {}) {
  if (replace) window.history.replaceState(null, "", `#${route}`);
  else window.history.pushState(null, "", `#${route}`);
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(changed: () => void) {
  const events = [EVENT, "popstate", "hashchange"];
  for (const e of events) window.addEventListener(e, changed);
  return () => {
    for (const e of events) window.removeEventListener(e, changed);
  };
}

export function useRoute() {
  const route = useSyncExternalStore(subscribe, current);
  const [pathname = "", search = ""] = route.split("?");
  return { pathname, search };
}
