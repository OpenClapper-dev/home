# OpenClapper home — agent guide

The public site at openclapper.org: an introduction page, a tester waiting list (double opt-in) and
a feature-request form, film lists with articles and stills by signed-in users, plus the owner's admin view. The app itself is in `OpenClapper-dev/core`;
this is the community space, and later the forum and job board live here too.

The owner talks to you in English.

## Read first

- `docs/README.md`: the docs index. `docs/architecture.md` first.
- Before changing a form, read `docs/forms.md`; update it (and `docs/api.md`) in the same commit when behaviour changes.
- Before changing film lists, articles, stills or sign-in, read `docs/lists.md`; same rule.

## Map

| Path | What |
| --- | --- |
| `apps/site/src` | The Worker: `index.ts` (entry, Access on `/admin`, the cron), `forms.ts` (the two forms + the confirmation link), `admin.ts`, `turnstile.ts`, `mail.ts`, `access.ts` + `http.ts` (copied from core's service-kit); film lists: `auth.ts` + `password.ts` (users, sessions), `signup.ts` (asking for an account), `deletion.ts` (deleting an account or an address), `community.ts`, `films.ts` (TMDB), `lists.ts`, `articles.ts`, `stills.ts` + `images.ts` (R2), `pages.ts` (the public pages), `validate.ts` |
| `apps/site/ui` | The pages (Vite, Preact): `index.html` + `src/doors.tsx` (the front page: two doors), `app.html` + `src/Teaser.tsx` and `src/teaser.ts` (the application's page at /app: the short page until the alpha), `src/Page.tsx` + `src/copy.ts` + `src/Waitlist.tsx` + `src/Requests.tsx` + `src/PersonFields.tsx` (the full page, parked for PR #7), `src/drafts.ts`, `src/turnstile.ts`; `admin/` + `src/admin/`; `read.html` + `community.html` + `join.html` + `me/` + `src/lists/` (film lists: the public page, the community page, the author's pages, `Editor.tsx`); `privacy.html`; `public/_headers` (CSP) |
| `apps/specimen` | `make specimen`: the design system's cards and the boards for prototypes, local only. The shell and the cards are **copied from core's `apps/specimen`** by `scripts/sync-design.mjs`; `src/boards`, `src/cards/site`, `main.tsx`, `registry.ts` and `design.ts` are this repository's own (`docs/development.md`) |
| `apps/site/migrations` | D1 schema, numbered, additive |
| `apps/site/test` | Route tests (vitest + the Cloudflare plugin, in workerd) |
| `packages/vocab` | Positions by department, the submission parsers, and lists, articles and the article document (`lists.ts`): what the page and the Worker must agree on |
| `packages/ui` | The design system: `src/design` is **copied from core's `packages/design`** by `scripts/sync-design.mjs` (see its README), plus this site's own layer (`site.css`, `components.tsx`, `theme.ts`) |

## Rules of the house

- **The design system is a copy.** `packages/ui/src/design` comes from core's `packages/design`; change it there and run `node scripts/sync-design.mjs`, never edit it here. `site.css`, `components.tsx` and `theme.ts` beside it are this repository's own (`docs/design.md`).
- **Shared rules go in `packages/vocab`** and the Worker validates with them.
- **Both forms are anonymous and behind Turnstile.** Nothing is stored before siteverify passed. The waiting list is double opt-in; the form never reveals whether an address is on the list.
- **Migrations**: production is live (first deploy 2026-11-03) and holds real people's addresses. A new numbered file for every change, never edit an applied one, and ask before anything destructive.
- **Articles are reviewed**: nothing an author writes in an article is public before the owner approved it (the approved copy in `live_*`); every public read uses that copy. The one exception is an author the owner marked as trusted (`users.trusted`), whose own publishing approves. Lists are not reviewed.
- **Film lists**: only the Worker calls TMDB, only for a signed-in author; public pages read our own data. An article body is a document of blocks (`packages/vocab`), never HTML or Markdown from a person. No editor or Markdown library.
- **Match the surrounding code**: terse doc comments on exported functions explaining *why*; plain CSS on the design tokens, never hard-coded colours; both themes (Light and Dark) must stay high contrast. No new dependencies without a reason.
- **One version** in the root `package.json`.
- **CI is a gate**: never pass `--admin` to `gh pr merge`; a red check is fixed, not bypassed.
- **Deploys are done by the owner** from GitHub Actions (`Deploy`), reading everything from the `production` environment (`docs/deploying.md`). Scripts read the environment, never a settings file. The tracked `wrangler.jsonc` is local-dev only: never put an account, database or Access id in it. Commit only when asked or when working through an agreed plan; work on a branch.

## Verify before you say "done"

```sh
make check   # lint, typecheck, unit and route tests, build dry runs: the same lane CI runs
```

For the API, `make dev` and `curl` against `localhost:8790` (the Turnstile test keys always pass locally; `.dev.vars` has the secret, `scripts/dev-init.sh` writes it). The admin view is at `localhost:5180/admin/` without a sign-in locally. Say what was and was not clicked through.
