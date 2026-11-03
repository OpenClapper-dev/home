/**
 * The short page until the alpha (issue #8): one centred card with the logo, the goal and where the
 * project stands, with the link to the code. No form for now (issue #12): the confirmation mail of the
 * double opt-in needs a sending provider first. Strings from teaser.ts, English and German.
 */
import { Button, IconButton, THEME_CYCLE, THEME_ICON, THEME_LABEL, useTheme } from "@openclapper/home-ui";
import { useT } from "./teaser.ts";

export const CORE = "https://github.com/OpenClapper-dev/core";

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

export function Teaser() {
  const [t] = useT();
  return (
    <div class="t">
      <Controls />
      <main class="card">
        <img class="logo" src="/icons/icon-512.png" alt="" width="96" height="96" />
        <h1>{t.brand}</h1>
        <p class="tagline">{t.tagline}</p>
        <section class="card__sec">
          <h2>{t.goalH}</h2>
          <ul class="goals">
            {t.goal.map((g) => <li class="goal" key={g.h}><h3>{g.h}</h3><p>{g.p}</p></li>)}
          </ul>
        </section>
        <section class="card__sec">
          <h2>{t.stateH}</h2>
          <p>{t.state1} <a href={CORE} rel="noopener">GitHub</a>{t.state2}</p>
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
