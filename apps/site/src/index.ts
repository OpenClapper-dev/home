/**
 * openclapper.org in one Worker: the static pages (Workers assets), the forms' API under /api, film
 * lists, articles and stills for signed-in users (issue #16), and the owner's admin view under /admin. /admin, API and page alike, is reachable only through the Cloudflare
 * Access application on that path: the Worker verifies the Access JWT before it serves anything there.
 */
import { AccessError, verifyAccessJwt } from "./access.ts";
import { registerAdmin } from "./admin.ts";
import { registerArticles } from "./articles.ts";
import { registerCommunity } from "./community.ts";
import { crossSiteWrite, purgeExpiredSessions, registerAuth } from "./auth.ts";
import { purgeDeletionLinks, purgeUnconfirmed, registerDeletion } from "./deletion.ts";
import { refreshFilms, registerFilms } from "./films.ts";
import { registerForms } from "./forms.ts";
import { HttpError, json, Router } from "./http.ts";
import { registerLists } from "./lists.ts";
import { mailerFor, type Mailer } from "./mail.ts";
import { registerOverview } from "./overview.ts";
import { registerPages } from "./pages.ts";
import { registerSignup } from "./signup.ts";
import { registerStills } from "./stills.ts";
import { registerThread } from "./thread.ts";
import { FieldError } from "./validate.ts";

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  /** The stills library (stills.ts): private, served by the Worker under /media. */
  MEDIA: R2Bucket;
  /** Secret: TMDB's API Read Access Token, or its short API Key (films.ts). Without it there is no film search (locally: a fixture). */
  TMDB_TOKEN?: string;
  /** Secret: Resend.s API key, the sender of the confirmation mail (docs/deploying.md). Without it every send fails. */
  RESEND_API_KEY?: string;
  /** Tests only: a mailer in place of Resend. */
  MAILER?: Mailer;
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_AUD: string;
  SITE_URL: string;
  MAIL_FROM: string;
  /** Secret: the Turnstile widget's secret key. Without it every form submission is refused. */
  TURNSTILE_SECRET?: string;
  /**
   * Local development only (gitignored `.dev.vars`): no Access in front of /admin, every request there is
   * `admin@localhost`. Honoured only for requests to localhost / 127.0.0.1, so a var set by mistake on a
   * deployment opens nothing.
   */
  ADMIN_DEV_BYPASS?: string;
}

export interface Ctx {
  env: Env;
  request: Request;
  url: URL;
  /** The operator, from the Access JWT; "" outside /admin. */
  admin: string;
  /** Local development (ADMIN_DEV_BYPASS, on localhost): no Access, and Turnstile.s test key is accepted. */
  local: boolean;
  /** Sends the confirmation mail (mail.ts). */
  mail: Mailer;
}

export const router = new Router<Ctx>();
registerForms(router);
registerAdmin(router);
registerAuth(router);
registerFilms(router);
registerLists(router);
registerArticles(router);
registerStills(router);
registerPages(router);
registerCommunity(router);
registerSignup(router);
registerOverview(router);
registerThread(router);
registerDeletion(router);

const isLocal = (url: URL) => url.hostname === "localhost" || url.hostname === "127.0.0.1";

async function operator(request: Request, local: boolean, env: Env): Promise<string> {
  if (local) return "admin@localhost";
  const id = await verifyAccessJwt(request, env);
  return id.email || `service:${id.serviceTokenId}`;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const isAdmin = url.pathname === "/admin" || url.pathname.startsWith("/admin/");
    const local = env.ADMIN_DEV_BYPASS === "true" && isLocal(url);
    try {
      if (crossSiteWrite(request)) throw new HttpError(403, "cross-site request refused");
      // The author's pages are one static page under every /me/... address; the page reads the path (ui/src/lists/route.ts).
      const reading = request.method === "GET" || request.method === "HEAD";
      if (reading && (url.pathname === "/me" || url.pathname.startsWith("/me/"))) return env.ASSETS.fetch(new Request(new URL("/me/", url), request));
      // The community page likewise: /community, /community/lists and /community/articles are one static page.
      if (reading && url.pathname.startsWith("/community/")) return env.ASSETS.fetch(new Request(new URL("/community", url), request));
      let admin = "";
      if (isAdmin) {
        try {
          admin = await operator(request, local, env);
        } catch (err) {
          // The reason goes to the log only: it would tell a prober which check to work on.
          if (err instanceof AccessError) {
            console.warn(`admin: refused (${err.message})`);
            return json({ error: "unauthorized" }, 401);
          }
          throw err;
        }
        // The admin page itself: a static asset, served only after the check above.
        if (!url.pathname.startsWith("/admin/api/")) return env.ASSETS.fetch(request);
      }
      return await router.handle(request.method, url.pathname, { env, request, url, admin, local, mail: mailerFor(env, local) });
    } catch (err) {
      if (err instanceof FieldError) return json({ error: err.message, field: err.field }, 400);
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      console.error("unhandled", err);
      return json({ error: "internal error" }, 500);
    }
  },

  /** Weekly: film snapshots stay younger than TMDB's 6 months, expired sessions, deletion links and unconfirmed sign-ups go. */
  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    await purgeExpiredSessions(env);
    await purgeDeletionLinks(env);
    console.log(`cron: ${await purgeUnconfirmed(env)} unconfirmed sign-ups removed`);
    const r = await refreshFilms(env);
    console.log(`cron: ${r.refreshed} films refreshed, ${r.removed} removed`);
  },
} satisfies ExportedHandler<Env>;
