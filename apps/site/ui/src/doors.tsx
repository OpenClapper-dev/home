/**
 * The front page: two doors and nothing else. One leads to the application's page (/app: what the
 * project is, where it stands, the alpha notification), the other into the community (/community:
 * film lists and articles). Strings from teaser.ts.
 */
import { Icon } from "@openclapper/home-ui";
import { render } from "preact";
import "./teaser.css";
import { Controls, CORE } from "./Teaser.tsx";
import { t } from "./teaser.ts";

function Doors() {
  return (
    <div class="t">
      <Controls />
      <main class="doors">
        <img class="logo" src="/icons/icon-512.png" alt="" width="72" height="72" />
        <h1>{t.brand}</h1>
        <p class="tagline">{t.doorsLine}</p>
        <div class="doors__pair">
          <a class="door" href="/app">
            {/* The three applications: the Studio in front, Admin and the phone app behind it. */}
            <span class="door__art door__art--apps" aria-hidden="true"><img src="/icons/admin.svg" alt="" /><img src="/icons/phone.svg" alt="" /><img src="/icons/studio.svg" alt="" /></span>
            <h2>{t.doorApp}</h2>
            <p>{t.doorAppText}</p>
            <span class="door__go">{t.doorAppGo}<Icon name="arrow-right" /></span>
          </a>
          <a class="door" href="/community">
            <span class="door__art" aria-hidden="true"><img src="/icons/community.svg" alt="" /></span>
            <h2>{t.doorCommunity}</h2>
            <p>{t.doorCommunityText}</p>
            <span class="door__go">{t.doorCommunityGo}<Icon name="arrow-right" /></span>
          </a>
        </div>
      </main>
      <footer class="foot">
        <span>{t.license}</span>
        <a href={CORE} rel="noopener">GitHub</a>
        <a href="/privacy">{t.privacy}</a>
        <span class="oc-tnum">v{__HOME_VERSION__} ({__HOME_COMMIT__})</span>
      </footer>
    </div>
  );
}

render(<Doors />, document.getElementById("app")!);
