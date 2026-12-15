import { useEffect, useState } from "preact/hooks";
import type { IconName } from "./design/core/glyphs";

/** "auto" follows the OS; "light" and "dark" are manual overrides kept in localStorage, as in the Studio and the admin board. */
export type ThemeChoice = "auto" | "light" | "dark";

const mq = () => window.matchMedia?.("(prefers-color-scheme: dark)");
function stored(): ThemeChoice {
  try { const v = localStorage.getItem("theme"); return v === "light" || v === "dark" ? v : "auto"; } catch { return "auto"; }
}
function apply(choice: ThemeChoice) {
  const t = choice === "auto" ? (mq()?.matches ? "dark" : "light") : choice;
  document.documentElement.setAttribute("data-theme", t);
  const surface = getComputedStyle(document.documentElement).getPropertyValue("--surface").trim();
  if (surface) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", surface);
}

let current = stored();
const listeners = new Set<(c: ThemeChoice) => void>();
if (typeof window !== "undefined") {
  apply(current); // the inline script in each HTML sets data-theme before first paint; this syncs the theme-color meta
  mq()?.addEventListener("change", () => { if (current === "auto") apply("auto"); });
}

export function setTheme(c: ThemeChoice) {
  try { if (c === "auto") localStorage.removeItem("theme"); else localStorage.setItem("theme", c); } catch { /* ignore */ }
  current = c;
  apply(c);
  for (const cb of listeners) cb(c);
}

/** The theme choice as state. */
export function useTheme(): [ThemeChoice, (c: ThemeChoice) => void] {
  const [choice, setChoice] = useState(current);
  useEffect(() => { listeners.add(setChoice); return () => { listeners.delete(setChoice); }; }, []);
  return [choice, setTheme];
}

/** The theme button's cycle: Auto → Light → Dark → Auto. */
export const THEME_CYCLE: Record<ThemeChoice, ThemeChoice> = { auto: "light", light: "dark", dark: "auto" };
export const THEME_LABEL: Record<ThemeChoice, string> = { auto: "Theme: Auto (follows the system)", light: "Theme: Light", dark: "Theme: Dark" };
export const THEME_ICON: Record<ThemeChoice, IconName> = { auto: "contrast", light: "sun", dark: "moon" };
