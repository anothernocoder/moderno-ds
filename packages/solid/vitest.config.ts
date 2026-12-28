import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import solid from "vite-plugin-solid";
import { registryAliases } from "../lint/src/registry.ts";

const manifest = fileURLToPath(new URL("../../registry/registry.json", import.meta.url));
const primitives = fileURLToPath(new URL("./src/index.tsx", import.meta.url));

// Client/DOM project: vite-plugin-solid compiles components to DOM and the
// `browser` resolve condition pins solid-js to its client build, so jsdom mount
// tests behave like the browser. The SSR smoke runs in a separate node project
// (vitest.ssr.config.ts) where Solid compiles to its server renderer instead.
export default defineConfig({
  plugins: [solid()],
  resolve: {
    conditions: ["development", "browser"],
    alias: [
      // The registry flow under test imports its screens and blocks through the
      // `@/` paths the CLI writes, as in vitest.ssr.config.ts.
      ...registryAliases(manifest, "solid"),
      { find: /^@moderno-ui\/solid$/, replacement: primitives },
    ],
  },
  test: {
    name: "solid",
    environment: "jsdom",
    setupFiles: ["../../vitest.setup.ts"],
    include: ["test/**/*.test.tsx"],
    exclude: ["test/**/*.ssr.test.tsx"],
    server: { deps: { inline: [/solid-js/, /@ark-ui\/solid/] } },
  },
});
