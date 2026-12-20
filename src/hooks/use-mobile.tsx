import { useSyncExternalStore } from "react";

// Tailwind's md breakpoint is 48rem. Measure the same query the desktop
// sidebar CSS uses, instead of mixing innerWidth and a different media query.
const MOBILE_QUERY = "(width < 48rem)";

function getSnapshot() {
  return window.matchMedia(MOBILE_QUERY).matches;
}

function subscribe(onChange: () => void) {
  const media = window.matchMedia(MOBILE_QUERY);
  media.addEventListener("change", onChange);
  // Recheck after a resize or zoom even if the browser coalesces media events.
  window.addEventListener("resize", onChange);
  return () => {
    media.removeEventListener("change", onChange);
    window.removeEventListener("resize", onChange);
  };
}

// Render the desktop structure during SSR; CSS hides it on narrow screens.
const getServerSnapshot = () => false;

export function useIsMobile() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
