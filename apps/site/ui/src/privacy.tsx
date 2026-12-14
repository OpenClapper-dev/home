import { render } from "preact";
import "@openclapper/home-ui";
import "./teaser.css";
import { Controls, CORE } from "./Teaser.tsx";
import { useT } from "./teaser.ts";

const CONTACT = "hello@openclapper.org";

/** The short page's privacy page, in the chosen language: one form, one address stored. */
function Privacy() {
  const [t] = useT();
  const p = t.pp;
  document.title = `${p.title} · OpenClapper`;
  return (
    <>
      <main class="pp">
        <div class="pp__top">
          <a class="pp__brand" href="/"><img src="/icons/favicon.svg" alt="" width="22" height="22" />OpenClapper</a>
          <Controls />
        </div>
        <article class="prose">
          <h1>{p.title}</h1>
          <p class="lede">{p.lede}</p>
          <h2>{p.hostingH}</h2><p>{p.hosting}</p>
          <h2>{p.botH}</h2><p>{p.bot}</p>
          <h2>{p.listH}</h2><p>{p.list1}</p><p>{p.list2}</p>
          <h2>{p.filmsH}</h2><p>{p.films1}</p><p>{p.films3}</p><p>{p.films2}</p>
          <h2>{p.storageH}</h2><p>{p.storage}</p>
          <h2>{p.rightsH}</h2>
          <p>{p.rights1} <a href={`mailto:${CONTACT}`}>{CONTACT}</a>. {p.rights2}</p>
          <p class="meta">{p.responsible}</p>
        </article>
      </main>
      <footer class="foot"><span>{t.license}</span><a href={CORE} rel="noopener">GitHub</a><a href="/">{p.home}</a></footer>
    </>
  );
}

render(<Privacy />, document.getElementById("app")!);
