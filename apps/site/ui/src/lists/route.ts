/**
 * The author's pages are one page under every /me/... address (the Worker and, in development, Vite
 * serve it there): the place is the path, so lists, articles and stills each have an address of
 * their own. Links to /me/... inside the page change the path without loading the page again.
 */
import { useEffect, useState } from "preact/hooks";

export const ME = "/me/";

export function navigate(path: string, replace = false) {
  if (replace) history.replaceState(null, "", path);
  else history.pushState(null, "", path);
  dispatchEvent(new PopStateEvent("popstate"));
  scrollTo(0, 0);
}

/** The path under /me/ as its parts: ["lists"], ["articles", "<id>"], … */
export function useRoute(): string[] {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const moved = () => setPath(location.pathname);
    // A plain click on a link into these pages stays in the page; anything else (a new tab, another site) is the browser's.
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target || a.origin !== location.origin || !a.pathname.startsWith(ME)) return;
      e.preventDefault();
      navigate(a.pathname);
    };
    addEventListener("popstate", moved);
    document.addEventListener("click", click);
    return () => { removeEventListener("popstate", moved); document.removeEventListener("click", click); };
  }, []);
  return path.slice(ME.length).split("/").filter(Boolean);
}
