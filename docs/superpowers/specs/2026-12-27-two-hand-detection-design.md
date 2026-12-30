# Two-hand detection design

## Intent

Detect from a replay's cursor data how much of a score's aim was done with two hands, and use the result to rate one-handed aim as the harder feat it is, in both star rating and pp. Two-handed aim keeps its current value.

## Current state

- `TwoHandChecker` assigns cursors to objects but always returns `is2Hand: false` and 0 notes. Nothing reaches the performance calculators.
- Its 30 degree rule judges the direction of tiny movements, which is mostly noise.
- It predates the current replay rules. It scans the whole hit window instead of using the recorded hit offset, and ignores `ReplayRules` for slider heads.
- A cursor index is Android's pointer ID, which is normally reused after a finger lifts. It does not name a finger or a hand, but a *change* of index between two presses does mean something (see Likelihood).

## Goals

- A likelihood from 0 to 1 per object that a different finger aimed it than the previous object. Two fingers of one hand count the same as two hands (decided by the maintainer): the replay cannot tell them apart, and both skip movement that aim pp rewards.
- A two-hand index from 0 to 1 per score, measured on its jumps and weighted by aim difficulty.
- A star rating and pp per score that blend a one-hand and a two-hand aim difficulty by the index, in the rebalance calculator only.
- `osu-difficulty-calculator` only stays type-compatible with the detector. Its values do not change.

## Non-goals

- Catching every two-handed score. Two hands alternating without overlap can look the same as one finger hopping.
- Naming which hand did what, or accusing players. This is a pp adjustment, not an anti-cheat verdict.

**What would make this a failure:** rating scores aimed with one finger as two-handed although their replay shows otherwise, or giving any score less pp than it has today. When a change between touches is ambiguous, it counts as one finger.

## Approaches

1. **Per-object likelihood, weighted by aim difficulty (chosen).** Explainable per object and can be tuned with little labelled data. The calculators have to expose per-object aim weights.
2. **Only count overlapping touches.** Simple, but in an index 0, 1, 0 alternation the step back to 0 often has no overlap, so it misses about half of the evidence. It remains the fallback if the ambiguous case cannot be tuned.
3. **Train a classifier.** Needs a large labelled set that does not exist, and its output is hard to explain to players.

## Design

### Finding the aiming touch

For each object that was hit, take the time it was hit (`startTime + accuracy`) and find the touches covering the object then. Slider heads go through `ReplayRules.evaluateSliderHeadHit`. A touch is a `CursorOccurrenceGroup`; its cursor index is kept for the likelihood.

The aiming touch is the one *on the object*, not the one whose press triggered the hit. A player can hold the aim cursor on the object and tap at the side of the screen, and the object is still hit. The side tap's index is never compared.

When several touches cover the object, pick in this order:

1. The touch that aimed the previous object.
2. A touch that was already down before the press that hit the object, since the press may be a tap made on top of the aim cursor.
3. The touch nearest to the object's centre.

If no touch covers the object, there is no aiming touch. The pressing touch is not used instead. Misses, unhit slider heads and spinners break the chain, so the next object gets no likelihood.

### Likelihood

A single finger has to lift before it can press again, and Android then normally gives it the lowest free index, the same one as before. So when consecutive objects are *aimed* by touches with different indexes, a second finger was involved.

| Between two objects | Likelihood |
| --- | --- |
| Same touch moves across | 0 |
| Close objects, new touch at least 100 ms after the previous object | 0 |
| Close objects, new touch sooner than that | Unknown; counts as 1 |
| Jump, new touch, different index | 1 |
| Jump, new touch, different index, but the lower index was held by a touch that aimed nothing (a resting or tapping finger shifted the index) | As for the same index, but at least 0.1 |
| Jump, new touch, same index | 0, rising to 1 as jumps that look like they needed a second finger become frequent around it |
| Jump with fewer than 4 lifted jumps around it, itself included | Unknown; counts as 1, or is left out if it is easy |
| No aiming touch found | Unknown; counts as 1 |

Two aiming touches that are down at the same time are always a genuine index change, never a shifted one.

The same index does not prove one finger: two hands that never overlap both get index 0. What tells them apart is *finger speed*. One finger has to travel to the next object after it lifts, while a second finger can already be waiting there. One finger could not have made a jump when the next press comes within 10 ms of lifting, or needs more than 8 osu!pixels per ms. Genuine index changes count as jumps that needed a second finger too.

