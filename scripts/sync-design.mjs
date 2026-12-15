#!/usr/bin/env node
// The design system is a copy of core's packages/design (docs/design.md). This script makes the copy,
// so nothing is copied by hand and nothing is edited here:
//
//   node scripts/sync-design.mjs            copies from ../core (or CORE=<path>) and writes VERSION
//   node scripts/sync-design.mjs --check    fails when a copied file differs from core's
//
// Copied unchanged: the tokens, the fonts, the base styles and the component groups the site builds
// on, into packages/ui/src/design; the site's marks, into apps/site/ui/public/icons. The one file
// made here is community.svg: core's Studio mark with another glyph cut from the board.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const core = process.env.CORE || join(root, "../core");
const from = join(core, "packages/design");
const design = join(root, "packages/ui/src/design");
const icons = join(root, "apps/site/ui/public/icons");
const check = process.argv.includes("--check");

if (!existsSync(from)) { console.error(`sync-design: ${from} not found (a core checkout beside this one, or CORE=<path>)`); process.exit(1); }

// `os` is here only because data/Device.tsx imports its AppIcon; the site loads none of its CSS.
const GROUPS = ["core", "actions", "forms", "feedback", "layout", "navigation", "data", "overlays", "motion", "os", "fonts"];
const FILES = ["tokens.css", "fonts.css", "base.css", "util.ts", "css.d.ts"];
const MARKS = {
  "favicon.svg": "home-production-small.svg",
  "favicon-32.png": "png/home-production-favicon-32.png",
  "icon-192.png": "png/home-production-icon-192.png",
  "icon-512.png": "png/home-production-icon-512.png",
  "social-preview-1200x630.png": "png/social-preview-1200x630.png",
  "studio.svg": "studio-production.svg",
  "phone.svg": "phone-production.svg",
  "admin.svg": "admin-production.svg",
};

/** Every file under a folder, as paths relative to it. */
const walk = (dir, base = dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p, base) : [relative(base, p)]; });

/** [source, destination] of every copied file. */
const pairs = [
  ...FILES.map((f) => [join(from, "src", f), join(design, f)]),
  ...GROUPS.flatMap((g) => walk(join(from, "src", g)).map((f) => [join(from, "src", g, f), join(design, g, f)])),
  [join(from, "assets/icons/LICENSE-tabler.txt"), join(design, "LICENSE-tabler.txt")],
  ...Object.entries(MARKS).map(([to, src]) => [join(from, "assets/marks", src), join(icons, to)]),
];

/** The community's tile: the Studio mark, with the people glyph where the window is. The glyph comes from the copied set. */
async function communityTile() {
  const { GLYPHS } = await import(pathToFileURL(join(from, "src/core/glyphs.ts")).href);
  const studio = readFileSync(join(from, "assets/marks/studio-production.svg"), "utf8");
  const glyph = /(<g stroke="black"[^>]*>)[\s\S]*?(<\/g><\/mask>)/;
  if (!glyph.test(studio) || !GLYPHS.users) throw new Error("the Studio mark or the users glyph is not what this script expects");
  return studio.replace(glyph, (_m, open, close) => open + GLYPHS.users[1] + close).replace(/<metadata>[\s\S]*?<\/metadata>/, "");
}

const git = (...args) => execFileSync("git", ["-C", core, ...args], { encoding: "utf8" }).trim();
const version = `core ${git("describe", "--tags", "--always")} (${git("rev-parse", "--short", "HEAD")}), packages/design\n`;
const community = await communityTile();

if (check) {
  const same = (a, b) => existsSync(b) && readFileSync(a).equals(readFileSync(b));
  const drift = pairs.filter(([a, b]) => !same(a, b)).map(([, b]) => relative(root, b));
  const kept = new Set(pairs.map(([, b]) => b));
  const extra = [...FILES.map((f) => join(design, f)), ...GROUPS.flatMap((g) => existsSync(join(design, g)) ? walk(join(design, g)).map((f) => join(design, g, f)) : [])]
    .filter((p) => existsSync(p) && !kept.has(p)).map((p) => relative(root, p));
  if (!existsSync(join(icons, "community.svg")) || readFileSync(join(icons, "community.svg"), "utf8") !== community) drift.push("apps/site/ui/public/icons/community.svg");
  if (drift.length || extra.length) {
    for (const p of drift) console.error(`sync-design: differs from core: ${p}`);
    for (const p of extra) console.error(`sync-design: not in core: ${p}`);
    process.exit(1);
  }
  console.log(`sync-design: ${pairs.length} files match ${version.trim()}`);
} else {
  for (const g of GROUPS) rmSync(join(design, g), { recursive: true, force: true });
  for (const [a, b] of pairs) { mkdirSync(dirname(b), { recursive: true }); cpSync(a, b); }
  writeFileSync(join(icons, "community.svg"), community);
  writeFileSync(join(design, "VERSION"), version);
  console.log(`sync-design: copied ${pairs.length} files from ${version.trim()}`);
}
