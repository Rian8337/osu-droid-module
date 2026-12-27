# Two-Hand Detection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every analyzed replay a two-hand index from 0 to 1, weighted by aim difficulty, without changing any star rating or pp.

**Architecture:** The rebalance droid difficulty calculator exposes sections of difficult aim, small enough to cache with the other attributes. In the replay analyzer, `AimingTouchFinder` finds the touch that was on each object, `TwoHandLikelihoodCalculator` turns changes of cursor index between those touches into likelihoods, and `TwoHandIndexCalculator` weighs them into one index. `TwoHandChecker` only validates its input and connects the three.

**Tech Stack:** TypeScript 7, Vitest, pnpm/Lerna, tsdown.

**Spec:** `docs/superpowers/specs/2026-12-27-two-hand-detection-design.md` (steps 1 and 2 of its order of work; tuning, and the one-hand star rating and pp, are separate later work)

## Global Constraints

- No difficulty or performance value may change. Never update expected values in existing difficulty tests.
- `osu-difficulty-calculator` only gets the optional type. Its calculations do not change.
- Attributes are cached in a database. Never add data per object to them.
- The aiming touch is the one on the object. The touch that pressed is never used instead.
- Two fingers of one hand count the same as two hands.
- Document the detection for readers who do not know osu!droid. JSDoc says only what a consumer needs: what something is, its inputs and its result. Why the code does something, including the reason for each constant, goes in `//` comments next to it. Only state reasons that were checked, but leave out what was measured on the local replays: those numbers change with the dataset and belong in the spec.
- Tuning a constant must not break a unit test. Tests read limits from the class's constants, or use inputs far from any threshold and compare loosely. Exact tuned values are never asserted.
- Packages import each other's `dist`, so build a package before testing one that depends on it.
- Run package tests from the package directory. Check LSP diagnostics after each edit.
- Never commit. The maintainer reviews and commits: at the end of each task, stage its files, suggest the commit message, and wait before starting the next task. Leave any changes of theirs that are already in the working tree alone.
- `packages/osu-droid-replay-analyzer/tests/files/two-hand/` contains player names. Never stage it, and never name players or score IDs in tracked files.
- This repository is public. Never describe the behavior of private projects in code, docs or commit messages.

## Review Focus

1. Cached attributes from before this change have no aim sections: the index is 1, never 0 (Task 4).
2. Replays that cannot be matched to the beatmap (version 0, or a different object count): the index is 1, no exception (Task 4).
3. Hard Rock replays: cursor positions are flipped before being compared with objects (Task 2).
4. A touch held until the end of the map has no up event: still found as the aiming touch (Task 2).
5. Too few objects could be measured, for example a replay full of misses: the index is 1, not 0 or `NaN`, since anything below 1 will later raise the score's star rating and pp (Task 4).

---

### Task 1: Aim sections in the rebalance calculator

**Files:**
- Create: `packages/osu-rebalance-difficulty-calculator/src/utils/AimSectionBuilder.ts`
- Modify, in the same package: `src/structures/IExtendedDroidDifficultyAttributes.ts`, `src/structures/ExtendedDroidDifficultyAttributes.ts`, `src/DroidDifficultyCalculator.ts`
- Modify: `packages/osu-difficulty-calculator/src/structures/IExtendedDroidDifficultyAttributes.ts` (type only)
- Test: `tests/utils/AimSectionBuilder.test.ts`, `tests/DroidDifficultyCalculator.test.ts` in the rebalance package

**Interfaces:**
- Produces:
  - `difficultAimSections?: HighStrainSection[]` on `IExtendedDroidDifficultyAttributes`, in beatmap order, in both packages. The rebalance calculator always sets it; it is undefined for attributes cached before this change and for all live attributes, which the property's documentation says in each package.
  - `class AimSectionBuilder { static readonly maxGapObjects = 4; static readonly maxGapTime = 2000; static readonly maxSections = 100; static build(objects: readonly Pick<DroidDifficultyHitObject, "aimStrainWithSliders" | "startTime" | "endTime">[]): HighStrainSection[] }`, internal, not exported from `index.ts`. The three constants are public so that tests can follow them.

