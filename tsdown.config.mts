import { defineConfig } from "tsdown";
import { annotatePureCalls } from "./tools/annotatePureCalls.mts";

/**
 * Shared build config. Each package runs it with `tsdown -c ../../tsdown.config.mts` from its own directory.
 */
export default defineConfig({
    // tsdown otherwise resolves paths against this file's directory instead of the package being built.
    cwd: process.cwd(),
    entry: "src/index.ts",
    // Both formats, so that bundlers can tree-shake the ESM build while CommonJS consumers keep `require()`.
    format: ["cjs", "esm"],
    platform: "node",
    target: "es2022",
    tsconfig: "tsconfig.build.json",
    // `.cjs`/`.mjs` (and `.d.cts`/`.d.mts`), since the packages do not set `"type"` in `package.json`.
    fixedExtension: true,
    dts: true,
    sourcemap: true,
    // Lets every bundler drop unused calls to osu-base's `pure` from the other packages.
    plugins: [annotatePureCalls()],
    // Check the published `package.json` fields and types in CI, where a failure must not go unnoticed.
    publint: "ci-only",
    attw: "ci-only",
});
