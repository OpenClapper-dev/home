# OpenClapper home — agent guide

The public site at openclapper.org: an introduction page, a tester waiting list (double opt-in) and
a feature-request form, the owner's film lists, articles and stills (reached by their links only), plus the owner's admin view. The app itself is in `OpenClapper-dev/core`;
this is the community space, and later the forum and job board live here too.

The owner talks to you in English.

## Read first

- `docs/README.md`: the docs index. `docs/architecture.md` first.
- Before changing a form, read `docs/forms.md`; update it (and `docs/api.md`) in the same commit when behaviour changes.
- Before changing film lists, articles, stills, notes, projects or sign-in, read `docs/lists.md`; same rule.

## Map

| Path | What |
| --- | --- |
| `apps/site/src` | The Worker: `index.ts` (entry, Access on `/admin`, the cron), `forms.ts` (the two forms + the confirmation link), `admin.ts`, `turnstile.ts`, `mail.ts`, `access.ts` + `http.ts` (copied from core's service-kit); film lists: `auth.ts` + `password.ts` (users, sessions), `deletion.ts` (removing an address from the waiting list), `films.ts` (TMDB), `lists.ts`, `articles.ts`, `stills.ts` + `images.ts` (R2), `notes.ts` (notes on a film: markers), `projects.ts` (projects with episodes and their two galleries), `pages.ts` (the public pages), `validate.ts` |
| `apps/site/ui` | The pages (Vite, Preact): `index.html` + `src/Teaser.tsx` and `src/teaser.ts` (the front page: the short page until the alpha), `src/Page.tsx` + `src/copy.ts` + `src/Waitlist.tsx` + `src/Requests.tsx` + `src/PersonFields.tsx` (the full page, parked for PR #7), `src/drafts.ts`, `src/turnstile.ts`; `admin/` + `src/admin/`; `read.html` + `me/` + `src/lists/` (film lists: the public page, the author's pages, `Editor.tsx`, `Notes.tsx`, `Projects.tsx`); `privacy.html`; `public/_headers` (CSP) |
| `apps/specimen` | `make specimen`: the design system's cards and the boards for prototypes, local only. The shell and the cards are **copied from core's `apps/specimen`** by `scripts/sync-design.mjs`; `src/boards`, `src/cards/site`, `main.tsx`, `registry.ts` and `design.ts` are this repository's own (`docs/development.md`) |
| `apps/site/migrations` | D1 schema, numbered, additive |
| `apps/site/test` | Route tests (vitest + the Cloudflare plugin, in workerd) |
| `packages/vocab` | Positions by department, the submission parsers, lists, articles and the article document (`lists.ts`), the orders of a list (`orders.ts`), markers and the clock of the notes (`notes.ts`), and projects with the YouTube link of an episode (`projects.ts`): what the page and the Worker must agree on |
| `packages/ui` | The design system: `src/design` is **copied from core's `packages/design`** by `scripts/sync-design.mjs` (see its README), plus this site's own layer (`site.css`, `components.tsx`, `theme.ts`) |

## Rules of the house

- **The design system is a copy.** `packages/ui/src/design` comes from core's `packages/design`; change it there and run `node scripts/sync-design.mjs`, never edit it here. `site.css`, `components.tsx` and `theme.ts` beside it are this repository's own (`docs/design.md`).
- **Shared rules go in `packages/vocab`** and the Worker validates with them.
- **No registration, no review, no community page** (#33): the site's users are made by the owner in `/admin`, with their password, and nothing about an account is mailed (#44); an article is a draft until its author publishes it; nothing on the site links to a list or an article.
- **Nothing from another origin before the reader asks**: a page loads TMDB's posters and, on the forms, Turnstile; a project's film on YouTube only after a click on play (`youtube-nocookie.com`). A new origin goes into the CSP (`public/_headers`) and the privacy page (`teaser.ts`) in the same commit.
- **Both forms are anonymous and behind Turnstile.** Nothing is stored before siteverify passed. The waiting list is double opt-in; the form never reveals whether an address is on the list.
- **Migrations**: production is live (first deploy 2026-11-03) and holds real people's addresses. A new numbered file for every change, never edit an applied one, and ask before anything destructive. Production has `0001` to `0006` (deployed 2026-12-27); `0002` is what 0002 to 0007 of that time came to before any was deployed.
- **Film lists**: only the Worker calls TMDB, only for a signed-in author; public pages read our own data. An article body is a document of blocks (`packages/vocab`), never HTML or Markdown from a person. No editor or Markdown library. A list entry has a note or a commentary; a commentary is a document of markers and text (`commentary.ts`, #51), its markers copied from the notes once and never kept in step. Articles and lists do not relate to each other (#34). Watched, how often, and the rating are the film's for its user, not a list entry's (`user_films`, #50); every user has the list "Watched", which is never renamed or deleted. A list has one or more named orders (`orders.ts`, #60): the entries are stored in the main one, the one readers get; the others and every order's name are the author's alone.
- **Match the surrounding code**: terse doc comments on exported functions explaining *why*; plain CSS on the design tokens, never hard-coded colours; both themes (Light and Dark) must stay high contrast. No new dependencies without a reason.
- **One version** in the root `package.json`.
- **CI is a gate**: never pass `--admin` to `gh pr merge`; a red check is fixed, not bypassed.
- **Deploys are done by the owner** from GitHub Actions (`Deploy`), reading everything from the `production` environment (`docs/deploying.md`). Scripts read the environment, never a settings file. The tracked `wrangler.jsonc` is local-dev only: never put an account, database or Access id in it. Commit only when asked or when working through an agreed plan; work on a branch.

## Verify before you say "done"

```sh
make check   # lint, typecheck, unit and route tests, build dry runs: the same lane CI runs
```

For the API, `make dev` and `curl` against `localhost:8790` (the Turnstile test keys always pass locally; `.dev.vars` has the secret, `scripts/dev-init.sh` writes it). The admin view is at `localhost:5180/admin/` without a sign-in locally. Say what was and was not clicked through.