- [ ] **Step 1: Write the failing builder tests.**

```ts
// Close enough in time that only the amount of easy objects can end a section.
const defaultInterval = AimSectionBuilder.maxGapTime / (AimSectionBuilder.maxGapObjects + 2);
const build = (strains: number[], interval = defaultInterval) =>
    AimSectionBuilder.build(
        strains.map((s, i) => ({ aimStrainWithSliders: s, startTime: i * interval, endTime: i * interval })),
    );
const ranges = (strains: number[]) => build(strains).map((s) => [s.firstObjectIndex, s.lastObjectIndex]);

test("No strain gives no sections", () => {
    expect(build([])).toEqual([]);
    expect(build([0, 0, 0])).toEqual([]);
});
test("Easy objects at the edges are left out", () => {
    expect(ranges([0, 1, 1, 0])).toEqual([[1, 2]]);
});
test("Sections are joined across at most `maxGapObjects` easy objects", () => {
    const { maxGapObjects: maxGap } = AimSectionBuilder;
    const withGap = (gap: number) => [1, ...new Array<number>(gap).fill(0), 1];
    expect(ranges(withGap(maxGap))).toEqual([[0, maxGap + 1]]);
    expect(ranges(withGap(maxGap + 1))).toEqual([[0, 0], [maxGap + 2, maxGap + 2]]);
});
test("Sections are joined across at most `maxGapTime`", () => {
    const { maxGapTime } = AimSectionBuilder;
    expect(build([1, 1], maxGapTime)).toHaveLength(1);
    expect(build([1, 1], maxGapTime + 1)).toHaveLength(2);
    // Easy objects in between do not extend the limit.
    expect(build([1, 0, 1], maxGapTime * 0.75)).toHaveLength(2);
});
test("Longer and harder sections have a higher sum", () => {
    const { maxGapObjects: maxGap } = AimSectionBuilder;
    const gap = new Array<number>(maxGap + 1).fill(0);
    const [long, short, easier] = build([1, 1, 1, ...gap, 1, ...gap, 0.7]).map((s) => s.sumStrain);
    expect(long).toBeGreaterThan(short);
    expect(short).toBeGreaterThan(easier);
});
test("Keeps the `maxSections` hardest sections in beatmap order", () => {
    const { maxGapObjects: maxGap, maxSections } = AimSectionBuilder;
    const spacing = maxGap + 2;
    const easier = 50;
    const strains = Array.from({ length: (maxSections + easier) * spacing }, (_, i) =>
        i % spacing ? 0 : i < easier * spacing ? 0.7 : 1,
    );
    expect(build(strains).map((s) => s.firstObjectIndex)).toEqual(
        Array.from({ length: maxSections }, (_, i) => (easier + i) * spacing),
    );
});
```

- [ ] **Step 2: Write the failing calculator tests** with the `Kenji Ninuma - DISCOPRINCE (peppy) [Normal]` fixture:
  - sections are not empty, are within the object count, and do not overlap
  - with Autopilot (`mods.set(new ModAutopilot())`), `difficultAimSections` equals `[]`
  - `new ExtendedDroidDifficultyAttributes(cached).difficultAimSections` equals that of `cached`, and is undefined when the property is removed from `cached`

  Run both files with `npx vitest run --config ../../vitest.config.mts <file>`. Expected: only the new tests fail.

- [ ] **Step 3: Implement.** The weight is `MathUtils.offsetLogistic(strain / maxStrain, 0.5, 12)`. Keep weights of at least 0.1, join two kept objects when at most `maxGapObjects` dropped objects and at most `maxGapTime` ms (end of the first to start of the second) separate them, include their weights in the sum, keep the `maxSections` highest sums, then sort by index and round the sums to 2 decimals. Find the maximum with `MathUtils.max`, not a spread, so long maps cannot overflow the stack. In `populateAimAttributes`, after the Autopilot return, pass the difficulty objects, whose times already include the speed multiplier. The property defaults to `[]` and is copied as is from cached attributes. Document on it that `sumStrain` holds summed relative weights, not raw strain.

