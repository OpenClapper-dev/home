/**
 * The short page until the alpha (issue #8), now the application's page at /app: every string of it,
 * of the front page's two doors and of the privacy page, in English and German. `en` is the source of the keys; `de` must carry every one. The choice
 * is kept in localStorage ("lang"), first guessed from the browser, switched by the button on the
 * page and mirrored on <html lang>. The full page's strings stay in copy.ts for later (PR #7).
 */
import { useEffect, useState } from "preact/hooks";

export type Lang = "en" | "de";

const en = {
  lang: "Deutsch", langTitle: "Auf Deutsch lesen",
  brand: "OpenClapper",
  tagline: "An open-source, self-hostable tool for organising film productions.",
  doorsLine: "An open-source tool for organising film productions, and the people around it.",
  doorApp: "The application", doorAppText: "Self-hosted, open-source ecosystem for filmmaking.", doorAppGo: "About the application",
  doorCommunity: "The community", doorCommunityText: "Film lists and articles by the people who make and watch films.", doorCommunityGo: "Into the community",
  goalH: "The goal",
  goal: [
    { h: "Bends to the production", p: "A toolset for organising film productions that adapts to the needs of each production, not the other way around." },
    { h: "One ecosystem", p: "On mobile and on the web, used by every department, from prep to shooting day." },
    { h: "For every set", p: "From an indie crew to a professional set: OpenClapper accommodates any production size without overwhelming you." },
  ],
  stateH: "Where it stands",
  state1: "Experimentation phase. The current build on", state2: " explores different approaches for the UX. It is not going to be the actual application. The next phase is the alpha. Come back later, or sign up for a notification.",
  notifyH: "Want to be notified when the alpha starts?",
  notifyP: "Leave your email and you get a single mail when the alpha starts.",
  email: "Email", submit: "Notify me",
  fine: "Double opt-in: nothing is kept until you confirm.",
  botWait: "The bot check has not finished yet; give it a moment.", botFailed: "The bot check could not load", reload: "Reload the page and try again.",
  doneTitle: "One more step: confirm your email", done: (email: string) => `We sent a link to ${email}. Open it within 7 days and you are on the list. No mail? Check the spam folder, then try again in ten minutes.`,
  confirmedTitle: "You are on the list", confirmed: "Thanks for confirming. One mail when the alpha starts, nothing before.",
  alreadyTitle: "You are already on the list", already: "This link was used before and your email is confirmed. Nothing more to do.",
  expiredTitle: "That link does not work any more", expired: "It is older than 7 days or unknown. Leave your email again and a fresh one comes right away.",
  privacy: "Privacy", license: "© 2026 OpenClapper · Apache 2.0",
  pp: {
    title: "Privacy", home: "Home",
    lede: "This site has no analytics and no advertising. It stores the email address you leave in its one form, and what signed-in authors publish. The only cookie is the session cookie of a signed-in author.",
    hostingH: "Hosting", hosting: "openclapper.org runs on Cloudflare (Cloudflare, Inc.), which serves the page and stores the addresses in a database on its network. The one confirmation mail is sent through Resend (Resend, Inc.), which processes your address and the mail to deliver it. Like every web server, Cloudflare processes your IP address and request metadata to deliver the page and to keep it reachable, and keeps these in its logs for a short time.",
    botH: "The bot check", bot: "The form carries Cloudflare Turnstile, which tells humans and bots apart without a puzzle. It runs in your browser and sends Cloudflare a few signals about the browser and the request, including your IP address. Your address does not go into that check.",
    listH: "The notification list",
    list1: "Stored: your email address, nothing else. It is used to send you one confirmation mail right away and, later, one mail when the alpha starts. It is not shared, sold or used for anything else.",
    list2: "An address that is not confirmed within seven days is deleted. A confirmed address stays until the mail went out or until you ask for it to be removed.",
    filmsH: "Film lists and articles",
    films1: "Pages of film lists and articles show film data from TMDB (themoviedb.org), stored on this site. The posters on them are loaded from TMDB's image server (image.tmdb.org): your browser asks that server for the pictures, so TMDB and its content network see your IP address and which poster was asked for. Stills in articles come from this site.",
    films3: "Asking for an account stores your email address, the username you chose, what you wrote about why you want to join, and whether you work in filmmaking. The email address is confirmed through one mail (sent through Resend); the maintainer then reads the request and writes to you. A request whose email is not confirmed within seven days is deleted; a request that was turned down is deleted on request, an approved one becomes your account.",
    films2: "Authors have an account made by the site's owner: an email address, a display name and a password, stored as a hash. Signing in sets one cookie that holds the session and nothing else. A failed sign-in is counted for 15 minutes to slow down password guessing, under a hash of the email address tried and a hash of your IP address; after that the entry is deleted. Lists, articles and stills an author publishes are public under the author's display name until the author removes them.",
    storageH: "Your browser's storage", storage: "The theme and the language are kept in your browser's local storage. Neither leaves your browser.",
    rightsH: "Your rights, and how to reach me",
    rights1: "You can ask at any time what is stored about you, or have it deleted: mail", rights2: "Removal from the list is immediate.",
    responsible: "Responsible for this site: the maintainer of OpenClapper. Last updated 2026-12-14.",
  },
};
export type Dict = typeof en;

