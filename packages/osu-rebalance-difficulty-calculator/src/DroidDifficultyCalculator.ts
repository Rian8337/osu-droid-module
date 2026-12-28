import {
    Beatmap,
    DroidPlayableBeatmap,
    ErrorFunction,
    MathUtils,
    Mod,
    ModAutopilot,
    ModFlashlight,
    ModMap,
    ModPrecise,
    ModRelax,
    ModReplayV6,
    ModScoreV2,
    ModTraceable,
    PlaceableHitObject,
    PlayableBeatmap,
    Slider,
    Spinner,
} from "@rian8337/osu-base";
import { DroidPerformanceCalculator } from "./DroidPerformanceCalculator";
import { DifficultyCalculator } from "./base/DifficultyCalculator";
import { IHasPeakDifficulty } from "./base/IHasPeakDifficulty";
import { Skill } from "./base/Skill";
import { DroidDifficultyHitObject } from "./preprocessing/DroidDifficultyHitObject";
import { DroidAim } from "./skills/droid/DroidAim";
import { DroidFlashlight } from "./skills/droid/DroidFlashlight";
import { DroidReading } from "./skills/droid/DroidReading";
import { DroidRhythm } from "./skills/droid/DroidRhythm";
import { DroidTap } from "./skills/droid/DroidTap";
import { DroidOneHandDifficultyAttributes } from "./structures/DroidOneHandDifficultyAttributes";
import { ExtendedDroidDifficultyAttributes } from "./structures/ExtendedDroidDifficultyAttributes";
import { AimSectionBuilder } from "./utils/AimSectionBuilder";
import { DroidScoreUtils } from "./utils/DroidScoreUtils";

/**
 * A difficulty calculator for osu!droid gamemode.
 */
export class DroidDifficultyCalculator extends DifficultyCalculator<
    DroidPlayableBeatmap,
    DroidDifficultyHitObject,
    ExtendedDroidDifficultyAttributes