- [ ] **Step 4: Run the full test suite, typecheck and build in both calculator packages.** Expected: all pass, with no existing expected value touched.

- [ ] **Step 5: Stage and hand over:** `Expose difficult aim sections in rebalance droid difficulty attributes`

---

### Task 2: Find the aiming touch

**Files:**
- Create: `packages/osu-droid-replay-analyzer/src/analysis/AimingTouchFinder.ts`, `src/analysis/structures/AimingTouch.ts`
- Test: `tests/AimingTouchFinder.test.ts`, `tests/helpers/createReplay.ts`

**Interfaces:**
- Produces:
  - `interface AimingTouch { readonly cursorIndex: number; readonly group: CursorOccurrenceGroup }`
  - `class AimingTouchFinder { constructor(beatmap: DroidPlayableBeatmap, data: ReplayData); find(): (AimingTouch | null)[] }`, one entry per object. Internal, not exported from `index.ts`.
  - Test helper `createReplay(options: { positions: Vector2[]; touches: { cursor: number; down: number; up?: number; path: [time: number, x: number, y: number][] }[]; interval?: number; mods?: ModMap; replayVersion?: number; misses?: number[]; sliders?: number[]; offsets?: Record<number, number> })` returning `{ beatmap: DroidPlayableBeatmap; data: ReplayV3Data }`. Circles start at 1000 ms, `interval` (default 200) apart, each hit with offset 0. The first `path` entry is the down event. Follow `SliderCheeseChecker.test.ts` for building the data.

Rules, with times in replay time:
- Return `null` for misses, spinners, and sliders whose `ReplayRules.createForVersion(version).evaluateSliderHeadHit(...)` gives `wasHitInWindow: false`. The hit time is `startTime + accuracy`, or `hitTime` of that evaluation for sliders.
- A touch covers the object if it went down no later than the hit, or no later than 20 ms after the hit when no touch covers it otherwise, had not ended before it, and was within `radius * 1.15` of `stackedPosition`.
- Take the position from `CursorData.nonUpPositionAt(Math.max(hitTime, group.startTime))`, with y flipped (`Playfield.baseSize.y - y`) for Hard Rock as `ThreeFingerChecker` does.
- If several touches cover it, prefer: the previous object's aiming touch, then one that was down before the pressing touch, then the nearest. The pressing touch is the one with the latest down event on any cursor within the same limit.
- A `null` entry clears the "previous object's aiming touch".

- [ ] **Step 1: Write the failing tests.** Each asserts the `cursorIndex` list from `find()`:

| Test name | Setup | Expected |
| --- | --- | --- |
| Drag with side taps | Cursor 0 held and moving across 3 objects; cursor 1 taps far away at each hit | `[0, 0, 0]` |
| Tap on top of the aim cursor | Cursor 0 held on the first object and slightly off centre; cursor 1 presses its exact centre | `[0]` |
| Alternating fingers | Cursors 0, 1, 0 each press their own object | `[0, 1, 0]` |
| No touch on the object | Only a side tap, away from the object | `[null]` |
| Miss | Object 1 of 3 missed, cursor 0 dragging | `[0, null, 0]` |
| Touch without an up event | Cursor 0 held to the end, `up` omitted | `[0, 0]` |
| Hard Rock | HR mods; recorded y is `384 - stackedPosition.y` | `[0, 0]` |

Add one slider test: a head with `accuracy` beyond the 50 window gives `null`.

- [ ] **Step 2: Run and see them fail:** `npx vitest run --config ../../vitest.config.mts tests/AimingTouchFinder.test.ts`