A single jump says little, so the share is taken over the jump and up to 8 lifted jumps on each side, at most 2 seconds away, the same limit as for joining sections. The likelihood rises from 0 at a share of 10% to 1 at 30%. Drags are left out of the share, since a finger that is not lifted has no speed above the screen.

The 100 ms are measured from the end of the previous object with the speed multiplier applied. They only apply to close objects, as jumps are judged by finger speed.

**A jump that one finger could have made counts as one finger**, so slow two-handed play without overlap is rated as one-handed. This was accepted by the maintainer (2026-12-29): on slow jumps a second hand helps little, and counting them as two hands took part of the one-hand rating from players who do use one finger. An absolute strain limit does not solve it, since known one-handed replays are as difficult as the unclear ones.

Between 5 and 8 osu!pixels per ms, one finger can make the jump but has to hurry. It is then seen moving to the next object just before it lifts: a *flick*. A jump at that speed without a flick counts as one that needed a second finger. A flick is a movement of more than 0.3 radii in the last 40 ms of a touch, within 30° of the direction to the next object. The angle matters: fingers also slide in other directions, and a long slide to the side is no sign of going to the next object.

A missing flick only counts on fast jumps. On slower ones, many one-finger players do not flick, and counting it would take part of their rating. It also does not count after a slider, because the finger follows it until its end and does not leave it as it leaves a circle. It does count after a burst of close objects: a finger that stays on the burst has less time left to travel, so it has to hurry even more.

On slow maps, jumps are often too isolated to judge, and counting them as two hands gave scores without any sign of a second finger an index of up to 0.9. Such a jump is left out of the index when it does not look like it needed a second finger itself, and the beatmap does not require more than 2.5 osu!pixels per ms for it. That is the distance between the objects over the real time between them, not the speed of the finger. Counting these jumps as one hand instead would lower the index without evidence. Leaving out *every* easy jump, for example in the difficulty calculation, does not work: the hard jumps that are unknown then decide the index, and many maps have hardly any jumps left. The limit is a choice of which jumps are easy enough not to matter (2026-12-30).

The start of a touch is not used. A finger could keep sliding for a moment in the direction it came from, but that is almost never recorded, not even for known one-handed replays.

At first, flicks were evidence for one finger on every jump, which left most jumps of players who rarely flick unknown. They were removed when finger speed was added, and came back in the form above on the same day.

### Aim weights

Difficulty attributes are cached in a database, so they cannot hold a weight for every object. The rebalance `DroidDifficultyCalculator` instead adds `difficultAimSections` to the extended droid attributes, using the `HighStrainSection` type that three-finger detection already caches. The live calculator only declares the optional property, so the checker accepts its attributes and returns the default index for them.

- An object's weight is a logistic curve of its `aimStrainWithSliders` relative to the map's highest, as in `countDifficultSliders`.
- Objects with a weight of at least 0.1 form sections. Sections separated by at most 4 easier objects and at most 2 seconds are joined, so a section never spans a break. After 2 seconds, aim strain has decayed to 4%, and the reading evaluator uses the same limit for relating angles. The time is measured with the speed multiplier applied.
- At most 100 sections are kept, those with the highest summed weight.
- The checker spreads a section's summed weight evenly over its objects. This works because aim strain changes gradually.

Measured on the 73 replays with their mods, as JSON (the current cached attributes are about 1.8 KB at the median and 11.9 KB at most):

| Format | Median size | Largest | Largest change to the index |
| --- | --- | --- | --- |
| One weight per object | 44 KB | 332 KB | 0.01 |
| Top 100 objects | 5.4 KB | 5.5 KB | 0.30 |
| Sections, not joined | 1.7 KB | 46 KB | 0.05 |
| **Joined sections, at most 100** | **0.7 KB** | **6.6 KB** | **0.05** |

The median change to the index is below 0.001 for the chosen format. Computing weights while analyzing the replay would need no storage, but would run a full difficulty calculation for every replay, which is what the cache avoids.

Attributes cached before this change have no sections. The checker then returns the default index of 1, and consumers must recalculate those attributes.

### Index

