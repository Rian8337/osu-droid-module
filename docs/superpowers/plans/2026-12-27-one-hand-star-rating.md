# One-Hand Star Rating Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rate osu!droid scores in the rebalance calculator between a one-hand and a two-hand difficulty, according to their two-hand index.

**Architecture:** The difficulty calculator runs aim, flashlight and reading once for two hands and once for one hand. The two-hand results stay in the existing attributes, and the one-hand results go into an optional `oneHand` property. `DroidTwoHandUtils.blend` mixes the two for an index and calculates the star rating from the result. The performance calculator reads the blended values.

**Tech Stack:** TypeScript 7, Vitest, pnpm/Lerna, tsdown.

**Spec:** `docs/superpowers/specs/2026-12-27-one-hand-star-rating-design.md` (steps 1 to 5 of its order of work; tuning is separate)

## Global Constraints

- Only `osu-rebalance-difficulty-calculator` changes, except for the tests in Task 1 and one optional type in Task 5. The live calculator and osu!standard ratings stay the same.
- Never update an existing expected value without the maintainer's permission. Only Task 2 changes any, and it stops to ask.
- Exponents (two-hand / one-hand): aim 0.82 / 1, flashlight 0.9 / 1, reading 0.89 / 1.
- One-hand difficulty is never below two-hand difficulty.
- `twoHandIndex` is limited to 0 to 1 and defaults to 1. Attributes without `oneHand` are two-handed at any index.
- Never add data per object to the attributes.
- Except for the expected values, tests compare results with each other, so tuning an exponent does not break them.
- JSDoc says only what a consumer needs. Reasons go in `//` comments, without numbers measured on local replays.
- Run package tests from the package directory. Check LSP diagnostics after each edit.
- Never commit. At the end of each task, stage its files, suggest the commit message and wait. Leave the maintainer's own changes in the working tree alone.
- This repository is public. Never describe private projects, and never stage `packages/osu-droid-replay-analyzer/tests/files/two-hand/`.

## Review Focus

1. Attributes cached before this change have no `oneHand`: they give the two-hand result at any index, not `NaN` (Tasks 4 and 5).
2. An index outside 0 to 1 is limited, and `NaN` counts as 1, since uncertain means two-handed (Task 4).
3. Cacheable attributes give the same pp as the original ones at every index, after a trip through JSON (Task 5).
4. Autopilot has no aim skill and Relax no tap skill: `oneHand` is still complete and finite (Task 3).
5. Reusing one performance calculator: an index from an earlier `calculate` call must not carry over to the next (Task 5).

---

### Task 1: Report every wrong value in one run

**Files:**

- Modify: `packages/osu-difficulty-calculator/tests/DroidDifficultyCalculator.test.ts`, `packages/osu-difficulty-calculator/tests/OsuDifficultyCalculator.test.ts`
- Modify: `packages/osu-rebalance-difficulty-calculator/tests/DroidDifficultyCalculator.test.ts`, `packages/osu-rebalance-difficulty-calculator/tests/OsuDifficultyCalculator.test.ts`

**Interfaces:**

- Produces: a `hidden` entry next to `noMod` and `doubleTime` in the rebalance osu!droid `ratings`, with the same shape.

- [ ] **Step 1: Switch the checks**

In each file's `testDiffCalc`, change every `expect(` to `expect.soft(`. Change no value or tolerance. Leave tests outside `testDiffCalc` as they are: they do not check calculated values.

- [ ] **Step 2: Check that all wrong values are reported**

In the rebalance osu!droid test, temporarily add 1 to beatmap 1's `noMod.aim`, `noMod.tap` and `noMod.total`.

Run: `npx vitest run --config ../../vitest.config.mts tests/DroidDifficultyCalculator.test.ts`
Expected: one failed test that reports three errors, each with the calculated value. Undo the change.

- [ ] **Step 3: Add the Hidden case (rebalance osu!droid only)**

Add a "Hidden difficulty" test for `ratings.hidden` that checks the same values as "Double Time difficulty". Start every beatmap with zeros and copy the calculated values from a single failing run. They are today's ratings, so that Task 2 shows what the reading penalty changes.

