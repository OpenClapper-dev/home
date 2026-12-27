# Design

The site uses OpenClapper's design system so it looks like the apps: the Atkinson Hyperlegible Next
face (and its Mono), true greys with cobalt as the one colour of the chrome, the Light and Dark
themes, the same buttons, fields, chips, badges, banners, menus and dialogs.

## The copy

`packages/ui/src/design/` is a **verbatim copy** of `packages/design` in core (`@openclapper/design`,
the designer's export "Graphite"): the tokens, the fonts, the base styles and the component groups
core, actions, forms, feedback, layout, navigation, data, overlays and motion (`os` only because a
file of `data` imports from it). `packages/ui/src/design/VERSION` names the core version it was
taken from. Change the design system in core and copy again; never edit the copy:

```sh
node scripts/sync-design.mjs           # copy from ../core (or CORE=<path>), write VERSION
node scripts/sync-design.mjs --check   # fail when a copied file differs from core's
```

The same script copies the site's marks from core's `assets/marks` into
`apps/site/ui/public/icons` (the favicons, the web icons, the social preview and the three
application marks on the front page) and makes the one file that is the site's own,
`community.svg`: core's Studio mark with the people glyph cut from the board.

It also copies the specimen app's shell and cards from core's `apps/specimen` into `apps/specimen`
(`docs/development.md`, "The specimen app"). Copy from a core checkout at one commit: the design
system and the specimen's cards have to be of the same version.

The rules of the system are core's (`packages/design/GUIDELINES.md` there). The ones that matter
most on a page: semantic tokens only, never a hex value or a primitive ramp; both themes high
contrast; a state is never colour alone (a badge has an icon, a selected chip a check); every
interactive element shows the focus ring; nothing moves on hover; one set of icons (Tabler, by
core's names), no unicode characters as icons.

## The site's own layer

Beside the copy, in `packages/ui/src`:

- `site.css`: what a page needs and a window of the Studio does not. The box model and the page's
  ground; the focus ring for plain links; **the site scale** (below); a link as a button; the native
  `<dialog>` wearing the design system's dialog; tabs that are links (`.tabs`); the brand (`.brand`).
- `components.tsx`: `LinkButton`, `Field` (core's `FormField` with an id of its own, saying
  "required" or "optional"), `Modal` (the native `<dialog>`: top layer, focus kept inside, Escape),
  `StateBadge` (where something stands: a tone with its icon), `GitHubMark`.
- `theme.ts`: Auto, Light, Dark, kept in `localStorage["theme"]` as in the apps.
- `index.ts`: loads the CSS in core's layer order, only the groups a page of the site can show, and
  names the components the site uses.

Page layouts stay with the pages (`apps/site/ui/src/*.css`), on the tokens. The film skeletons
(`sk-*`) and the article editor (`ed__*`) are the site's own and are not in core.

### The site scale

Graphite is sized for a dense desktop application: 14 px text, 28 px controls. The public pages
are read, often on a phone. Their `<body class="site">` sets the design system's own sizing tokens
one step up (16 px text, 36 px controls), so every component follows without being changed. The
admin view and the author's pages (`/me`) leave the class off and keep the application's density.

On a coarse pointer every page of the site uses the design system's touch size (48 px) and the
phone's text sizes.

## Head contract

Every HTML file carries the same inline script, which sets `data-theme` (`light` or `dark`) on
`<html>` before the first paint, and the `theme-color` and `color-scheme` metas. The CSP in
`apps/site/ui/public/_headers` allows that script by its SHA-256: after editing it,
`node scripts/csp-hash.mjs` prints the new hash (`pnpm build` fails until `_headers` has it).

## Mails

The HTML of the mails (`apps/site/src/mail.ts`) cannot use tokens; its three colours are
Graphite's Light values (accent `#0B45D9`, text `#141415`, secondary `#52524F`).

The plan once a second consumer exists (the forum): publish core's `@openclapper/design` and depend
on it.