The index is the weighted average of the likelihoods of the jumps, with unknown jumps counting as 1. Close objects are left out: anyone can aim them with one finger, so they say nothing about the player, and long streams would hide jumps that were aimed with two hands. Easy jumps that are too isolated to judge are left out of everything, as if they were not in the beatmap. When jumps are less than 5% of the remaining weight, all remaining objects count instead, as so few jumps cannot speak for the whole score.

The index defaults to 1 whenever it could not be measured: the replay cannot be matched to the beatmap, or the attributes have no aim sections or belong to another version of the beatmap. At an index of 1 a score is rated as two-handed, which is today's value, so an unmeasured score keeps its current value, and consumers can store the index as a plain number that defaults to 1. The cost is that a stored 1 does not say whether the score was two-handed or never measured. Both are rated the same.

### One-hand difficulty (later work)

> Replaced by `2026-12-27-one-hand-star-rating-design.md`, which also covers flashlight and reading. Two-hand ratings no longer stay exactly as they are today, because reading gets its penalty back.

The rebalance `DroidAim` always applies a touch device adjustment that lowers snap and agility difficulty, based on osu!lazer's Touch Device mod. Jumps are easier when several fingers can share them, so today's aim difficulty is in effect the two-hand one. The one-hand aim difficulty is the same calculation with that adjustment eased.

```ts
aimDifficulty = Interpolation.lerp(oneHandAimDifficulty, twoHandAimDifficulty, twoHandIndex);
```

- The blended aim difficulty gives the score's star rating and its aim pp. At the default index of 1, both are the same as today.
- The difference depends on the map, so no separate bonus setting is needed. It is large for jumps and close to nothing for streams.
- The rebalance attributes gain a few numbers per map for the one-hand result, never data per object. Attributes cached without them fall back to the two-hand values.
- A beatmap shown without a score has no index, and keeps today's star rating. The one-hand rating can be shown next to it.
- The existing tap and slider cheese penalties are separate and unchanged.

Measured on the 50 maps without mods, by raising the adjustment's exponent from 0.82:

| Exponent | Median star rating change | Largest |
| --- | --- | --- |
| 0.91 (half eased) | +1.4% | +9.4% |
| 1 (removed) | +3% | +20.6% |

How far to ease it is tuned later. Rejected alternatives: a flat pp bonus ignores the map and leaves the star rating wrong, and a one-hand mod cannot express a score that is partly two-handed.

### Scores without a replay

Not every score has a replay. Those scores keep the default index of 1 and are rated as today, so nobody loses pp over a missing replay. Two alternatives were rejected:

- **Penalizing two-handed play:** a two-handed score without a replay would keep more pp than the same score with one. Assuming two hands without a replay instead would take pp from one-handed players who cannot prove otherwise.
- **Estimating from the player's other replays:** play styles change too much over time.

The remaining cost is relative: a one-handed score without a replay ranks below the same score with one, until the player sets it again.

Consumers that recalculate scores without rereading the replay should store the index per play. It belongs to one specific play, so it must be replaced, or reset to 1, whenever the stored play is.

## Data

- `packages/osu-droid-replay-analyzer/tests/files/two-hand/` holds replays, beatmaps and `manifest.json`. It ignores itself in git, because the repository is public and replays contain player names. `label` is `null` until someone reviews the replay.
- Unlabelled replays show how the measurements are distributed. They cannot prove accuracy.
- Labels come from paired one-finger and two-hand recordings of the same map if available, and from reviewing replays in the replay renderer.
- Before the one-hand difficulty ships, index changes must be checked on known one-finger recordings from the current client.
- Thresholds are tuned on some players and tested on others, so they do not just learn a player's style.

### First look at the data

> The flick measurements below are from when flicks were evidence for one finger on every jump, without a limit on the angle.

73 replays from 29 players on 50 maps, measured on jumps longer than three object radii with a throwaway script:

- **Dragging (19 replays):** one touch aims at least 90% of jumps. Clearly one aiming finger.
- **Tapping each object (38 replays):** a new touch aims at least 90% of jumps. In most of these, held overlaps are on fewer than 5% of jumps, so lifting between objects is normal and is not evidence of two hands.
- **Index changes:** 11 of the 38 change index on 63% to 82% of jumps. The next highest replay is at 37%, and 52 of all 73 are below 10%.
- **Shifted index:** changes where no aiming touch held the lower index are usually rare, but reach 23% of jumps in one replay, so the exception in the table is needed.
- **Side taps:** in the 19 dragging replays, a touch other than the aiming one triggers 96% to 100% of hits on jumps, and none of them has a single index change between aiming touches. No jump in any replay had two touches covering the object, so the picking order is a safeguard that this data does not exercise.
- **Mixed (12) and unclear (4, no aiming touch found on at least 20% of jumps):** the rest.

Flicks, measured over the last 40 ms before a touch lifts, on 74 replays including 5 known one-handed ones:

- **Direction:** when the index changes in the 11 replays above, the movement is unrelated to the direction of the next object (average cosine 0.01). In the 5 known one-handed replays it is 0.96, and in the other hopping replays 0.87.
- **Known one-handed replays:** at most 0.1% of jumps change index. 12% to 63% have a flick, against 6% to 21% in the 11 two-finger replays, so a low share proves nothing.
- **Index with a threshold of 35%:** 0.10 to 0.39 in the 5 known one-handed replays, 0 to 0.15 in the 19 dragging ones, and 0.93 to 1 in the 11 two-finger ones. The known one-handed replays are not at 0 because their unknown jumps count as two hands.
- **Hidden overlap:** treating every index change in the 11 replays as the same index still gives 0.93 to 1, so avoiding overlap gains nothing.
- **Limit of 100 ms:** below it, the known one-handed replays drag over 91% to 93% of close objects. From 100 to 125 ms they tap nearly all of them with one finger, and a limit of 125 ms raises one of these replays to 0.93. The limit rests mostly on these 5 replays.

Three cautions:

- The hidden overlap case is simulated. Real two-handed plays without overlap are still needed to confirm it.
- Index changes cannot tell two hands from two fingers of one hand. Both count, so this does not affect the index.
- All 11 replays are from April 2026 or later; the highest earlier one is at 37%. The game's touch timing code changed in 2025 and 2026, but Android assigns the index, so timing changes alone should not cause index changes. Known one-finger recordings should still confirm this.

## Testing

- Synthetic cursor data for each row of the likelihood table, plus HR, slider heads per replay version, side taps while the aim cursor is held on the object, a tap on top of the aim cursor, and a resting finger that shifts the aim cursor's index.
- Existing difficulty and performance values must not change when no two-hand index is given, or when it is 1.

## Measurements of 2026-12-29

On 239 replays, of which 165 were picked from the scores of the one-hand rework:

| Replays | Previous index | Jump index |
| --- | --- | --- |
| Known one-handed (5) | 0.24 | 0.09 |
| At least 80% of jumps dragged (48) | 0.01 | 0.01 |
| At least 25% of jumps with an index change, not used to choose the limits (25) | 0.86 | 0.98 |

The limit of 8 osu!pixels per ms lies between the fastest 10% of jumps in known one-handed replays (at most 5.1) and in replays with an index above 0.95 (at least 11.5). A limit of 10 gives nearly the same results, while 6 raises some players who aim with one finger.

Jumps faster than 5 osu!pixels per ms, between circles that are both jumps:

| Replays | Share with a flick |
| --- | --- |
| Known one-handed 24508187 | 77% |
| Known one-handed 24371266 | 88% |
| At least 25% of jumps with an index change | 3% |
| 24537985, which looks one-handed on slower jumps and two-handed on fast ones | 4% |

With the missing flick, the average index of the known one-handed replays goes from 0.09 to 0.12, and that of 24537985 from 0.20 to 0.58. Leaving out jumps after a burst gives 0.10 and 0.49, but misses most of a part of 24537985 that the maintainer confirmed as two-handed, where bursts and jumps alternate. With a limit of 4 instead of 5, also without jumps after a burst, the known one-handed replays rise to 0.17. Only two of them have enough fast jumps to measure, so the limit is provisional.

## Order of work

1. Expose the aim sections in the rebalance calculator, and the type in the live one.
2. Rewrite `TwoHandChecker` to return likelihoods and the index, with no pp effect.
3. Check known one-finger recordings, review and label replays, then tune the likelihood.
4. In a separate plan, add the one-hand difficulty and the blended star rating and pp to the rebalance calculator, once known one-finger replays reliably get a low index and known two-handed ones a high index.