- [ ] **Step 4: Run both packages' tests, `pnpm typecheck`, `pnpm lint` and `npx oxfmt --check`**

Expected: all pass, and `git diff` shows no change to an existing number.

- [ ] **Step 5: Hand over**

Suggested message: `Report all wrong values at once in difficulty tests`

---

### Task 2: Reading penalty for two hands

**Files:**

- Modify: `packages/osu-rebalance-difficulty-calculator/src/skills/droid/DroidReading.ts`
- Test: `packages/osu-rebalance-difficulty-calculator/tests/DroidDifficultyCalculator.test.ts`

- [ ] **Step 1: Apply the penalty**

In `calculateAdjustedDifficulty`, before the Relax and Autopilot multipliers:

```ts
difficulty = Math.min(difficulty, Math.pow(difficulty, 0.89));
```

Comment why it is capped: an exponent below 1 raises values below 1, and two hands must never make an object harder to read.

- [ ] **Step 2: Run the osu!droid difficulty test**

Expected: FAIL, and only for `reading` and `total`. No value is higher than before. Aim, tap, rhythm and flashlight pass, as do beatmaps whose reading is 0. Anything else is a bug, not a new expected value.

- [ ] **Step 3: Ask for permission**

Show the maintainer every old and new value. Only after they agree, copy the new ones and run the test again.
Expected: PASS

- [ ] **Step 4: Hand over**

Run the package's tests, typecheck, lint and format check first. Suggested message: `Add back touch penalty to reading in rebalance calculator`

---

### Task 3: One-hand attributes

**Files:**

- Create: `packages/osu-rebalance-difficulty-calculator/src/structures/DroidOneHandDifficultyAttributes.ts` (export it from `src/index.ts`)
- Modify: `src/skills/droid/DroidAim.ts`, `DroidFlashlight.ts`, `DroidReading.ts`
- Modify: `src/DroidDifficultyCalculator.ts`, `src/structures/IDroidDifficultyAttributes.ts`, `src/structures/DroidDifficultyAttributes.ts`
- Test: `tests/DroidDifficultyCalculator.test.ts`

**Interfaces:**

- Produces:

```ts
export type DroidOneHandDifficultyAttributes = Pick<
    IDroidDifficultyAttributes,
    | "aimDifficulty"
    | "aimDifficultSliderCount"
    | "aimDifficultStrainCount"
    | "aimTopWeightedSliderFactor"
    | "sliderFactor"
    | "flashlightDifficulty"
    | "readingDifficulty"
    | "readingDifficultNoteCount"
>;

// IDroidDifficultyAttributes
oneHand?: DroidOneHandDifficultyAttributes;

// Skills; two hands by default, so strain peaks stay two-handed
new DroidAim(mods, withSliders, twoHanded = true);
new DroidFlashlight(mods, totalObjects, twoHanded = true);
new DroidReading(mods, twoHanded = true);
```

- [ ] **Step 1: Write the failing tests**

In a new `describe("Test one-hand difficulty")`, over all seven test beatmaps:

- "One-hand difficulty is not below two-hand difficulty", with no mods, Hidden, Flashlight, Relax and Autopilot: for `aimDifficulty`, `flashlightDifficulty` and `readingDifficulty`, `oneHand[key]` is at least `attributes[key] - 1e-9`, and every value in `oneHand` is finite.
- "One-hand skills do not change the aim sections": a subclass of `DroidDifficultyCalculator` whose `createSkills` filters out skills with `twoHanded === false` gives equal `difficultAimSections`.
- "One-hand attributes are restored from cached attributes": after `JSON.parse(JSON.stringify(attributes.toCacheableAttributes()))`, a new `ExtendedDroidDifficultyAttributes` has an equal `oneHand`. With `oneHand` deleted first, it is `undefined`.

- [ ] **Step 2: Run them**

Expected: FAIL, as `oneHand` is `undefined`.

- [ ] **Step 3: Add `twoHanded` to the skills**

It is a public `readonly` constructor property. Each skill keeps both exponents as private constants, `twoHandExponent` and `oneHandExponent`, and picks one. The one-hand exponents start at 1, which changes nothing, but they stay in the formulas so that tuning only has to change a number.

