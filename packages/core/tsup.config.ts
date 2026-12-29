import { defineConfig } from "tsup";

/**
 * One output file per source file. Bundled into a single `index.js`, every
 * `cva(...)` recipe and Zag machine would share one module, and a bundler that
 * cannot prove those calls pure would ship all of them with any import. Apart,
 * the package's `sideEffects` field drops the unused ones.
 */
export default defineConfig({
  entry: ["src/**/*.ts"],
  bundle: false,
  format: ["esm"],
  dts: { entry: "src/index.ts" },
  clean: true,
});