- [ ] **Step 3: Implement** using `CursorData.lastGroupIndexAt` for lookups, not a scan over all groups.

- [ ] **Step 4: Run again, then typecheck.** Expected: PASS.

- [ ] **Step 5: Stage and hand over:** `Add aiming touch detection for replays`

---

### Task 3: Likelihoods and index

**Files:**
- Create: `packages/osu-droid-replay-analyzer/src/analysis/FlickDetector.ts`, `src/analysis/TwoHandLikelihoodCalculator.ts`, `src/analysis/TwoHandIndexCalculator.ts`, `src/utils/CursorPositionUtils.ts`
- Modify: `src/analysis/AimingTouchFinder.ts` (use `CursorPositionUtils`)
- Test: `tests/FlickDetector.test.ts`, `tests/TwoHandLikelihoodCalculator.test.ts`, `tests/TwoHandIndexCalculator.test.ts`

**Interfaces:**
- Consumes: `AimingTouch` (Task 2), `HighStrainSection`.
- Produces, all internal and not exported from `index.ts`:
  - `abstract class CursorPositionUtils { static toPlayfield(position: Vector2, isHardRock: boolean): Vector2 }`, the Hard Rock flip that `AimingTouchFinder` now does itself.
  - `class FlickDetector { constructor(beatmap: DroidPlayableBeatmap); isFlick(previous: PlaceableHitObject, current: PlaceableHitObject, touch: AimingTouch): boolean }`, where `touch` aimed `previous`.
  - `class TwoHandLikelihoodCalculator { constructor(beatmap: DroidPlayableBeatmap, touches: readonly (AimingTouch | null)[]); calculate(): (number | null)[] }`. It needs no replay, so tests can pass touches directly.
  - `class TwoHandIndexCalculator { static calculate(sections: readonly HighStrainSection[], likelihoods: readonly (number | null)[]): number }`

Likelihood of object `i`, in this order:

1. `null` if it or the previous object has no aiming touch.
2. If the objects have different touches and less than 100 ms of real time between the end of the previous object and the start of this one, `null`, except for a jump with a genuine change (rule 4), which stays `1`.
   Otherwise, `0` if the previous `stackedEndPosition` is within `3 * radius` of its `stackedPosition`. The other cases are "jumps".
3. `0` if both objects have the same touch.
4. Different cursor index: `1` if genuine. The change is genuine if both touches were down at the same time. If not, take whichever of the two touches has the higher cursor index: the change is genuine if, when that touch went down, another aiming touch from `touches` on a lower cursor index was down.
5. Any other new touch: the same cursor index, or a shifted one (a change that is not genuine). The surrounding jumps are up to 8 before and 8 after it, at most 2 seconds of real time away, itself excluded.
   - `null` unless at least 35% of the surrounding jumps with a new touch have a flick, out of at least 4. Jumps that start from a slider are left out, since following a slider can look like a flick.
   - Otherwise `0.9 * MathUtils.smoothstep(ratio, 0.4, 0.6)`, where `ratio` is the share of genuine changes among at least 4 surrounding jumps, and at least `0.1` for a shifted index.

A flick: over the last 40 ms of real time before the last recorded position of the touch (so multiplied by `speedMultiplier`, and not before the touch started), it moved more than `0.3 * radius` along the direction from the previous `stackedEndPosition` to the current `stackedPosition`. The up event has no position.

The 0.4 to 0.6 range sits in the gap the data shows between 37% and 63%.

Index: each object in a section weighs `sumStrain / (lastObjectIndex - firstObjectIndex + 1)`; objects outside sections weigh nothing. The index is `sum(weight * likelihood) / sum(weight)`, where a `null` likelihood counts as 1. It is `1` if the total is 0, or if a section ends past the last object.

All these numbers are starting values, so make them named constants with a comment saying they still need tuning.