- Aim, for snap and agility separately, where `twoHand` is `invertRatingSummation(x, twoHandExponent)`: two hands use `twoHand`, one hand uses `Math.max(twoHand, invertRatingSummation(x, oneHandExponent))`. `pSnap` is still calculated before this.
- Flashlight: two hands use `Math.pow(x, twoHandExponent)`, one hand uses `Math.max(Math.pow(x, twoHandExponent), Math.pow(x, oneHandExponent))`.
- Reading: two hands keep Task 2's rule, one hand uses `Math.pow(x, oneHandExponent)`.
- `saveToHitObject` does nothing when `twoHanded` is `false`. Comment why: the aim sections are built from the saved values, and the index is measured with those sections.

- [ ] **Step 4: Fill in `oneHand`**

- `createSkills` adds the one-hand version of each of these skills under the same conditions as the two-hand one.
- Move the calculation of the eight values out of the `populate*` methods into one private method, `calculateHandAttributes(skills: Skill[], mods: ModMap, twoHanded: boolean): DroidOneHandDifficultyAttributes`, and call it for both. Without a skill, its values are 0, and `sliderFactor` is 1.
- Aim sections, difficult sliders, tap and rhythm are still calculated once.
- `DroidDifficultyAttributes` declares `oneHand?: DroidOneHandDifficultyAttributes` and copies it from cached attributes.

- [ ] **Step 5: Run the osu!droid difficulty test**

Expected: PASS, with every existing expected value unchanged.

- [ ] **Step 6: Add one-hand expected values**

Change the `ratings` of the test to the shape below, for `noMod`, `doubleTime` and `hidden`. The existing numbers move to `twoHand` unchanged. Fill in `oneHand` from a single failing run.

```ts
noMod: {
    tap: number;
    rhythm: number;
    twoHand: { aim: number; reading: number; total: number };
    oneHand: { aim: number; reading: number };
};
flashlight: { twoHand: number; oneHand: number };
```

Expected: PASS. Without Hidden, `oneHand.reading` equals the reading value from before Task 2.

- [ ] **Step 7: Hand over**

Run the package's tests, typecheck, lint and format check first. Suggested message: `Calculate one-hand difficulty in rebalance calculator`

---

### Task 4: Blending and star rating

**Files:**

- Create: `packages/osu-rebalance-difficulty-calculator/src/utils/DroidTwoHandUtils.ts` (export it from `src/index.ts`)
- Modify: `src/DroidDifficultyCalculator.ts`
- Test: `tests/utils/DroidTwoHandUtils.test.ts`, `tests/DroidDifficultyCalculator.test.ts`

**Interfaces:**

- Consumes: `DroidOneHandDifficultyAttributes`, `oneHand` (Task 3)
- Produces:

```ts
// DroidDifficultyCalculator, next to sumCognitionDifficulty; the existing formula, moved
static calculateStarRating(
    aimDifficulty: number,
    tapDifficulty: number,
    flashlightDifficulty: number,
    readingDifficulty: number,
): number;

// DroidTwoHandUtils.ts
export interface DroidBlendedDifficultyAttributes
    extends DroidOneHandDifficultyAttributes {
    starRating: number;
    /** The index that was used, from 0 (one hand) to 1 (two hands). */
    twoHandIndex: number;
}

export abstract class DroidTwoHandUtils {
    static blend(
        attributes: DroidOneHandDifficultyAttributes &
            Pick<IDroidDifficultyAttributes, "tapDifficulty" | "oneHand">,
        twoHandIndex: number,
    ): DroidBlendedDifficultyAttributes;
}
```

- [ ] **Step 1: Write the failing tests**

With attributes calculated from the "sphere - HIGH POWERED" test beatmap with Hidden:

- "An index of 1 gives the two-hand values": all eight values and `starRating` are exactly (`toBe`) those of the attributes.
- "An index of 0 gives the one-hand values": all eight are exactly those of `oneHand`.
- "An index in between gives values in between": at 0.5, `starRating` and the three difficulties are strictly between both ends.
- "Attributes without one-hand values are two-handed": with `oneHand: undefined`, index 0 gives the two-hand values, and `twoHandIndex` is 0.
- "The index is limited": -1 gives the result of 0, 2 gives the result of 1, and `NaN` gives the result of 1.

