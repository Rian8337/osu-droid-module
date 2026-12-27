import {
    Beatmap,
    DroidPlayableBeatmap,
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

        this.populateAimAttributes(attributes, skills, objects);
        this.populateTapAttributes(attributes, skills, objects);
        this.populateRhythmAttributes(attributes, skills);
        this.populateFlashlightAttributes(attributes, skills);
        this.populateReadingAttributes(attributes, skills);

        const baseAimPerformance = DroidAim.difficultyToPerformance(
            attributes.aimDifficulty,
        );

        const baseTapPerformance =
            DroidPerformanceCalculator.difficultyToPerformance(
                attributes.tapDifficulty,
            );

        const baseFlashlightPerformance =
            DroidFlashlight.difficultyToPerformance(
                attributes.flashlightDifficulty,
            );

        const baseReadingPerformance =
            DroidPerformanceCalculator.difficultyToPerformance(
                attributes.readingDifficulty,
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

        attributes.starRating = Math.cbrt(
            basePerformance * DroidPerformanceCalculator.finalMultiplier,
        );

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
            skills.push(new DroidAim(mods, true));
            skills.push(new DroidAim(mods, false));
        }

        if (!mods.has(ModRelax)) {
            // Tap skills depend on rhythm skill, so we put it first
            skills.push(new DroidRhythm(mods));
            skills.push(new DroidTap(mods, true));
            skills.push(new DroidTap(mods, false));
        }

        skills.push(new DroidReading(mods));

        if (mods.has(ModFlashlight)) {
            skills.push(
                new DroidFlashlight(mods, beatmap.hitObjects.objects.length),
            );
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

    private populateAimAttributes(
        attributes: ExtendedDroidDifficultyAttributes,
        skills: Skill[],
        objects: DroidDifficultyHitObject[],
    ) {
        const aim = skills.find(
            (s) => s instanceof DroidAim && s.withSliders,
        ) as DroidAim | undefined;

        const aimNoSlider = skills.find(
            (s) => s instanceof DroidAim && !s.withSliders,
        ) as DroidAim | undefined;

        if (!aim || !aimNoSlider || attributes.mods.has(ModAutopilot)) {
            attributes.aimDifficulty = 0;
            attributes.aimDifficultSliderCount = 0;
            attributes.aimDifficultStrainCount = 0;
            return;
        }

        const aimDifficultyValue = aim.difficultyValue();

        attributes.aimDifficulty =
            this.calculateAimDifficultyRating(aimDifficultyValue);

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

        if (attributes.aimDifficulty > 0) {
            attributes.sliderFactor =
                this.calculateAimDifficultyRating(aimNoSliderDifficultyValue) /
                this.calculateAimDifficultyRating(aimDifficultyValue);
        } else {
            attributes.sliderFactor = 1;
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

    private populateFlashlightAttributes(
        attributes: ExtendedDroidDifficultyAttributes,
        skills: Skill[],
    ) {
        const flashlight = skills.find((s) => s instanceof DroidFlashlight);

        attributes.flashlightDifficulty = this.calculateDifficultyRating(
            flashlight?.difficultyValue() ?? 0,
        );
    }

    private populateReadingAttributes(
        attributes: ExtendedDroidDifficultyAttributes,
        skills: Skill[],
    ) {
        const reading = skills.find((s) => s instanceof DroidReading);

        if (!reading) {
            attributes.readingDifficulty = 0;
            attributes.readingDifficultNoteCount = 0;
            return;
        }

        const readingDifficultyValue = reading.difficultyValue();

        attributes.readingDifficulty = this.calculateDifficultyRating(
            readingDifficultyValue,
        );

        attributes.readingDifficultNoteCount =
            reading.countTopWeightedObjectDifficulties(readingDifficultyValue);
    }

    private calculateAimDifficultyRating(difficultyValue: number): number {
        return Math.pow(difficultyValue, 0.64) * 0.02105;
    }

    private calculateDifficultyRating(difficultyValue: number): number {
        return Math.sqrt(difficultyValue) * 0.0675;
    }

    private isInstantSpinner(object: PlaceableHitObject): boolean {
        return object instanceof Spinner && object.spinsRequired <= 0;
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
