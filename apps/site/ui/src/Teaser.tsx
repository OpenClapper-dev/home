/**
 * The short page until the contribution phase (issue #8): the logo, the goal, where the project
 * stands, one email field, the code link marked experimental. Three layouts to choose from, picked by
 * the path (/1, /2, /3; / shows the first): "card" (one centred card), "split" (two columns), "poster"
 * (an inverted band with the logo, then goal and form side by side). Strings from teaser.ts.
 */
import { LIMITS } from "@openclapper/home-vocab";
import { Banner, Button, Field, IconButton, Input, LinkButton, THEME_CYCLE, THEME_ICON, THEME_LABEL, useTheme } from "@openclapper/home-ui";
import { useEffect, useState } from "preact/hooks";
import { ApiError, post } from "./api.ts";
import { useT } from "./teaser.ts";
import { useTurnstile } from "./turnstile.ts";

export const CORE = "https://github.com/OpenClapper-dev/core";
export type Variant = "card" | "split" | "poster";
const VARIANTS: Record<string, Variant> = { "/1": "card", "/2": "split", "/3": "poster" };
/** The layout from the path; the first one on /. */
export const variantFromPath = (): Variant => VARIANTS[location.pathname.replace(/\.html$/, "")] ?? "card";

/** The confirmation link lands on /?confirmed=yes|no#waitlist; the state is read once and the URL cleaned. */
function useConfirmed(): "yes" | "no" | null {
  const [state] = useState<"yes" | "no" | null>(() => {
    const v = new URLSearchParams(location.search).get("confirmed");
    return v === "yes" || v === "no" ? v : null;
  });
  useEffect(() => { if (state) history.replaceState(null, "", `${location.pathname}${location.hash}`); }, []);
  return state;
}

/** Language and theme, the two buttons every layout carries. */
export function Controls() {
  const [theme, setTheme] = useTheme();
  const [t, lang, setLang] = useT();
  return (
    <div class="ctl">
      <Button kind="ghost" size="sm" icon="translate" title={t.langTitle} aria-label={t.langTitle} lang={lang === "en" ? "de" : "en"} onClick={() => setLang(lang === "en" ? "de" : "en")}>{t.lang}</Button>
      <IconButton icon={THEME_ICON[theme]} label={THEME_LABEL[theme]} onClick={() => setTheme(THEME_CYCLE[theme])} />
    </div>
  );
}

/** The one form: an email, the bot check, the double opt-in. */
function Notify({ confirmed }: { confirmed: "yes" | "no" | null }) {
  const [t] = useT();
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const ts = useTurnstile("notify");
  const submit = async (e: Event) => {
    e.preventDefault();
    if (!ts.token) { setErrors({ turnstile: t.botWait }); return; }
    setBusy(true);
    setErrors({});
    try {
      await post("/api/notify", { email, turnstile: ts.token });
      setDone(email);
      setEmail("");
    } catch (err) {
      const a = err as ApiError;
      setErrors({ [a.field ?? "form"]: a.message });
    } finally {
      setBusy(false);
      ts.reset();
    }
  };
  if (done) return <Banner kind="ok" title={t.doneTitle} role="status">{t.done(done)}</Banner>;
  return (
    <form class="notify" id="waitlist" onSubmit={submit} noValidate>
      {confirmed === "yes" && <Banner kind="ok" title={t.confirmedTitle} role="status">{t.confirmed}</Banner>}
      {confirmed === "no" && <Banner kind="warn" title={t.expiredTitle} role="alert">{t.expired}</Banner>}
      <div class="notify__row">
        <Field label={t.email} required error={errors.email}>
          {(id, invalid) => <Input id={id} invalid={invalid} type="email" autoComplete="email" required maxLength={LIMITS.email} value={email} onInput={(e) => setEmail(e.currentTarget.value)} />}
        </Field>
        <Button type="submit" loading={busy}>{t.submit}</Button>
      </div>
      <div class="turnstile" ref={ts.ref} />
      {(errors.turnstile || errors.form || ts.failed) && <Banner kind="danger" title={errors.form ?? errors.turnstile ?? t.botFailed} role="alert">{ts.failed && !errors.form ? t.reload : undefined}</Banner>}
      <p class="notify__fine">{t.fine} <a href="/privacy">{t.privacy}</a></p>
    </form>
  );
}

const Logo = ({ size }: { size: number }) => <img class="logo" src="/icons/icon-512.png" alt="" width={size} height={size} />;

function Foot() {
  const [t] = useT();
  return (
    <footer class="foot">
      <span>{t.license}</span>
      <a href={CORE} rel="noopener">GitHub</a>
      <a href="/privacy">{t.privacy}</a>
      <span class="num">v{__HOME_VERSION__} ({__HOME_COMMIT__})</span>
    </footer>
  );
}

export function Teaser({ variant }: { variant: Variant }) {
  const [t] = useT();
  const confirmed = useConfirmed();
  const code = (
    <div class="code">
      <h2>{t.codeH}</h2>
      <p>{t.code}</p>
      <LinkButton href={CORE} kind="secondary" size="sm" icon="github" rel="noopener">{t.codeLink}</LinkButton>
    </div>
  );

  if (variant === "card") {
    return (
      <div class="t t--card">
        <Controls />
        <main class="card">
          <Logo size={96} />
          <h1>{t.brand}</h1>
          <p class="tagline">{t.tagline}</p>
          <p class="goal">{t.goal}</p>
          <section class="card__state"><h2>{t.stateH}</h2><p>{t.state}</p></section>
          <section class="card__notify"><h2>{t.notifyH}</h2><p>{t.notifyP}</p><Notify confirmed={confirmed} /></section>
          {code}
        </main>
        <Foot />
      </div>
    );
  }

  if (variant === "split") {
    return (
      <div class="t t--split">
        <Controls />
        <main class="split">
          <section class="split__intro">
            <Logo size={128} />
            <h1>{t.brand}</h1>
            <p class="tagline">{t.tagline}</p>
            <p class="goal">{t.goal}</p>
            {code}
          </section>
          <section class="split__side">
            <div class="panel">
              <h2>{t.stateH}</h2>
              <p>{t.state}</p>
            </div>
            <div class="panel panel--notify">
              <h2>{t.notifyH}</h2>
              <p>{t.notifyP}</p>
              <Notify confirmed={confirmed} />
            </div>
          </section>
        </main>
        <Foot />
      </div>
    );
  }

  return (
    <div class="t t--poster">
      <header class="poster">
        <Controls />
        <Logo size={160} />
        <h1>{t.brand}</h1>
        <p class="tagline">{t.tagline}</p>
      </header>
      <main class="poster__body">
        <section class="poster__col">
          <h2>{t.stateH}</h2>
          <p class="goal">{t.goal}</p>
          <p>{t.state}</p>
          {code}
        </section>
        <section class="poster__col poster__col--notify">
          <h2>{t.notifyH}</h2>
          <p>{t.notifyP}</p>
          <Notify confirmed={confirmed} />
        </section>
      </main>
      <Foot />
    </div>
  );
}
