# One-hand star rating

## Intent

Aiming with one hand is harder than sharing jumps between two, but the rebalance calculator rates every osu!droid score as if two hands were used. The two-hand detector now measures how much of a score was aimed with two hands, as an index from 0 (one finger) to 1 (two hands). This design uses that index to give one-handed scores a higher star rating and more pp.

It replaces the "One-hand difficulty" outline in `2026-12-27-two-hand-detection-design.md`.

## Goals

- Each score is rated between a one-hand and a two-hand difficulty, according to its index.
- Star rating and pp come from the same blended values.
- Aim, flashlight and reading are all covered.
- The one-hand and two-hand strengths can be tuned separately per skill.

## Non-goals

- Tuning. The two-hand aim values are known to be too high, but lowering them comes after this.
- The live calculator (`osu-difficulty-calculator`) and osu!standard ratings do not change.
- The tap and slider cheese penalties do not change.

## Approaches

- **A. Store both versions of the affected values and blend them (chosen).** Exact at both ends, and scores can be rated from cached attributes. It costs eight more numbers per map and running three skills twice.
- **B. Store only the one-hand difficulties.** Smaller, but the miss penalty would use two-hand strain counts. With 5 misses this is usually within 0.5% pp, but was 19% off on one map.
- **C. Recalculate every score with its index.** Exact in between as well, but caching attributes per map would no longer help.

## Difficulty per object

Two hands make an object easier, which each skill expresses as an exponent below 1 on the difficulty of an object. An exponent of 1 means no penalty.

| Skill | Two-hand exponent | One-hand exponent | Today |
| --- | --- | --- | --- |
| Aim (snap and agility, through `invertRatingSummation`) | 0.82 | 1 | 0.82 |
| Flashlight | 0.9 | 1 | 0.9, not labelled as a touch penalty |
| Reading (high approach rates only, since 2026-12-30) | 0.89 | 1 | none; removed on 2026-10-30 |

The two-hand flashlight and reading exponents are the ones osu!lazer uses for its Touch Device mod. For aim, osu!lazer uses plain powers of 0.93 for snap and 0.89 for agility.

An exponent below 1 raises small values instead of lowering them, so two rules keep the order right:

- **Aim and flashlight:** the one-hand difficulty of an object is the higher of its one-hand and two-hand values. The two-hand value stays exactly as it is today.
- **Reading:** the two-hand difficulty of an object is the lower of its original and penalized values. The one-hand value stays exactly as it is today. Since 2026-12-30, this only applies to the difficulty of high approach rates: density, Hidden and Traceable are about finding out where and when to aim, which takes the same skill with any number of hands. The measurements below are from before that.

So one-hand difficulty is never below two-hand difficulty. This held for aim, flashlight, reading and star rating on all 51 maps, each without mods, with Hidden and with Flashlight.

Flow aim and spinners have no penalty today, and get none. The choice between snapping and flowing keeps using the values before the penalty.

## Calculation

- `DroidAim`, `DroidFlashlight` and `DroidReading` take whether to calculate for one or two hands.
- `DroidDifficultyCalculator` runs them for both. Only the two-hand skills save values to the difficulty objects, as `difficultAimSections` is built from them. The index is measured with those sections, so they cannot depend on it.
- Strain peaks stay two-handed.
- Calculating a map takes about 1.5 times as long: 71 ms instead of 46 ms on average on the 51 maps.

### Why not the Touch Device mod

osu!standard applies these penalties when `ModTouchDevice` is enabled. osu!droid does not use the mod here:

- A mod is either on or off, while the index can be anywhere between 0 and 1.
- One-hand and two-hand values would need separate calculations and separately cached attributes.
- Every osu!droid score is played by touch, so the mod would not say anything about how many hands were used.

Instead, one calculation with the score's own mods returns both sets of values, and `twoHandIndex` decides between them when the score is rated.

## Attributes

The existing properties, including `starRating`, are the two-hand values. `IDroidDifficultyAttributes` gains one optional property, `oneHand`, with the one-hand version of every value that differs:

- `aimDifficulty`, `aimDifficultSliderCount`, `aimDifficultStrainCount`, `aimTopWeightedSliderFactor`, `sliderFactor`
- `flashlightDifficulty`
- `readingDifficulty`, `readingDifficultNoteCount`

Attributes cached without `oneHand` are rated as two-handed at any index. Consumers must recalculate cached attributes to get one-hand ratings, and because two-hand reading changes.

## Rating a score

One exported function takes attributes and an index, and returns the blended values with their star rating:

```ts
value = Interpolation.lerp(oneHandValue, twoHandValue, twoHandIndex);
```

- The star rating is calculated from the blended difficulties with the formula the difficulty calculator uses, moved to one shared place. It is not a blend of two star ratings.
- `PerformanceCalculationOptions` gains `twoHandIndex`, limited to 0 to 1 with a default of 1. `DroidPerformanceCalculator` uses the blended values wherever it reads one of the eight, and returns the index with its result, like the other penalties.
- A beatmap shown without a score has the two-hand star rating. The one-hand one is the function's result at index 0.

## Effect

Change in percent on 51 maps, as minimum / median / 90th percentile / maximum:

| | No mod | Hidden | Flashlight |
| --- | --- | --- | --- |
| Two-hand star rating, compared with today | -8.6 / 0 / 0 / 0 | -16.9 / -3.8 / -2.4 / -1.5 | -7.8 / 0 / 0 / 0 |
| Two-hand pp, compared with today | -16.5 / 0 / 0 / 0 | -35.5 / -6.5 / -4.7 / -1.7 | -15.1 / 0 / 0 / 0 |
| One-hand star rating, compared with today | +0.1 / +3.0 / +13.5 / +20.8 | +0.1 / +2.5 / +11.5 / +18.0 | +0.4 / +4.9 / +12.5 / +19.0 |
| One-hand pp, compared with two-hand | +0.1 / +6.6 / +30.1 / +49.7 | +6.8 / +16.5 / +33.4 / +56.9 | +0.8 / +11.5 / +30.8 / +48.3 |

- **Reading lowers existing ratings.** Without a replay, or with an unmeasured one, a score counts as two-handed, so it loses the reading part too. This mostly affects Hidden. It departs from the detector design, where unmeasured scores kept today's value.
- **The one-hand values have no penalty at all**, so the gap is the largest it can be with these two-hand exponents. Tuning can narrow it by lowering the one-hand exponents, or widen it by lowering the two-hand ones.

## Testing

### Expected values

The difficulty tests stop at the first wrong value, so updating them takes one run per value. Before any difficulty changes, the four difficulty calculator test files (osu!droid and osu!standard, in both calculators) switch their value checks to `expect.soft`. One run then reports every wrong value, and the test still fails. The expected values and tolerances stay the same in this step.

The rebalance osu!droid tests then get one-hand values next to the existing ones, which become the two-hand values:

```ts
noMod: {
    tap, rhythm,
    twoHand: { aim, reading, total },
    oneHand: { aim, reading, total },
},
flashlight: { twoHand, oneHand },
```

- Tap and rhythm are the same for both, so they are listed once.
- The one-hand `total` is the star rating from the blending function at index 0, so it is added together with that function.
- A Hidden case with the same shape as `noMod` is added, as Hidden is where the reading penalty matters most and no test covers it.

These values change whenever the exponents are tuned, as they do with any other difficulty change.

### Behavior

- Without `oneHand`, any index gives the two-hand result. An index of 1 gives the same star rating and pp as no index.
- An index of 0 gives exactly the one-hand values, and 0.5 lies between both ends.
- One-hand difficulty and star rating are never below the two-hand ones on the existing test beatmaps, with no mods, Hidden, Flashlight, Relax and Autopilot.
- `difficultAimSections` and the values saved to difficulty objects are the same as when only the two-hand skills run.
- `oneHand` survives being converted to cacheable attributes and back.
- The tests in this section compare results with each other, so tuning the exponents does not break them.
- The expected values in the existing droid tests change because of reading. They are only updated with the maintainer's approval, after checking that values without a reading part stay the same.

## Order of work

1. Switch the difficulty tests to `expect.soft` without changing any expected value, and add the Hidden case with today's values.
2. Add the reading penalty. This is the only step that changes existing ratings, so it can be reviewed separately.
3. Give the three skills a one-hand version, and store its results in `oneHand`.
4. Add the blending function and the shared star rating formula.
5. Add `twoHandIndex` to the performance calculator.
6. Tune the exponents in a separate step.

## Tuning

The values without a penalty follow osu!standard, and playing by touch is considered never harder than that. So the unpenalized value is the upper limit for one-hand difficulty, and the final one-hand exponents are expected to be below 1.

An exponent below 1 raises low values, so aim and flashlight can still be above that limit on easy objects. Capping them like reading fixes this, but lowers two-hand ratings a little, so its effect is measured first. After that come the exponents, starting with two-hand aim.
