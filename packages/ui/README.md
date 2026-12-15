# @openclapper/home-ui

The design system of openclapper.org.

`src/design/` is a **copy** of `packages/design` in
[OpenClapper core](https://github.com/OpenClapper-dev/core) ("Graphite": tokens, fonts, base styles
and the component groups core, actions, forms, feedback, layout, navigation, data, overlays, motion;
`os` only because a file of `data` imports from it). `src/design/VERSION` names the core version it
was taken from. Nothing in it is edited here:

```sh
node scripts/sync-design.mjs           # copy again from ../core (or CORE=<path>)
node scripts/sync-design.mjs --check   # fail when the copy differs from core's
```

The site's own layer sits beside it: `src/site.css` (the page's box model, the site scale, the
dialog and what else a page needs), `src/components.tsx` (`LinkButton`, `Field`, `Modal`,
`StateBadge`, `GitHubMark`) and `src/theme.ts` (Auto, Light, Dark). `src/index.ts` loads the CSS in core's order
and names the components the site uses. See `docs/design.md`.

Fonts (Atkinson Hyperlegible Next and Mono, SIL OFL 1.1) and icons (Tabler, MIT:
`src/design/LICENSE-tabler.txt`) come with the copy.

Once a second consumer appears (the forum), the plan is to publish core's `@openclapper/design` and
depend on it instead.
