/**
 * The short page until the alpha (issue #8): one centred card with the logo, the goal, where the
 * project stands (with the link to the code), and one email field for a single mail when the alpha
 * starts. Strings from teaser.ts, English and German.
 */
import { LIMITS } from "@openclapper/home-vocab";
import { Banner, Button, Field, IconButton, Input, THEME_CYCLE, THEME_ICON, THEME_LABEL, useTheme } from "@openclapper/home-ui";
import { useEffect, useState } from "preact/hooks";
import { ApiError, post } from "./api.ts";
import { useT } from "./teaser.ts";
import { useTurnstile } from "./turnstile.ts";

export const CORE = "https://github.com/OpenClapper-dev/core";

/** The confirmation link lands on /?confirmed=yes|no#waitlist; the state is read once and the URL cleaned. */
function useConfirmed(): "yes" | "no" | null {
  const [state] = useState<"yes" | "no" | null>(() => {
    const v = new URLSearchParams(location.search).get("confirmed");
    return v === "yes" || v === "no" ? v : null;
  });
  useEffect(() => { if (state) history.replaceState(null, "", `${location.pathname}${location.hash}`); }, []);
  return state;
}

/** Language and theme, the two buttons on both pages. */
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

/** Three presentations of the goal to pick from (issue #8), ?goal=1|2|3 until one is chosen: list, tiles, statements. */
const goalStyle = (): "list" | "tiles" | "statements" => ({ "2": "tiles", "3": "statements" } as Record<string, "tiles" | "statements">)[new URLSearchParams(location.search).get("goal") ?? ""] ?? "list";

export function Teaser() {
  const [t] = useT();
  const confirmed = useConfirmed();
  const style = goalStyle();
  return (
    <div class="t">
      <Controls />
      <main class="card">
        <img class="logo" src="/icons/icon-512.png" alt="" width="96" height="96" />
        <h1>{t.brand}</h1>
        <p class="tagline">{t.tagline}</p>
        <section class="card__sec">
          <h2>{t.goalH}</h2>
          <ol class={`goals goals--${style}`}>
            {t.goal.map((g, i) => (
              <li class="goal" key={g.h}>
                <span class="goal__n num" aria-hidden="true">{style === "tiles" ? String(i + 1).padStart(2, "0") : i + 1}</span>
                <div class="goal__text"><h3>{g.h}</h3><p>{g.p}</p></div>
              </li>
            ))}
          </ol>
        </section>
        <section class="card__sec">
          <h2>{t.stateH}</h2>
          <p>{t.state1} <a href={CORE} rel="noopener">GitHub</a>{t.state2}</p>
        </section>
        <section class="card__sec">
          <h2>{t.notifyH}</h2>
          <p>{t.notifyP}</p>
          <Notify confirmed={confirmed} />
        </section>
      </main>
      <footer class="foot">
        <span>{t.license}</span>
        <a href={CORE} rel="noopener">GitHub</a>
        <a href="/privacy">{t.privacy}</a>
        <span class="num">v{__HOME_VERSION__} ({__HOME_COMMIT__})</span>
      </footer>
    </div>
  );
}
