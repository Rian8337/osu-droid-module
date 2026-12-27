# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## About

This is a pnpm/lerna monorepo of TypeScript modules for working with osu! beatmaps, replays, and difficulty/performance calculation, used across the maintainer's other projects (Alice, droidppboard, tournament-set-maker). Modules **only support osu!standard beatmaps**. Node.js >= 22 is required.

## Packages

| Package                               | Purpose                                                                                                                                                                                            |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `osu-base`                            | Core module: beatmap decoding/encoding, hit objects, mods, math, storyboard. All other packages depend on this.                                                                                    |
| `osu-difficulty-calculator`           | Difficulty/performance calculator using the **current (stable)** osu! algorithm.                                                                                                                   |
| `osu-rebalance-difficulty-calculator` | Difficulty/performance calculator using the **latest osu!lazer (rebalance)** algorithm. Mirrors the structure of `osu-difficulty-calculator` but with evolving/experimental skills and evaluators. |
| `osu-strain-graph-generator`          | Generates strain graphs from beatmaps, depends on both difficulty calculators.                                                                                                                     |
| `osu-droid-utilities`                 | osu!droid API utilities (`Player`, `Score`, `APIPlayer`, `APIScore`).                                                                                                                              |
| `osu-droid-replay`                    | Decodes osu!droid replay files (`ReplayDecoder`, versions 0 to 9) without a Java deserialization library, so it also runs in browsers.                                                             |
| `osu-droid-replay-analyzer`           | Parses/analyzes osu!droid replay files (cheese/three-finger/two-hand detection), depends on both difficulty calculators.                                                                           |

Dependency direction is strictly one-way: `osu-base` → `osu-droid-replay` and the difficulty calculators → `osu-droid-replay-analyzer` / `osu-strain-graph-generator`. The analyzer re-exports the replay data types it used to own (`ReplayData`, `CursorData`, ...), so existing imports from it keep working. Cross-package imports use the published package name (`@rian8337/osu-base`, etc.), resolved via pnpm workspace links (`workspace:*`), not relative paths.

## Common commands

Run from the repo root unless noted. Lerna fans `build`, `typecheck` and `test` out to each package.

```bash
pnpm install                 # install deps; postinstall builds all packages
pnpm build                   # lerna run build (tsdown, per package in dependency order)
pnpm lint                    # oxlint over every package's src (one run from the root)
pnpm typecheck               # lerna run typecheck (tsc over src + tests, no emit)
pnpm test                    # lerna run test --concurrency 1 (vitest, one package at a time)
pnpm format-code             # oxfmt over the repository
pnpm generate-docs           # typedoc -> api-docs/ (git-ignored; deployed to GitHub Pages on release)
```

CI (`.github/workflows/test.yml`) runs `typecheck`, `lint` and `oxfmt --check` on Node.js 26, and the tests on Node.js 22 (the oldest version `engines` allows) and 26. Its install builds every package with `CI` set, so the build's publint and arethetypeswrong checks run there too.

Per-package (run inside `packages/<name>/`, or via `lerna run --scope @rian8337/<name> <script>`):

```bash
pnpm build                   # tsdown -c ../../tsdown.config.mts -> dist/index.{cjs,mjs,d.cts,d.mts}
pnpm typecheck               # tsc -p tsconfig.json
pnpm test                    # vitest run --config ../../vitest.config.mts
```

Running a single test file (from inside the package directory):

```bash
npx vitest run --config ../../vitest.config.mts tests/OsuDifficultyCalculator.test.ts
npx vitest run --config ../../vitest.config.mts -t "name of test or describe block"
```

Every package runs the shared root `vitest.config.mts`, which caps each run at 25% of CPU cores. The root `test` script runs packages one at a time (Lerna otherwise runs all of them at once), so 25% is also the limit for the whole repository. Vitest picks up `tests/**/*.test.ts` by default. Test files import their APIs explicitly (`import { describe, expect, test, vi } from "vitest"`); there are no globals. Tests must run from their package directory, because they read fixtures relative to `process.cwd()`.

Each package has a `tsconfig.json` (covering `src` and `tests`, used by `typecheck` and editors) and a `tsconfig.build.json` (covering `src` only, used by the build). Vitest strips types without checking them, so `typecheck` is the only step that catches type errors in tests.

