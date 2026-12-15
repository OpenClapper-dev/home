# Architecture

One Cloudflare Worker (`apps/site`) on openclapper.org:

| Path | What | Who |
| --- | --- | --- |
| `/` | The front page: two doors, to the application's page and into the community | everyone |
| `/app`, `/privacy`, `/icons/…` | The application's page (the short page with the alpha notification) and the other static pages (Workers assets, built by Vite from `apps/site/ui`) | everyone |
| `/join`, `/api/signup`, `/api/signup/confirm/:token` | Asking for a community account: a form behind Turnstile, the email confirmed through a link; the owner decides in `/admin` | everyone, bots filtered |
| `/community`, `/community/lists`, `/community/articles` | The community page: published lists and articles, newest first (one static page, reading `/api/community/*`) | everyone |
| `/api/waitlist`, `/api/requests` | The two forms (POST, JSON, Turnstile token inside) | everyone, bots filtered |
| `/api/waitlist/confirm/:token` | The link in the confirmation mail | whoever has the mail |
| `/list/<id>`, `/article/<id>` | A published film list or article: one static page (`ui/read.html`), served by the Worker under both, the title written into it | everyone |
| `/api/lists/:id`, `/api/articles/:id`, `/media/stills/…`, `/media/covers/…` | What those pages read: the list or article, and the images from R2 (public only while what shows them is) | everyone |
| `/me/...`, `/api/auth/*`, `/api/me/*` | The author's pages (one static page under every `/me/` address: lists, articles, stills, account) and their API: lists, articles, stills, film search | a signed-in user (session cookie) |
| `/admin/`, `/admin/api/*` | The owner's view and its API | only through the Cloudflare Access application on `/admin` |

**Storage**: D1 (`openclapper-home`), three tables (`apps/site/migrations`): `waitlist`, `requests`, `request_entries`. Until the contribution phase only `waitlist` fills, with email-only rows from the short page.

**Film lists** (docs/lists.md): the site's own users (email and password, created by the owner in `/admin`, separate from the Studio's), film snapshots from TMDB (`films`), lists, articles and the stills library. Their tables are in `0002_lists.sql`, the count of failed sign-ins in `0003_login_failures.sql`, the links that confirm a deletion in `0004_deletion_links.sql`; the stills' images are in R2 (`MEDIA`), private, served by the Worker. TMDB is called only by the Worker, only for a signed-in author; a weekly cron refreshes snapshots before TMDB's 6-month limit.

**Mail**: Resend's REST API (`mail.ts`, the `RESEND_API_KEY` secret); the only mail is the waiting list's confirmation link. The sender domain is verified at Resend once (docs/deploying.md). Locally without a key the Worker logs the mail.

**Bot check**: Cloudflare Turnstile. The widget runs on both forms; the Worker verifies the token with siteverify (action and hostname checked) before it touches the database.

**Admin**: the Worker verifies the Access JWT (`Cf-Access-Jwt-Assertion`) on everything under `/admin`, the page included, with the same code as core's admin plane. Locally there is no Access; `.dev.vars` sets `ADMIN_DEV_BYPASS`, honoured only for requests to localhost.

**Shared code**: `packages/vocab` (positions, submission parsing) is imported by the page and the Worker. `packages/ui` is the design system, copied from core (docs/design.md).

**The pages** are Preact, built with Vite, seven entries: the front page, the application's page, the community page, the privacy page, the admin view, the public list and article page, the author's pages. The theme (Sun / Set) is set before first paint by an inline script, allowed by hash in the CSP (`apps/site/ui/public/_headers`; `scripts/csp-hash.mjs` keeps the two in step).