- [ ] **Step 2: Run them**

Expected: FAIL, as `DroidTwoHandUtils` does not exist.

- [ ] **Step 3: Implement both functions**

Each value is `Interpolation.lerp(oneHandValue, twoHandValue, twoHandIndex)`. Return the two-hand values directly at index 1 or without `oneHand`, as interpolating can be off by a rounding error. The star rating is always calculated from the resulting values with `calculateStarRating`, which `createDifficultyAttributes` now uses too.

- [ ] **Step 4: Add the one-hand star ratings to the difficulty test**

Add `total` to `oneHand` in the expected values, checked against `DroidTwoHandUtils.blend(attributes, 0).starRating`. Also check that it is at least the two-hand star rating with every mod in Task 3's first test.

- [ ] **Step 5: Run the package's tests, typecheck, lint and format check**

Expected: PASS, with every existing expected value unchanged.

- [ ] **Step 6: Hand over**

Suggested message: `Add blending of one-hand and two-hand difficulty`

---

### Task 5: Two-hand index in the performance calculator

**Files:**

- Modify: `packages/osu-rebalance-difficulty-calculator/src/DroidPerformanceCalculator.ts`, `src/structures/PerformanceCalculationOptions.ts`, `src/structures/IDroidPerformanceAttributes.ts`
- Modify: `packages/osu-difficulty-calculator/src/structures/PerformanceCalculationOptions.ts` (type only)
- Test: `tests/DroidPerformanceCalculator.test.ts`

**Interfaces:**

- Consumes: `DroidTwoHandUtils.blend` (Task 4)
- Produces: `PerformanceCalculationOptions.twoHandIndex?: number` and `IDroidPerformanceAttributes.twoHandIndex: number`

- [ ] **Step 1: Write the failing tests**

With the same beatmap and Hidden, and a score with 5 misses, 10 100s and 80% of the maximum combo:

- "The index defaults to two hands": no `twoHandIndex` gives a result equal to index 1, and its `twoHandIndex` is 1.
- "An index of 0 uses the one-hand values": `toEqual` the result of attributes whose eight values are replaced by those of `oneHand`, apart from `twoHandIndex`.
- "A lower index gives more performance points": on a full combo, `total` at 0 is above 0.5, which is above 1. `tap` and `accuracy` are the same for all three.
- "Attributes without one-hand values are two-handed": without `oneHand`, index 0 gives the `total` of index 1.
- "Cached attributes give the same result": attributes that went through `toCacheableAttributes` and JSON give an equal result at 0, 0.5 and 1.
- "The index does not carry over": calling `calculate({ twoHandIndex: 0 })` and then `calculate()` on one calculator gives the two-hand `total`.

- [ ] **Step 2: Run them**

Expected: FAIL, as the index has no effect.

- [ ] **Step 3: Use the blended values**

`handleOptions` stores `DroidTwoHandUtils.blend(this.difficultyAttributes, options?.twoHandIndex ?? 1)`. Read each of the eight values from it instead of `this.difficultyAttributes`: in `calculateAimValue`, `calculateFlashlightValue`, `calculateReadingValue`, `proportionalMissPenalty`, `calculateMaximumComboBasedMissCount` and `calculateComboBasedEstimatedMissCount`. Return its `twoHandIndex` with the result.

Add the same optional `twoHandIndex` to the live calculator's options, documented as not used by it. Consumers that switch between both calculators can then pass one set of options.

Then search the rebalance performance calculator for each of the eight names after `difficultyAttributes`, including where they are destructured.
Expected: no match.

- [ ] **Step 4: Run the package's tests**

Expected: PASS

- [ ] **Step 5: Check the whole repository**

Run from the root: `pnpm build`, `pnpm typecheck`, `pnpm lint`, `npx oxfmt --check`, `pnpm test`
Expected: all pass.

- [ ] **Step 6: Compare with the design's effect table**

With a local script that is not committed, calculate the maps used for the table with the built package.
Expected: the numbers of the "Effect" section, and no one-hand star rating below its two-hand one. Explain any difference before handing over.

- [ ] **Step 7: Hand over**

Suggested message: `Add two-hand index to rebalance performance calculation`
