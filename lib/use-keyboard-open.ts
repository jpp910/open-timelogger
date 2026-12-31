import { useSyncExternalStore } from "react";

// A keyboard takes more than this; the browser's own bars, coming and going, take less.
const KEYBOARD_PX = 150;

/** Height of the window with no field being written, so without a keyboard. */
let whole = 0;

function isOpen() {
  const view = window.visualViewport;
  const field = document.activeElement?.matches("input, textarea, [contenteditable]");
  // Some keyboards cover the page and others make the whole window smaller.
  whole = field ? Math.max(whole, window.innerHeight) : window.innerHeight;
  // Times the scale: pinching to zoom also makes the visible part smaller.
  return !!view && !!field && whole - view.height * view.scale > KEYBOARD_PX;
}

function subscribe(changed: () => void) {
  window.visualViewport?.addEventListener("resize", changed);
  document.addEventListener("focusin", changed);
  document.addEventListener("focusout", changed);
  return () => {
    window.visualViewport?.removeEventListener("resize", changed);
    document.removeEventListener("focusin", changed);
    document.removeEventListener("focusout", changed);
  };
}

/** Whether the phone's keyboard is open, with a field being written. */
export const useKeyboardOpen = () => useSyncExternalStore(subscribe, isOpen, () => false);
