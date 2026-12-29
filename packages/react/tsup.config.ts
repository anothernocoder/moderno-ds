import { defineConfig } from "tsup";

/**
 * One output file per source file. Bundled into a single `index.js`, every
 * compound object (`{ ...ArkToggle, Root }`) and `createContext` call would
 * share one module, and a bundler that cannot prove them pure would ship every
 * component with any import. Apart, `"sideEffects": false` drops the unused ones.
 */
export default defineConfig({
  entry: ["src/**/*.{ts,tsx}"],
  bundle: false,
  format: ["esm"],
  dts: { entry: "src/index.ts" },
  clean: true,
});