- [ ] **Step 1: Write the failing flick tests** for `isFlick`: moving toward the next object while lifting is `true`; staying still, moving away, moving sideways, and moving toward it only long before lifting are `false`; Hard Rock with unflipped cursor positions is `true`; a movement toward it from 55 to 45 ms before the last position, in replay time, is `true` with Double Time (a 60 ms window) and `false` without mods.

- [ ] **Step 2: Write the failing likelihood tests.** Objects alternate between (100, 192) and (400, 192), 200 ms apart, and touches are built directly.

| Test name | Touches | Expected likelihoods |
| --- | --- | --- |
| One finger dragging | 10 objects, one touch | first `null`, the rest 0 |
| One finger hopping with flicks | 10 objects, a new touch each on cursor 0, each flicking to the next | first `null`, the rest 0 |
| Hopping without flicks | The same, without movement | all `null` |
| Some jumps without a flick | 12 objects hopping with flicks, except from object 5 | first `null`, the rest 0 |
| Alternating fingers | 10 objects, cursors 0, 1, 0, 1, ... each held into the next press | first `null`, the rest 1 |
| Shifted index | Cursor 1 hops objects 0 to 4, cursor 0 hops 5 to 9, no overlap, with flicks | above 0 and below 0.5 at object 5, 0 at the others after the first |
| Shifted index without flicks | The same, without flicks | all `null` |
| Same index among frequent changes | 12 objects alternating with flicks, except object 6 is a new touch with object 5's index | above 0.5 and below 1 at object 6 |
| The same, without flicks | The same, without flicks | `null` at object 6 |
| Close objects | 10 objects 1 radius apart, alternating fingers | first `null`, the rest 0 |
| Fast objects | 10 objects less than 100 ms apart, a new touch each, close together or jumps | all `null`; 0 when dragged |
| Distant jumps | 10 objects hopping with flicks, almost 2 s apart | `null` at object 5 |
| Missing touch | 5 objects, one touch, none at object 2 | `[null, 0, null, null, 0]` |

- [ ] **Step 3: Write the failing index tests** with `calculate(sections, likelihoods)`:

| Test name | Sections (first to last, sum) | Likelihoods | Expected |
| --- | --- | --- | --- |
| Weighted by difficulty | 1 to 1, 0.75; 3 to 3, 0.25 | `[null, 1, 0, 0]` | 0.75 |
| Spread evenly in a section | 0 to 3, 2 | `[1, 0, 0, 1]` | 0.5 |
| Objects outside sections are ignored | 0 to 1, 1 | `[0, 0, 1, 1]` | 0 |
| Unknown objects count as two hands | 0 to 3, 4 | `null`, then three 0 | 0.25 |
| Sections of another beatmap | 0 to 8, 9 | six 0 | 1 |
| Nothing measured | 0 to 1, 1 | `[null, null]` | 1 |
| No sections | none | `[0, 0]` | 1 |

- [ ] **Step 4: Run the three files and see them fail:** `npx vitest run --config ../../vitest.config.mts tests/FlickDetector.test.ts tests/TwoHandLikelihoodCalculator.test.ts tests/TwoHandIndexCalculator.test.ts`

- [ ] **Step 5: Implement the classes.**

- [ ] **Step 6: Run again with `tests/AimingTouchFinder.test.ts`, then typecheck.** Expected: PASS.

- [ ] **Step 7: Stage and hand over:** `Add two-hand likelihood and index calculation`

---

### Task 4: Rewrite `TwoHandChecker`

**Files:**
- Rewrite: `packages/osu-droid-replay-analyzer/src/analysis/TwoHandChecker.ts`
- Create: `src/analysis/structures/TwoHandInformation.ts`
- Delete: `src/analysis/objects/IndexedHitObject.ts` (only the old checker uses it)
- Modify: `src/ReplayAnalyzer.ts`, `src/index.ts`, `README.md`
- Test: `tests/TwoHandChecker.test.ts`

