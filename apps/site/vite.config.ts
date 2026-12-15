import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { version } from "../../package.json";

const commit = (() => { try { return execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim(); } catch { return "dev"; } })();
const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// The Turnstile site key is baked into the page: the deploy sets TURNSTILE_SITEKEY; locally and in CI
// it is Cloudflare's visible test key, which always passes (its secret is in .dev.vars, scripts/dev-init.sh).
const sitekey = process.env.TURNSTILE_SITEKEY || "1x00000000000000000000AA";

// @openclapper/home-ui and @openclapper/home-vocab live outside this root, where Vite watches single files; watching the folders survives a branch switch and edits made in quick succession.
const uiSrc = here("../../packages/ui/src");
const vocabSrc = here("../../packages/vocab/src");
/**
 * The public pages of a list and an article are one static page under their URLs, and so are the
 * author's pages under /me/.... Deployed, the Worker serves them there (src/pages.ts, src/index.ts);
 * in development this does.
 */
const readPages = { name: "home-read-pages", configureServer(server: { middlewares: { use(fn: (req: { url?: string }, res: unknown, next: () => void) => void): unknown } }) { server.middlewares.use((req, _res, next) => { if (/^\/(list|article)\/[^/.]+\/?(\?.*)?$/.test(req.url ?? "")) req.url = "/read.html"; else if (/^\/me(\/[^.?]*)?(\?.*)?$/.test(req.url ?? "")) req.url = "/me/index.html"; else if (/^\/community(\/[^.?]*)?(\?.*)?$/.test(req.url ?? "")) req.url = "/community.html"; else if (/^\/join\/?(\?.*)?$/.test(req.url ?? "")) req.url = `/join.html${(req.url ?? "").includes("?") ? (req.url ?? "").slice((req.url ?? "").indexOf("?")) : ""}`; else if (/^\/app\/?(\?.*)?$/.test(req.url ?? "")) req.url = `/app.html${(req.url ?? "").includes("?") ? (req.url ?? "").slice((req.url ?? "").indexOf("?")) : ""}`; next(); }); } };
const watchUi = { name: "home-watch-ui", configureServer(server: { watcher: { add(path: string): unknown } }) { server.watcher.add(uiSrc); server.watcher.add(vocabSrc); } };

export default defineConfig({
  root: "ui",
  plugins: [preact(), watchUi, readPages],
  define: { __HOME_VERSION__: JSON.stringify(version), __HOME_COMMIT__: JSON.stringify(commit), __TURNSTILE_SITEKEY__: JSON.stringify(sitekey) },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: { input: { index: here("ui/index.html"), app: here("ui/app.html"), community: here("ui/community.html"), join: here("ui/join.html"), privacy: here("ui/privacy.html"), admin: here("ui/admin/index.html"), read: here("ui/read.html"), me: here("ui/me/index.html") } },
  },
  // Local dev: the Worker (`pnpm -C apps/site dev:worker`, ADMIN_DEV_BYPASS on) on :8790.
  server: { port: 5180, strictPort: true, proxy: { "/api": "http://localhost:8790", "/admin/api": "http://localhost:8790", "/media": "http://localhost:8790" } },
});