> {
    private static readonly starRatingVisualAdjustmentMultiplier = 0.975;

    constructor() {
        super();

        this.difficultyAdjustmentMods.push(
            ModPrecise,
            ModScoreV2,
            ModReplayV6,
            ModTraceable,
        );
    }

    override retainDifficultyAdjustmentMods(mods: Mod[]): Mod[] {
        return mods.filter(
            (mod) =>
                mod.isApplicableToDroid() &&
                mod.isDroidRelevant &&
                this.difficultyAdjustmentMods.some((m) => mod instanceof m),
        );
    }

    protected override createDifficultyAttributes(
        beatmap: Beatmap,
        playableBeatmap: PlayableBeatmap,
        skills: Skill[],
        objects: DroidDifficultyHitObject[],
    ): ExtendedDroidDifficultyAttributes {
        const attributes = new ExtendedDroidDifficultyAttributes();

        attributes.mods = playableBeatmap.mods;
        attributes.maxCombo = playableBeatmap.maxCombo;
        attributes.clockRate = playableBeatmap.speedMultiplier;
        attributes.hitCircleCount = playableBeatmap.hitObjects.circles;
        attributes.sliderCount = playableBeatmap.hitObjects.sliders;
        attributes.spinnerCount = playableBeatmap.hitObjects.spinners;
        attributes.overallDifficulty = playableBeatmap.difficulty.od;

        // Cap at 32-bit signed integer since that's the maximum score that can be submitted
        // to the game's leaderboards.
        attributes.maximumScore =
            beatmap.maxDroidScore(playableBeatmap.mods) +
            DroidScoreUtils.calculateMaximumSpinnerBonus(
                beatmap,
                playableBeatmap,
            );

        const totalHits = playableBeatmap.hitObjects.objects.length;

        this.populateTapAttributes(attributes, skills, objects);

        const { tapDifficulty } = attributes;

        Object.assign(
            attributes,
            this.calculateHandAttributes(
                skills,
                totalHits,
                tapDifficulty,
                true,
            ),
        );

        attributes.oneHand = this.calculateHandAttributes(
            skills,
            totalHits,
            tapDifficulty,
            false,
        );

        this.populateAimAnalysisAttributes(attributes, objects);
        this.populateRhythmAttributes(attributes, skills);

        return attributes;
    }

    protected override createPlayableBeatmap(
        beatmap: Beatmap,
        mods?: ModMap,
    ): DroidPlayableBeatmap {
        return beatmap.createDroidPlayableBeatmap(mods);
    }

    protected override createDifficultyHitObjects(
        beatmap: DroidPlayableBeatmap,
    ) {
        const clockRate = beatmap.speedMultiplier;
        const difficultyObjects: DroidDifficultyHitObject[] = [];
        const { objects } = beatmap.hitObjects;

        let previous =
            objects.length > 0 && !this.isInstantSpinner(objects[0])
                ? objects[0]
                : null;

        for (const current of objects) {
            // Skip instant spinners since they don't affect the difficulty in any way.
            if (this.isInstantSpinner(current)) {
                continue;
            }

            if (previous) {
                const difficultyObject = new DroidDifficultyHitObject(
                    current,
                    previous,
                    difficultyObjects,
                    clockRate,
                    difficultyObjects.length - 1,
                );

                difficultyObject.computeProperties(clockRate);
                difficultyObjects.push(difficultyObject);
            }

            previous = current;
        }

        return difficultyObjects;
    }

    protected override createSkills(beatmap: DroidPlayableBeatmap): Skill[] {
        const { mods } = beatmap;
        const skills: Skill[] = [];

        if (!mods.has(ModAutopilot)) {
            for (const twoHanded of [true, false]) {
                skills.push(new DroidAim(mods, true, twoHanded));
                skills.push(new DroidAim(mods, false, twoHanded));
            }
        }

        if (!mods.has(ModRelax)) {
            // Tap skills depend on rhythm skill, so we put it first
            skills.push(new DroidRhythm(mods));
            skills.push(new DroidTap(mods, true));
            skills.push(new DroidTap(mods, false));
        }

        skills.push(new DroidReading(mods, true));
        skills.push(new DroidReading(mods, false));

        if (mods.has(ModFlashlight)) {
            const objectCount = beatmap.hitObjects.objects.length;

            skills.push(new DroidFlashlight(mods, objectCount, true));
            skills.push(new DroidFlashlight(mods, objectCount, false));
        }

        return skills;
    }

    protected override createStrainPeakSkills(
        beatmap: DroidPlayableBeatmap,
    ): (Skill & IHasPeakDifficulty)[] {
        const { mods } = beatmap;

        return [
            new DroidAim(mods, true),
            new DroidAim(mods, false),
            new DroidTap(mods, true),
            new DroidFlashlight(mods, beatmap.hitObjects.objects.length),
        ];
    }

    private populateAimAnalysisAttributes(
        attributes: ExtendedDroidDifficultyAttributes,
        objects: DroidDifficultyHitObject[],
    ) {
        if (attributes.mods.has(ModAutopilot)) {
            return;
        }

        attributes.difficultAimSections = AimSectionBuilder.build(objects);

        const topDifficultSliders: { index: number; velocity: number }[] = [];

        for (let i = 0; i < objects.length; ++i) {
            const object = objects[i];
            // Only sliders have a travel velocity; other objects are excluded.
            const velocity =
                object.object instanceof Slider
                    ? (object.lazyTravelDistance *
                          Math.max(
                              1,
                              Math.pow(object.object.repeatCount, 0.3),
                          )) /
                      Math.max(
                          object.lazyTravelTime / object.clockRate,
                          DroidDifficultyHitObject.minDeltaTime,
                      )
                    : 0;

            if (velocity > 0) {
                topDifficultSliders.push({
                    index: i,
                    velocity: velocity,
                });
            }
        }

        const velocitySum = topDifficultSliders.reduce(
            (a, v) => a + v.velocity,
            0,
        );

        for (const slider of topDifficultSliders) {
            const difficultyRating = slider.velocity / velocitySum;

            // Only consider sliders that are fast enough.
            if (difficultyRating > 0.02) {
                attributes.difficultSliders.push({
                    index: slider.index,
                    difficultyRating: slider.velocity / velocitySum,
                });
            }
        }

        attributes.difficultSliders.sort(
            (a, b) => b.difficultyRating - a.difficultyRating,
        );

        // Take the top 15% most difficult sliders.
        while (
            attributes.difficultSliders.length >
            Math.ceil(0.15 * attributes.sliderCount)
        ) {
            attributes.difficultSliders.pop();
        }
    }

    private populateTapAttributes(
        attributes: ExtendedDroidDifficultyAttributes,
        skills: Skill[],
        objects: DroidDifficultyHitObject[],
    ) {
        const tap = skills.find(
            (s) => s instanceof DroidTap && s.considerCheesability,
        ) as DroidTap | undefined;

        if (!tap || attributes.mods.has(ModRelax)) {
            attributes.tapDifficulty = 0;
            attributes.tapDifficultStrainCount = 0;
            attributes.speedNoteCount = 0;

            return;
        }

        const tapDifficultyValue = tap.difficultyValue();

        attributes.tapDifficulty =
            this.calculateDifficultyRating(tapDifficultyValue);
        attributes.tapDifficultStrainCount =
            tap.countTopWeightedObjectDifficulties(tapDifficultyValue);

        attributes.speedNoteCount = tap.relevantNoteCount();

        const tapTopWeightedSliderCount =
            tap.countTopWeightedSliders(tapDifficultyValue);

        attributes.tapTopWeightedSliderFactor =
            tapTopWeightedSliderCount /
            Math.max(
                1,
                attributes.tapDifficultStrainCount - tapTopWeightedSliderCount,
            );

        const threeFingerStrainThreshold = 175;
        const minSectionObjectCount = 5;

        let inSpeedSection = false;
        let firstSpeedObjectIndex = 0;

        for (let i = 2; i < objects.length; ++i) {
            const current = objects[i];
            const prev = objects[i - 1];

            if (
                !inSpeedSection &&
                current.originalTapDifficulty >= threeFingerStrainThreshold
            ) {
                inSpeedSection = true;
                firstSpeedObjectIndex = i;
                continue;
            }

            const currentDelta = current.deltaTime;
            const prevDelta = prev.deltaTime;

            const deltaRatio =
                Math.min(prevDelta, currentDelta) /
                Math.max(prevDelta, currentDelta);

            if (
                inSpeedSection &&
                (current.originalTapDifficulty < threeFingerStrainThreshold ||
                    // Stop speed section on slowing down 1/2 rhythm change or anything slower.
                    (prevDelta < currentDelta && deltaRatio <= 0.5) ||
                    // Don't forget to manually add the last section, which would otherwise be ignored.
                    i === objects.length - 1)
            ) {
                const lastSpeedObjectIndex =
                    i - (i === objects.length - 1 ? 0 : 1);
                inSpeedSection = false;

                // Ignore sections that don't meet object count requirement.
                if (i - firstSpeedObjectIndex < minSectionObjectCount) {
                    continue;
                }

                attributes.possibleThreeFingeredSections.push({
                    firstObjectIndex: firstSpeedObjectIndex,
                    lastObjectIndex: lastSpeedObjectIndex,
                    sumStrain: Math.pow(
                        objects
                            .slice(
                                firstSpeedObjectIndex,
                                lastSpeedObjectIndex + 1,
                            )
                            .reduce(
                                (a, v) =>
                                    a +
                                    v.originalTapDifficulty /
                                        threeFingerStrainThreshold,
                                0,
                            ),
                        0.75,
                    ),
                });
            }
        }
    }

    private populateRhythmAttributes(
        attributes: ExtendedDroidDifficultyAttributes,
        skills: Skill[],
    ) {
        const rhythm = skills.find((s) => s instanceof DroidRhythm);

        attributes.rhythmDifficulty = this.calculateDifficultyRating(
            rhythm?.difficultyValue() ?? 0,
        );
    }

    /**
     * Calculates the attributes that depend on the number of hands that are used.
     */
    private calculateHandAttributes(
        skills: Skill[],
        totalHits: number,
        tapDifficulty: number,
        twoHanded: boolean,
    ): DroidOneHandDifficultyAttributes {
        const aim = skills.find(
            (s): s is DroidAim =>
                s instanceof DroidAim &&
                s.withSliders &&
                s.twoHanded === twoHanded,
        );

        const aimNoSlider = skills.find(
            (s): s is DroidAim =>
                s instanceof DroidAim &&
                !s.withSliders &&
                s.twoHanded === twoHanded,
        );

        const flashlight = skills.find(
            (s): s is DroidFlashlight =>
                s instanceof DroidFlashlight && s.twoHanded === twoHanded,
        );

        const reading = skills.find(
            (s): s is DroidReading =>
                s instanceof DroidReading && s.twoHanded === twoHanded,
        );

        const attributes: DroidOneHandDifficultyAttributes = {
            aimDifficulty: 0,
            aimDifficultSliderCount: 0,
            aimDifficultStrainCount: 0,
            aimTopWeightedSliderFactor: 0,
            sliderFactor: 1,
            flashlightDifficulty: this.calculateDifficultyRating(
                flashlight?.difficultyValue() ?? 0,
            ),
            readingDifficulty: 0,
            readingDifficultNoteCount: 0,
            starRating: 0,
        };

        if (aim && aimNoSlider) {
            const aimDifficultyValue = aim.difficultyValue();

            attributes.aimDifficulty = this.calculateAimDifficultyRating(
                aimDifficultyValue,
                totalHits,
            );

            attributes.aimDifficultSliderCount = aim.countDifficultSliders();
            attributes.aimDifficultStrainCount =
                aim.countTopWeightedStrains(aimDifficultyValue);

            const aimNoSliderDifficultyValue = aimNoSlider.difficultyValue();

            const aimNoSliderTopWeightedSliderCount =
                aimNoSlider.countTopWeightedSliders(aimNoSliderDifficultyValue);
            const aimNoSliderDifficultStrainCount =
                aimNoSlider.countTopWeightedStrains(aimNoSliderDifficultyValue);

            attributes.aimTopWeightedSliderFactor =
                aimNoSliderTopWeightedSliderCount /
                Math.max(
                    1,
                    aimNoSliderDifficultStrainCount -
                        aimNoSliderTopWeightedSliderCount,
                );

            if (attributes.aimDifficulty > 0) {
                attributes.sliderFactor =
                    this.calculateAimDifficultyRating(
                        aimNoSliderDifficultyValue,
                        totalHits,
                    ) / attributes.aimDifficulty;
            }
        }

        if (reading) {
            const readingDifficultyValue = reading.difficultyValue();

            attributes.readingDifficulty =
                this.calculateReadingDifficultyRating(
                    readingDifficultyValue,
                    totalHits,
                );

            attributes.readingDifficultNoteCount =
                reading.countTopWeightedObjectDifficulties(
                    readingDifficultyValue,
                );
        }

        attributes.starRating = DroidDifficultyCalculator.calculateStarRating(
            attributes.aimDifficulty,
            tapDifficulty,
            attributes.flashlightDifficulty,
            attributes.readingDifficulty,
        );

        return attributes;
    }

    private calculateAimDifficultyRating(
        difficultyValue: number,
        totalHits: number,
    ): number {
        // "Legacy" length scaling, which was meant for performance points, so we scale it with cube root.
        const lengthScaling = Math.cbrt(
            this.calculateDeviationBasedLengthScaling(totalHits),
        );

        return Math.pow(difficultyValue, 0.64) * 0.02105 * lengthScaling;
    }

    private calculateReadingDifficultyRating(
        difficultyValue: number,
        totalHits: number,
    ): number {
        // As reading is easily "bypassable" with memorization, punish for memorization.
        // "Legacy" length scaling, which was meant for performance points, so we scale it with cube root.
        const lengthScaling = Math.cbrt(
            Math.min(
                1,
                this.calculateDeviationBasedLengthScaling(totalHits, true),
            ),
        );

        return this.calculateDifficultyRating(difficultyValue) * lengthScaling;
    }

    private calculateDifficultyRating(difficultyValue: number): number {
        return Math.sqrt(difficultyValue) * 0.0675;
    }

    /**
     * Calculates the object-based length scaling based on the deviation of a player for a full
     * combo in this beatmap, taking retries into account.
     *
     * @param objectCount The amount of objects to be considered. Defaults to the amount of
     * objects in this beatmap.
     * @param punishForMemorization Whether to punish the deviation for memorization. Defaults to `false`.
     */
    private calculateDeviationBasedLengthScaling(
        objectCount: number,
        punishForMemorization = false,
    ): number {
        // Assume a sample proportion of hits for a full combo to be `(n - 0.5) / n` due to
        // continuity correction, where `n` is the object count.
        const calculateProportion = (notes: number): number =>
            (notes - 0.5) / notes;

        // Keeping `x` notes as the benchmark, assume that a player will retry a beatmap
        // `max(1, x/n)` times relative to an `x`-note beatmap.
        const benchmarkNotes = 700;

        // Calculate the proportion equivalent to the bottom half of retry count percentile of
        // scores and take it as the player's "real" proportion.
        const retryProportion = (
            proportion: number,
            notes: number,
            tries: number,
        ) =>
            proportion +
            Math.sqrt((2 * proportion * (1 - proportion)) / notes) *
                ErrorFunction.erfInv(1 / tries - 1);

        // Using the proportion, we calculate the deviation based off that proportion and again
        // compared to the hit deviation for proportion `(n - 0.5) / n`.
        let multiplier = Math.max(
            0,
            ErrorFunction.erfInv(
                retryProportion(
                    calculateProportion(objectCount),
                    objectCount,
                    Math.max(1, benchmarkNotes / objectCount),
                ),
            ) / ErrorFunction.erfInv(calculateProportion(benchmarkNotes)) || 0,
        );

        // Punish for memorization if needed.
        if (punishForMemorization) {
            multiplier *= Math.min(1, Math.sqrt(objectCount / benchmarkNotes));
        }

        return multiplier;
    }

    private isInstantSpinner(object: PlaceableHitObject): boolean {
        return object instanceof Spinner && object.spinsRequired <= 0;
    }

    /**
     * Calculates the star rating of a beatmap from the difficulties of its skills.
     *
     * @param aimDifficulty The aim difficulty.
     * @param tapDifficulty The tap difficulty.
     * @param flashlightDifficulty The flashlight difficulty.
     * @param readingDifficulty The reading difficulty.
     * @returns The star rating.
     */
    static calculateStarRating(
        aimDifficulty: number,
        tapDifficulty: number,
        flashlightDifficulty: number,
        readingDifficulty: number,
    ): number {
        const baseAimPerformance =
            DroidAim.difficultyToPerformance(aimDifficulty);

        const baseTapPerformance =
            DroidPerformanceCalculator.difficultyToPerformance(tapDifficulty);

        const baseFlashlightPerformance =
            DroidFlashlight.difficultyToPerformance(flashlightDifficulty);

        const baseReadingPerformance =
            DroidPerformanceCalculator.difficultyToPerformance(
                readingDifficulty,
            );

        const baseCognitionPerformance =
            DroidDifficultyCalculator.sumCognitionDifficulty(
                baseReadingPerformance,
                baseFlashlightPerformance,
            );

        const basePerformance = MathUtils.norm(
            DroidPerformanceCalculator.normExponent,
            baseAimPerformance,
            baseTapPerformance,
            baseCognitionPerformance,
        );

        // We scale down star rating slightly to better match what players expect.
        // This doesn't affect pp in any way and is purely visual.
        return (
            Math.cbrt(
                basePerformance * DroidPerformanceCalculator.finalMultiplier,
            ) * this.starRatingVisualAdjustmentMultiplier
        );
    }

    static sumCognitionDifficulty(reading: number, flashlight: number): number {
        if (reading <= 0) {
            return flashlight;
        }

        if (flashlight <= 0) {
            return reading;
        }

        return MathUtils.norm(
            DroidPerformanceCalculator.normExponent,
            reading,
            flashlight * MathUtils.clamp(flashlight / reading, 0.25, 1),
        );
    }
}