**Interfaces:**
- Consumes: `difficultAimSections` (Task 1), `AimingTouchFinder` and `createReplay` (Task 2), `TwoHandLikelihoodCalculator` and `TwoHandIndexCalculator` (Task 3).
- Produces:
  - `interface TwoHandInformation { readonly twoHandIndex: number; readonly likelihoods: readonly (number | null)[] }`. The index is 1 when it could not be measured; document that on the property. A `null` likelihood means the object could not be judged.
  - `TwoHandChecker` keeps its constructor `(beatmap, attributes, data)` and `check(): TwoHandInformation`. It contains only the checks below and the calls to the three classes. Detection rules belong in those classes.
  - `ReplayAnalyzer.twoHandIndex = 1` replaces `is2Hand` and `twoHandedNoteCount`. This is a breaking change for the release notes.

Return `{ twoHandIndex: 1, likelihoods: [] }` when `difficultAimSections` is undefined, `replayVersion < ReplayVersions.oldestPlayable`, or the object counts of the beatmap and replay differ.

- [ ] **Step 1: Write the failing tests** with `createReplay` and one section covering every object except the first, which has no jump to judge. These cover the whole path from cursor data to index; the rules themselves are tested in Tasks 2 and 3.

| Test name | Setup | Expected |
| --- | --- | --- |
| One finger dragging with side taps | 10 objects | index 0 |
| Alternating fingers | 10 objects, cursors 0, 1, 0, 1, ... each held into the next press | index 1, 10 likelihoods |
| Resting finger shifts the index | Cursor 0 rests away from all objects for objects 0 to 4 while cursor 1 hops; it lifts, then cursor 0 hops objects 5 to 9 | likelihood below 0.5 at object 5 |
| All missed | 5 misses | index 1, 5 `null` likelihoods |
| Live or older cached attributes | `difficultAimSections` undefined | index 1, no likelihoods |
| Replay version 0 | | index 1, does not throw |
| Different object count | one entry removed from `hitObjectData` | index 1, no likelihoods |

- [ ] **Step 2: Run and see them fail:** `npx vitest run --config ../../vitest.config.mts tests/TwoHandChecker.test.ts`

- [ ] **Step 3: Implement** the checker. In `ReplayAnalyzer.checkFor2Hand`, set `twoHandIndex`, and set `hasBeenCheckedFor2Hand` to `true` as the other checks do. Export `TwoHandInformation` from `index.ts`. In the README, replace "Two hand detection is still a WIP." with "Two-hand detection reports how much of the aim was likely done with two hands or two fingers, but does not affect star rating or performance points yet. It needs attributes from the rebalance calculator."

- [ ] **Step 4: Run the package's tests, typecheck and build.** Expected: PASS.

- [ ] **Step 5: Stage and hand over:** `Rewrite two-hand detection to use cursor index changes`

---

### Task 5: Check against real replays

**Files:** none tracked. The script goes in the session scratchpad.

- [ ] **Step 1: Run `ReplayAnalyzer.checkFor2Hand` over the local dataset** with attributes from the rebalance calculator, and print per replay: index, the share of jumps with a genuine change, and the share aimed by the same touch. The dataset is in `tests/files/two-hand/`: `manifest.json` gives `scoreId` and `beatmapId`.

- [ ] **Step 2: Compare with the spec's measurements.** Expected:
  - all 74 replays run without errors; list any that could not be measured and why
  - `difficultAimSections` is at most 7 KB as JSON for every map
  - the 19 dragging replays have an index near 0
  - the 5 replays labelled `one-hand` in the manifest score below all 11 replays with 63% to 82% index changes
  - hiding the index changes of those 11 replays does not noticeably lower their index

If one of these fails, find out why before changing any constant, and report it.

- [ ] **Step 3: Verify the repository:** `pnpm build`, then `pnpm typecheck`, `pnpm lint` and `pnpm test`, then `npx oxfmt --check`. Expected: all pass.

- [ ] **Step 4: Report** the index distribution and the replays between the two groups, as the starting point for labelling and tuning.
