# Development

```sh
make init    # writes apps/site/.dev.vars (ADMIN_DEV_BYPASS, the Turnstile test secret), the Worker types, the local D1 schema
make dev     # Worker on :8790 (its inspector on :9240), page on :5180 (Vite proxies /api and /admin/api to the Worker; core keeps 8787, 8788, 9229, 9230, 5173 to 5175 and 8081)
make specimen # the design system's cards and the boards (prototypes) on :5185, no Worker needed (below)
make seed    # with `make dev` running: a real film list (108 westerns, scripts/seed/westerns.json) in the local D1, fetched from TMDB; SEED_USER=<email> puts it under a local user of yours
```

Locally there is no Access: `/admin/` is open (`admin@localhost`). The forms use Cloudflare's visible
Turnstile test key, which always passes. The confirmation mail is not sent: without a `RESEND_API_KEY` in `.dev.vars` the Worker logs the
message in its output; copy the link from there to confirm. With a key it really sends through Resend.

Film lists (docs/lists.md): make a user in the admin view (`localhost:5180/admin/#users`: email, name, password), sign in at `localhost:5180/me`. `make seed` without `SEED_USER` makes its own user and says its password. Without a `TMDB_TOKEN`
in `apps/site/.dev.vars` the film search answers from eight sample films (without posters); with one (a line
`TMDB_TOKEN=…`, then restart `make dev`) it asks TMDB and the posters show.
Stills go to the local R2 that `wrangler dev` simulates (`.wrangler/state`). After pulling a new migration:
`pnpm -C apps/site exec wrangler d1 migrations apply DB --local` (`make init` does it too).

A checkout from before #33 has migrations 0002 to 0007 applied locally, which are one file now: delete
`apps/site/.wrangler/state` and run `make init` (the local lists, users and stills go with it; `make seed`
brings the westerns back).

## The specimen app

`make specimen` (`apps/specimen`, <http://localhost:5185>, no Worker needed) is two things, as in core:

- **Cards**: the design system as it is copied here, each card in Light and Dark, and under "Site" this
  repository's own layer (`packages/ui/src`: `components.tsx`, the site scale).
- **Boards**: the place for prototypes. A new page or a change to one is built here first, on fake data,
  and handed over as a link to a board or a frame.

The shell is core's and a copy like the design system: `src/board`, `src/kit.tsx`, `src/specimen.css` and
the cards under `src/cards` except `site/` come from core's `apps/specimen` through
`node scripts/sync-design.mjs` and are never edited here. This repository's own: `src/main.tsx`,
`src/registry.ts` (the list of cards), `src/design.ts` (what the copied files import as
`@openclapper/design`), `src/cards/site` and `src/boards`.

**A board** is a surface to pan and zoom, holding frames that run real code. One file per board,
`apps/specimen/src/boards/<id>.tsx` (the file name is the id; an optional `<id>.css` beside it, its
classes with a prefix of the board's own, since every board's CSS loads on every page). It is found by
itself and listed under "Boards".

```tsx
import { defineBoard, useParam } from "../board";

export default defineBoard({
  name: "Notes",
  rows: [{ heading: "…", note: <p>What to look at.</p>, frames: [
    { id: "desktop", title: "At a desk", size: "desktop", Component: Notes },
    { id: "phone", title: "On the phone", size: "phone", device: true, Component: Notes },
  ] }],
});
```

- **Sizes**: free `{ w, h }` in CSS px, or `"phone"` (412 × 852), `"tablet"` (800 × 1216), `"desktop"`
  (1280 × 800). `device: true` draws a phone around the frame.
- **A frame is a page of its own** (an iframe on the frame's route), so dialogs, viewport units and
  keys behave as on the site at that size. A frame takes the pointer once clicked; Escape gives it back.
- **Using the board**: the wheel pans, Ctrl or ⌘ with the wheel zooms, dragging the ground pans; Fit
  and 100 % in the bar; Light and Dark for the whole board and per frame.
- **Links**: `#/card/<id>`, `#/board/<id>`, `#/board/<id>/<frame>`, `#/frame/<board>/<frame>` (one frame
  alone). `useParam("variant", "a")` keeps a state in the link's query.
- **Real code**: frames import `@openclapper/home-ui` and `@openclapper/home-vocab`, and parts of the
  site's pages through the alias `@site/…` (`apps/site/ui/src`). A part that calls `/api` does not run
  here (there is no Worker): it gets fake data, or is rebuilt in the prototype.
- **The issue**: say which issue a board belongs to in a row's note. `issue:` in `defineBoard` links
  to core's issues, the shell being core's.
- **When it is decided**, the board is removed.

Boards at the moment: `project-galleries`, `lists`, `commentary` and `notes` (the clock of the notes; prototypes for the galleries of an episode, the list that is always there with bulk edit and tags, and commentaries made from notes). To add one, create `apps/specimen/src/boards/<id>.tsx` as above; it appears in the navigation by itself.

## Checks (run before every commit)

```sh
make check          # = pnpm check: lint, typecheck, test, build, in that order
pnpm lint           # oxlint, config in .oxlintrc.json
pnpm typecheck      # scripts/typecheck.sh: tsc in packages/vocab, packages/ui, apps/site, apps/site/test, apps/site/ui, apps/specimen
pnpm test           # packages/vocab (node --test), apps/site (vitest in workerd: every route)
pnpm build          # scripts/build-check.sh: vite build, csp-hash --check, the specimen's build, wrangler deploy --dry-run
```

CI (`.github/workflows/ci.yml`) runs the same four as jobs on every PR and push to main; they are meant
as required checks on main. Lint findings are fixed in the code; a rule that only produces false
positives is switched off in `.oxlintrc.json` with a one-line reason.

Changing the inline theme script in an HTML file changes its CSP hash: `node scripts/csp-hash.mjs`
prints it, `apps/site/ui/public/_headers` carries it.

After changing `wrangler.jsonc`, regenerate the types: `pnpm -C apps/site types`.
