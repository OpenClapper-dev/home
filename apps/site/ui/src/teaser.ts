/**
 * The short page until the alpha (issue #8): every string of it and of its privacy
 * page, in English and German. `en` is the source of the keys; `de` must carry every one. The choice
 * is kept in localStorage ("lang"), first guessed from the browser, switched by the button on the
 * page and mirrored on <html lang>. The full page's strings stay in copy.ts for later (PR #7).
 */
import { useEffect, useState } from "preact/hooks";

export type Lang = "en" | "de";

const en = {
  lang: "Deutsch", langTitle: "Auf Deutsch lesen",
  brand: "OpenClapper",
  tagline: "An open-source, self-hostable tool for organising film productions.",
  goalH: "The goal",
  goal: [
    { h: "Bends to the production", p: "A toolset for organising film productions that adapts to the needs of each production, not the other way around." },
    { h: "One ecosystem", p: "On mobile and on the web, used by every department, from prep to shooting day." },
    { h: "For every set", p: "From an indie crew to a professional set: OpenClapper accommodates any production size without overwhelming you." },
  ],
  stateH: "Where it stands",
  state1: "Experimentation phase. The current build on", state2: " explores different approaches for the UX. It is not going to be the actual application. The next phase is the alpha. Come back later.",
  privacy: "Privacy", license: "© 2026 OpenClapper · Apache 2.0",
  pp: {
    title: "Privacy", home: "Home",
    lede: "This page has no analytics, no advertising, no cookies and no form. It stores nothing about you.",
    hostingH: "Hosting", hosting: "openclapper.org runs on Cloudflare (Cloudflare, Inc.), which serves the page. Like every web server, Cloudflare processes your IP address and request metadata to deliver the page and to keep it reachable, and keeps these in its logs for a short time.",
    storageH: "Your browser's storage", storage: "The theme and the language are kept in your browser's local storage. Neither leaves your browser.",
    rightsH: "Your rights, and how to reach me",
    rights1: "If you wrote to me, you can ask at any time what is stored about you, or have it deleted: mail",
    responsible: "Responsible for this site: the maintainer of OpenClapper. Last updated 2026-11-03.",
  },
};
export type Dict = typeof en;

const de: Dict = {
  lang: "English", langTitle: "Read in English",
  brand: "OpenClapper",
  tagline: "Ein Open-Source-Tool zum Selbsthosten, um Filmproduktionen zu organisieren.",
  goalH: "Das Ziel",
  goal: [
    { h: "Passt sich der Produktion an", p: "Ein Toolset für die Organisation von Filmproduktionen, das sich den Bedürfnissen der einzelnen Produktion anpasst, nicht umgekehrt." },
    { h: "Ein Ökosystem", p: "Auf dem Handy und im Web, genutzt von allen Departments, von der Vorbereitung bis zum Drehtag." },
    { h: "Für jedes Set", p: "Vom Indie-Team bis zum professionellen Set: OpenClapper passt zu jeder Produktionsgröße, ohne dich zu überfordern." },
  ],
  stateH: "Wo es steht",
  state1: "Experimentierphase. Der aktuelle Build auf", state2: " probiert verschiedene Ansätze für die UX aus. Es handelt sich hier nicht um die eigentliche Anwendung. Die nächste Phase ist die Alpha. Schau später wieder vorbei.",
  privacy: "Datenschutz", license: "© 2026 OpenClapper · Apache 2.0",
  pp: {
    title: "Datenschutz", home: "Startseite",
    lede: "Diese Seite hat keine Analytics, keine Werbung, keine Cookies und kein Formular. Sie speichert nichts über dich.",
    hostingH: "Hosting", hosting: "openclapper.org läuft bei Cloudflare (Cloudflare, Inc.), das die Seite ausliefert. Wie jeder Webserver verarbeitet Cloudflare deine IP-Adresse und Anfragedaten, um die Seite auszuliefern und erreichbar zu halten, und behält sie kurze Zeit in seinen Protokollen.",
    storageH: "Der Speicher deines Browsers", storage: "Design und Sprache liegen im lokalen Speicher deines Browsers. Nichts davon verlässt deinen Browser.",
    rightsH: "Deine Rechte, und wie du mich erreichst",
    rights1: "Wenn du mir geschrieben hast, kannst du jederzeit erfragen, was über dich gespeichert ist, oder es löschen lassen: Mail an",
    responsible: "Verantwortlich für diese Seite: der Maintainer von OpenClapper. Zuletzt aktualisiert am 03.11.2026.",
  },
};

const DICTS: Record<Lang, Dict> = { en, de };

function stored(): Lang {
  try { const v = localStorage.getItem("lang"); if (v === "en" || v === "de") return v; } catch { /* no storage */ }
  return typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("de") ? "de" : "en";
}
let current: Lang = stored();
const listeners = new Set<(l: Lang) => void>();
function apply(l: Lang) { document.documentElement.lang = l; }
if (typeof document !== "undefined") apply(current);

export function setLang(l: Lang) {
  try { localStorage.setItem("lang", l); } catch { /* ignore */ }
  current = l;
  apply(l);
  for (const cb of listeners) cb(l);
}

/** The current dictionary and language as state; re-renders on a switch. */
export function useT(): [Dict, Lang, (l: Lang) => void] {
  const [lang, set] = useState(current);
  useEffect(() => { listeners.add(set); return () => { listeners.delete(set); }; }, []);
  return [DICTS[lang], lang, setLang];
}