const de: Dict = {
  lang: "English", langTitle: "Read in English",
  brand: "OpenClapper",
  tagline: "Ein Open-Source-Tool zum Selbsthosten, um Filmproduktionen zu organisieren.",
  doorsLine: "Ein Open-Source-Tool, um Filmproduktionen zu organisieren, und die Menschen drumherum.",
  doorApp: "Die Anwendung", doorAppText: "Selbst gehostetes Open-Source-Ökosystem fürs Filmemachen.", doorAppGo: "Über die Anwendung",
  doorCommunity: "Die Community", doorCommunityText: "Filmlisten und Artikel von Menschen, die Filme machen und schauen.", doorCommunityGo: "In die Community",
  goalH: "Das Ziel",
  goal: [
    { h: "Passt sich der Produktion an", p: "Ein Toolset für die Organisation von Filmproduktionen, das sich den Bedürfnissen der einzelnen Produktion anpasst, nicht umgekehrt." },
    { h: "Ein Ökosystem", p: "Auf dem Handy und im Web, genutzt von allen Departments, von der Vorbereitung bis zum Drehtag." },
    { h: "Für jedes Set", p: "Vom Indie-Team bis zum professionellen Set: OpenClapper passt zu jeder Produktionsgröße, ohne dich zu überfordern." },
  ],
  stateH: "Wo es steht",
  state1: "Experimentierphase. Der aktuelle Build auf", state2: " probiert verschiedene Ansätze für die UX aus. Es handelt sich hier nicht um die eigentliche Anwendung. Die nächste Phase ist die Alpha. Schau später wieder vorbei, oder lass dich benachrichtigen.",
  notifyH: "Willst du erfahren, wenn die Alpha beginnt?",
  notifyP: "Hinterlass deine E-Mail-Adresse, und du bekommst eine einzige Mail, wenn die Alpha beginnt.",
  email: "E-Mail", submit: "Benachrichtige mich",
  fine: "Double Opt-in: Nichts wird gespeichert, bis du bestätigst.",
  botWait: "Die Bot-Prüfung ist noch nicht fertig; einen Moment bitte.", botFailed: "Die Bot-Prüfung konnte nicht geladen werden", reload: "Lade die Seite neu und versuch es noch einmal.",
  doneTitle: "Noch ein Schritt: Bestätige deine E-Mail", done: (email: string) => `Wir haben einen Link an ${email} geschickt. Öffne ihn innerhalb von 7 Tagen, dann stehst du auf der Liste. Keine Mail? Schau in den Spam-Ordner und versuch es in zehn Minuten noch einmal.`,
  confirmedTitle: "Du stehst auf der Liste", confirmed: "Danke fürs Bestätigen. Eine Mail, wenn die Alpha beginnt, vorher nichts.",
  alreadyTitle: "Du stehst schon auf der Liste", already: "Dieser Link wurde schon benutzt, deine E-Mail ist bestätigt. Es gibt nichts mehr zu tun.",
  expiredTitle: "Dieser Link funktioniert nicht mehr", expired: "Er ist älter als 7 Tage oder unbekannt. Hinterlass deine Adresse noch einmal, dann kommt sofort ein neuer.",
  privacy: "Datenschutz", license: "© 2026 OpenClapper · Apache 2.0",
  pp: {
    title: "Datenschutz", home: "Startseite",
    lede: "Diese Seite hat keine Analytics und keine Werbung. Sie speichert die E-Mail-Adresse, die du in ihrem einen Formular hinterlässt, und was angemeldete Autorinnen und Autoren veröffentlichen. Das einzige Cookie ist das Sitzungs-Cookie angemeldeter Autorinnen und Autoren.",
    hostingH: "Hosting", hosting: "openclapper.org läuft bei Cloudflare (Cloudflare, Inc.), das die Seite ausliefert und die Adressen in einer Datenbank in seinem Netz speichert. Die eine Bestätigungsmail wird über Resend (Resend, Inc.) verschickt, das deine Adresse und die Mail zur Zustellung verarbeitet. Wie jeder Webserver verarbeitet Cloudflare deine IP-Adresse und Anfragedaten, um die Seite auszuliefern und erreichbar zu halten, und behält sie kurze Zeit in seinen Protokollen.",
    botH: "Die Bot-Prüfung", bot: "Das Formular trägt Cloudflare Turnstile, das Menschen und Bots ohne Rätsel unterscheidet. Es läuft in deinem Browser und schickt Cloudflare ein paar Signale über Browser und Anfrage, darunter deine IP-Adresse. Deine Adresse fließt nicht in diese Prüfung ein.",
    listH: "Die Benachrichtigungsliste",
    list1: "Gespeichert: deine E-Mail-Adresse, sonst nichts. Sie wird benutzt, um dir sofort eine Bestätigungsmail zu schicken und später eine Mail, wenn die Alpha beginnt. Sie wird nicht weitergegeben, verkauft oder für anderes verwendet.",
    list2: "Eine Adresse, die nicht innerhalb von sieben Tagen bestätigt wird, wird gelöscht. Eine bestätigte Adresse bleibt, bis die Mail verschickt wurde oder du um Löschung bittest.",
    filmsH: "Filmlisten und Artikel",
    films1: "Seiten mit Filmlisten und Artikeln zeigen Filmdaten von TMDB (themoviedb.org), die auf dieser Seite gespeichert sind. Die Filmplakate darauf werden vom Bildserver von TMDB (image.tmdb.org) geladen: Dein Browser fragt die Bilder dort an, TMDB und sein Content-Netzwerk sehen also deine IP-Adresse und welches Plakat angefragt wurde. Standbilder in Artikeln kommen von dieser Seite.",
    films3: "Wer um ein Konto bittet, hinterlässt seine E-Mail-Adresse, den gewählten Benutzernamen, den eigenen Text dazu, warum er oder sie mitmachen möchte, und ob er oder sie in der Filmbranche arbeitet. Die E-Mail-Adresse wird über eine Mail bestätigt (verschickt über Resend); danach liest der Maintainer die Anfrage und meldet sich. Eine Anfrage, deren Adresse nicht innerhalb von sieben Tagen bestätigt wird, wird gelöscht; eine abgelehnte Anfrage wird auf Wunsch gelöscht, aus einer angenommenen wird dein Konto.",
    films2: "Autorinnen und Autoren haben ein Konto, das der Betreiber der Seite anlegt: eine E-Mail-Adresse, einen Anzeigenamen und ein Passwort, gespeichert als Hash. Die Anmeldung setzt ein Cookie, das die Sitzung enthält und sonst nichts. Eine fehlgeschlagene Anmeldung wird 15 Minuten lang gezählt, um das Erraten von Passwörtern zu bremsen: unter einem Hash der versuchten E-Mail-Adresse und einem Hash deiner IP-Adresse; danach wird der Eintrag gelöscht. Veröffentlichte Listen, Artikel und Standbilder sind unter dem Anzeigenamen öffentlich, bis sie entfernt werden.",
    storageH: "Der Speicher deines Browsers", storage: "Design und Sprache liegen im lokalen Speicher deines Browsers. Nichts davon verlässt deinen Browser.",
    rightsH: "Deine Rechte, und wie du mich erreichst",
    rights1: "Du kannst jederzeit erfragen, was über dich gespeichert ist, oder es löschen lassen: Mail an", rights2: "Die Streichung von der Liste erfolgt sofort.",
    responsible: "Verantwortlich für diese Seite: der Maintainer von OpenClapper. Zuletzt aktualisiert am 14.12.2026.",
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
