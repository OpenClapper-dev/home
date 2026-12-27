import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import { fileURLToPath } from "node:url";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
// The shared packages live outside this root, where Vite watches single files; watching the folders survives a branch switch.
const watchShared = { name: "home-watch-shared", configureServer(server: { watcher: { add(path: string): unknown } }) { server.watcher.add(here("../../packages/ui/src")); server.watcher.add(here("../../packages/vocab/src")); } };

// The specimen app: the design system's cards in Light and Dark, and the boards (prototypes). Local only;
// nothing deploys it and it needs no Worker (docs/development.md, "The specimen app"). Its own port, never another.
// `@openclapper/design` is what the shell copied from core imports: here the copy in packages/ui (src/design.ts).
// `@site/…` is the site's pages (apps/site/ui/src), so a board can show a part of them.
export default defineConfig({
  plugins: [preact(), watchShared],
  define: { __HOME_VERSION__: JSON.stringify("specimen"), __HOME_COMMIT__: JSON.stringify("dev"), __TURNSTILE_SITEKEY__: JSON.stringify("1x00000000000000000000AA") },
  resolve: { alias: { "@openclapper/design": here("src/design.ts"), "@site": here("../site/ui/src") } },
  build: { outDir: "dist", emptyOutDir: true },
  server: { port: 5185, strictPort: true },
});
