# Development

```sh
make init    # writes apps/site/.dev.vars (ADMIN_DEV_BYPASS, the Turnstile test secret), the Worker types, the local D1 schema
make dev     # Worker on :8790, page on :5180 (Vite proxies /api and /admin/api to the Worker; core keeps 8787/5173)
make seed    # with `make dev` running: a real film list (108 westerns, scripts/seed/westerns.json) in the local D1, fetched from TMDB; SEED_USER=<email> puts it under a local user of yours
```

Locally there is no Access: `/admin/` is open (`admin@localhost`). The forms use Cloudflare's visible
Turnstile test key, which always passes. The confirmation mail is not sent: without a `RESEND_API_KEY` in `.dev.vars` the Worker logs the
message in its output; copy the link from there to confirm. With a key it really sends through Resend.

Film lists (docs/lists.md): create a user in the admin view, sign in at `localhost:5180/me/lists`. Without a `TMDB_TOKEN`
in `apps/site/.dev.vars` the film search answers from eight sample films (without posters); with one (a line
`TMDB_TOKEN=…`, then restart `make dev`) it asks TMDB and the posters show.
Stills go to the local R2 that `wrangler dev` simulates (`.wrangler/state`). After pulling a new migration:
`pnpm -C apps/site exec wrangler d1 migrations apply DB --local` (`make init` does it too).

## Checks (run before every commit)

```sh
make check          # = pnpm check: lint, typecheck, test, build, in that order
pnpm lint           # oxlint, config in .oxlintrc.json
pnpm typecheck      # scripts/typecheck.sh: tsc in packages/vocab, packages/ui, apps/site, apps/site/test, apps/site/ui
pnpm test           # packages/vocab (node --test), apps/site (vitest in workerd: every route)
pnpm build          # scripts/build-check.sh: vite build, csp-hash --check, wrangler deploy --dry-run
```

CI (`.github/workflows/ci.yml`) runs the same four as jobs on every PR and push to main; they are meant
as required checks on main. Lint findings are fixed in the code; a rule that only produces false
positives is switched off in `.oxlintrc.json` with a one-line reason.

Changing the inline theme script in an HTML file changes its CSP hash: `node scripts/csp-hash.mjs`
prints it, `apps/site/ui/public/_headers` carries it.

After changing `wrangler.jsonc`, regenerate the types: `pnpm -C apps/site types`.