Building is required before another package can pick up changes via its `dependencies` entry, since packages import compiled `dist` output, not raw `src`, when consumed as a dependency (e.g. `osu-rebalance-difficulty-calculator` imports `osu-base`'s built output).

## Architecture: difficulty calculators

`osu-difficulty-calculator` and `osu-rebalance-difficulty-calculator` share the same internal architecture (the latter is a fork tracking osu!lazer's in-progress rebalance):

- `base/DifficultyCalculator.ts` — abstract base class. `calculate()` pipeline: build a `PlayableBeatmap` from a `Beatmap` + `ModMap` → create `DifficultyHitObject`s → create `Skill`s → feed every object through every skill (`skill.process(object)`) → produce `DifficultyAttributes`. Subclassed per ruleset as `DroidDifficultyCalculator` / `OsuDifficultyCalculator`.
- `base/PerformanceCalculator.ts` — converts `DifficultyAttributes` into a performance (pp) value; subclassed as `DroidPerformanceCalculator` / `OsuPerformanceCalculator`.
- `base/Skill.ts`, `StrainSkill.ts`, `VariableLengthStrainSkill.ts`, `HarmonicSkill.ts` — skill base classes implementing strain decay/peak tracking that individual skills extend. `HarmonicSkill.ts` exists only in `osu-difficulty-calculator`; the rebalance calculator's skills extend `Skill` and call `utils/HarmonicSeries.ts` directly.
- `skills/{droid,osu}/` — concrete skills (Aim, Tap/Speed, Flashlight, Reading, Rhythm) per ruleset, each processing a stream of `DifficultyHitObject`s and accumulating strain.
- `evaluators/{droid,osu}/` — pure evaluation logic factored out of skills (e.g. `DroidAimEvaluator`, `OsuSpeedEvaluator`), so skills stay thin wrappers around strain bookkeeping while evaluators hold the actual difficulty math.
- `preprocessing/` — `DifficultyHitObject` and ruleset-specific subclasses (`DroidDifficultyHitObject`, `OsuDifficultyHitObject`) that wrap a beatmap's hit objects with precomputed difficulty-relevant data (e.g. movement vectors, rhythm info) before skills consume them.
- `structures/` — output/attribute types (`DifficultyAttributes`, `DroidDifficultyAttributes`, `OsuDifficultyAttributes`, `CacheableDifficultyAttributes`, `StrainPeaks`, etc.) and calculation option types.

When changing difficulty math, check whether the change belongs in the evaluator (the formula) or the skill (strain aggregation/decay), and whether it should land in `osu-difficulty-calculator` (stable), `osu-rebalance-difficulty-calculator` (rebalance), or both.

## Architecture: osu-base

`beatmap/` is the core: `BeatmapDecoder`/`BeatmapEncoder` read/write `.osu` files into a `Beatmap`, `BeatmapProcessor` applies post-processing (stacking, etc.), and `BeatmapConverter` plus `DroidPlayableBeatmap`/`OsuPlayableBeatmap` turn a raw `Beatmap` into a ruleset-specific `PlayableBeatmap` with mods applied (this is the object difficulty calculators consume). `mods/` defines all `Mod` subclasses and `ModMap` for combining them. `beatmap/hitobjects/` defines `HitObject`, `Circle`, `Slider` (with nested objects like `SliderTick`/`SliderRepeat`/`SliderTail`), and `Spinner`. `beatmap/sections/` mirrors `.osu` file sections (`BeatmapDifficulty`, `BeatmapMetadata`, `BeatmapHitObjects`, etc.). `math/` and `utils/` hold ruleset-agnostic helpers used throughout.

## Code style

- oxlint config (`.oxlintrc.json`) lists its rules explicitly instead of using categories: it mirrors typescript-eslint's `strictTypeChecked` + `stylisticTypeChecked` presets plus ESLint's `recommended`, with type-aware rules run by `tsrs`, which Oxlint picks up when it is installed (`options.typeAware`). Non-null assertions and extraneous classes are allowed. It lints `src` and `tests`; root config files are ignored. Suppress a rule with `// oxlint-disable-next-line <rule>`, using the rule name as it appears in the config (e.g. `typescript/no-explicit-any`, `no-unused-vars`).
- TypeScript 7 (the native compiler). `tsconfig.json`: `strict: true`, `noImplicitOverride: true`, `isolatedModules: true` (tsdown and Vitest compile each file on its own), target and lib ES2022, `moduleResolution: bundler`.
- TypeDoc does not support TypeScript 7 yet, so `.pnpmfile.cjs` installs TypeScript 6 (`@typescript/typescript6`) for TypeDoc alone. Remove the hook once TypeDoc supports TypeScript 7.
- oxfmt (`.oxfmtrc.json`, Prettier-compatible, 4-space indent) formats the repository except JSON and YAML.
- Each package builds with the shared root `tsdown.config.mts` to CommonJS (`dist/index.cjs`) and ESM (`dist/index.mjs`), each with a bundled declaration file (`.d.cts`/`.d.mts`). The `exports` map sends `import` to ESM and `require` to CommonJS; `main`/`types` remain for `moduleResolution: node` consumers. Only those four files (not `src/`) are published (see each package's `files` field). With `CI` set, the build also runs `publint` and `attw` (are the types wrong) on the result.
- Keep module-level code free of side effects, so that bundlers can drop what an app does not import. A static field initializer that calls a function or constructor, or reads a property (bundlers treat both as side effects), goes through osu-base's `pure` helper: `static readonly center = pure(() => this.baseSize.scale(0.5));`. Its declaration is marked `@__NO_SIDE_EFFECTS__`, so bundlers may drop any call whose result is unused, and osu-base's build turns each call inside osu-base into `/* @__PURE__ */ pure(...)`, which every bundler understands. Calls from other modules do not get that: Rolldown ignores the mark on calls from a module in an import cycle, which is why the tree-shaking test first builds osu-base into one module, as tsdown does, and esbuild and webpack do not follow it across modules at all. So the other packages (e.g. the calculators) just write `pure(() => ...)` too: the shared tsdown config runs `tools/annotatePureCalls.mts`, a Rolldown plugin that adds `/* @__PURE__ */` before each call to the `pure` imported from `@rian8337/osu-base` (tested in `packages/osu-difficulty-calculator/tests/AnnotatePureCalls.test.ts`). The root tsconfig sets `allowImportingTsExtensions` because that file is imported with its `.mts` extension, which Node needs; each `tsconfig.build.json` turns it back off. Only wrap code without side effects. Before osu-base did this, importing only `MathUtils` bundled 77 KB of it, including every mod. `packages/osu-base/tests/TreeShaking.test.ts` bundles standalone exports with Rolldown and fails if the mod list comes along.
- Every package must ship both formats. A consumer that imports one package as ESM gets ESM for the packages it depends on too, so no process loads two copies of a class; `instanceof` checks across packages rely on that.

## Testing difficulty calculation results

If difficulty calculation tests failed, do not update its values without permission from the user.
