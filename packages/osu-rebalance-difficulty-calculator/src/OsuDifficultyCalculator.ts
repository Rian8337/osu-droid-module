import {
    Beatmap,
    MathUtils,
    Mod,
    ModAutopilot,
    ModBlinds,
    ModFlashlight,
    ModMap,
    ModRelax,
    ModTouchDevice,
    OsuPlayableBeatmap,
    PlaceableHitObject,
    PlayableBeatmap,
    Spinner,
} from "@rian8337/osu-base";
import { OsuPerformanceCalculator } from "./OsuPerformanceCalculator";
import { DifficultyCalculator } from "./base/DifficultyCalculator";
import { IHasPeakDifficulty } from "./base/IHasPeakDifficulty";
import { Skill } from "./base/Skill";
import { OsuDifficultyHitObject } from "./preprocessing/OsuDifficultyHitObject";
import { OsuAim } from "./skills/osu/OsuAim";
import { OsuFlashlight } from "./skills/osu/OsuFlashlight";
import { OsuReading } from "./skills/osu/OsuReading";
import { OsuSpeed } from "./skills/osu/OsuSpeed";
import { OsuDifficultyAttributes } from "./structures/OsuDifficultyAttributes";

/**
 * A difficulty calculator for osu!standard gamemode.
 */
export class OsuDifficultyCalculator extends DifficultyCalculator<
    OsuPlayableBeatmap,
    OsuDifficultyHitObject,
    OsuDifficultyAttributes
> {
    private readonly starRatingVisualAdjustmentMultiplier = 0.975;

    constructor() {
        super();

        this.difficultyAdjustmentMods.push(ModTouchDevice, ModBlinds);
    }

    override retainDifficultyAdjustmentMods(mods: Mod[]): Mod[] {
        return mods.filter(
            (mod) =>
                mod.isApplicableToOsu() &&
                mod.isOsuRelevant &&
                this.difficultyAdjustmentMods.some((m) => mod instanceof m),
        );
    }

    protected override createDifficultyAttributes(
        beatmap: Beatmap,
        playableBeatmap: PlayableBeatmap,
        skills: Skill[],
    ): OsuDifficultyAttributes {
        const attributes = new OsuDifficultyAttributes();
        const totalHits = playableBeatmap.hitObjects.objects.length;

        if (totalHits === 0) {
            return attributes;
        }

        attributes.mods = playableBeatmap.mods;
        attributes.maxCombo = playableBeatmap.maxCombo;
        attributes.clockRate = playableBeatmap.speedMultiplier;
        attributes.hitCircleCount = playableBeatmap.hitObjects.circles;
        attributes.sliderCount = playableBeatmap.hitObjects.sliders;
        attributes.spinnerCount = playableBeatmap.hitObjects.spinners;
        attributes.approachRate = playableBeatmap.difficulty.ar;
        attributes.overallDifficulty = playableBeatmap.difficulty.od;
        attributes.drainRate = playableBeatmap.difficulty.hp;

        const aim = skills.find((s) => s instanceof OsuAim && s.withSliders) as
            | OsuAim
            | undefined;

        const aimNoSlider = skills.find(
            (s) => s instanceof OsuAim && !s.withSliders,
        ) as OsuAim | undefined;

        const speed = skills.find((s) => s instanceof OsuSpeed);
        const flashlight = skills.find((s) => s instanceof OsuFlashlight);
        const reading = skills.find((s) => s instanceof OsuReading);

        // Aim attributes
        const aimDifficultyValue = aim?.difficultyValue() ?? 0;
        const aimNoSliderDifficultyValue = aimNoSlider?.difficultyValue() ?? 0;

        attributes.aimDifficultSliderCount = aim?.countDifficultSliders() ?? 0;
        attributes.aimDifficultStrainCount =
            aim?.countTopWeightedStrains(aimDifficultyValue) ?? 0;

        attributes.sliderFactor =
            aimDifficultyValue > 0
                ? this.calculateAimDifficultyRating(
                      aimNoSliderDifficultyValue,
                      totalHits,
                  ) /
                  this.calculateAimDifficultyRating(
                      aimDifficultyValue,
                      totalHits,
                  )
                : 1;

        const aimNoSliderTopWeightedSliderCount =
            aimNoSlider?.countTopWeightedSliders(aimNoSliderDifficultyValue) ??
            0;
        const aimNoSliderDifficultStrainCount =
            aimNoSlider?.countTopWeightedStrains(aimNoSliderDifficultyValue) ??
            0;

        attributes.aimTopWeightedSliderFactor =
            aimNoSliderTopWeightedSliderCount /
            Math.max(
                1,
                aimNoSliderDifficultStrainCount -
                    aimNoSliderTopWeightedSliderCount,
            );

        // Speed attributes
        const speedDifficultyValue = speed?.difficultyValue() ?? 0;

        attributes.speedNoteCount = speed?.relevantNoteCount() ?? 0;
        attributes.speedDifficultStrainCount =
            speed?.countTopWeightedObjectDifficulties(speedDifficultyValue) ??
            0;

        const speedTopWeightedSliderCount =
            speed?.countTopWeightedSliders(speedDifficultyValue) ?? 0;

        attributes.speedTopWeightedSliderFactor =
            speedTopWeightedSliderCount /
            Math.max(
                1,
                attributes.speedDifficultStrainCount -
                    speedTopWeightedSliderCount,
            );

        // Reading attributes
        const readingDifficultyValue = reading?.difficultyValue() ?? 0;

        attributes.readingDifficultNoteCount =
            reading?.countTopWeightedObjectDifficulties(
                readingDifficultyValue,
            ) ?? 0;

        // Final rating
        attributes.aimDifficulty = this.calculateAimDifficultyRating(
            aimDifficultyValue,
            totalHits,
        );

        attributes.speedDifficulty =
            this.calculateDifficultyRating(speedDifficultyValue);

        attributes.flashlightDifficulty = this.calculateDifficultyRating(
            flashlight?.difficultyValue() ?? 0,
        );

        attributes.readingDifficulty = this.calculateDifficultyRating(
            readingDifficultyValue,
        );

        const baseAimPerformance = OsuAim.difficultyToPerformance(
            attributes.aimDifficulty,
        );

        const baseSpeedPerformance =
            OsuPerformanceCalculator.difficultyToPerformance(
                attributes.speedDifficulty,
            );

        const baseFlashlightPerformance = OsuFlashlight.difficultyToPerformance(
            attributes.flashlightDifficulty,
        );

        const baseReadingPerformance =
            OsuPerformanceCalculator.difficultyToPerformance(
                attributes.readingDifficulty,
            );

        const baseCognitionPerformance =
            OsuDifficultyCalculator.sumCognitionDifficulty(
                baseReadingPerformance,
                baseFlashlightPerformance,
            );

        const basePerformance = MathUtils.norm(
            OsuPerformanceCalculator.normExponent,
            baseAimPerformance,
            baseSpeedPerformance,
            baseCognitionPerformance,
        );

        attributes.starRating = this.calculateStarRating(basePerformance);

        return attributes;
    }

    protected override createPlayableBeatmap(
        beatmap: Beatmap,
        mods?: ModMap,
    ): OsuPlayableBeatmap {
        return beatmap.createOsuPlayableBeatmap(mods);
    }

    protected override createDifficultyHitObjects(beatmap: OsuPlayableBeatmap) {
        const clockRate = beatmap.speedMultiplier;
        const difficultyObjects: OsuDifficultyHitObject[] = [];
        const { objects } = beatmap.hitObjects;

        let previous =
            objects.length > 0 && !this.isInstantSpinner(objects[0])
                ? objects[0]
                : null;

        for (let i = 1; i < objects.length; ++i) {
            const current = objects[i];

            // Skip instant spinners since they don't affect the difficulty in any way.
            if (this.isInstantSpinner(current)) {
                continue;
            }

            if (previous) {
                const difficultyObject = new OsuDifficultyHitObject(
                    current,
                    previous,
                    difficultyObjects,
                    clockRate,
                    difficultyObjects.length,
                );

                difficultyObject.computeProperties(clockRate);
                difficultyObjects.push(difficultyObject);
            }

            previous = current;
        }

        return difficultyObjects;
    }

    protected override createSkills(beatmap: OsuPlayableBeatmap): Skill[] {
        const { mods } = beatmap;
        const skills: Skill[] = [];

        if (!mods.has(ModAutopilot)) {
            skills.push(new OsuAim(mods, true));
            skills.push(new OsuAim(mods, false));
        }

        if (!mods.has(ModRelax)) {
            skills.push(new OsuSpeed(mods));
        }

        skills.push(new OsuReading(mods));

        if (mods.has(ModFlashlight)) {
            skills.push(
                new OsuFlashlight(mods, beatmap.hitObjects.objects.length),
            );
        }

        return skills;
    }

    protected override createStrainPeakSkills(
        beatmap: OsuPlayableBeatmap,
    ): (Skill & IHasPeakDifficulty)[] {
        const { mods } = beatmap;

        return [
            new OsuAim(mods, true),
            new OsuAim(mods, false),
            new OsuSpeed(mods),
            new OsuFlashlight(mods, beatmap.hitObjects.objects.length),
        ];
    }

    private calculateAimDifficultyRating(
        difficultyValue: number,
        totalHits: number,
    ): number {
        // Legacy length bonus. This should eventually be replaced by summation improvements.
        // It's intentionally put here instead of the Aim skill to make sure difficult strain
        // count (and miss penalty by extension) doesn't get affected by the length bonus.
        difficultyValue *=
            0.975 +
            0.18 * Math.min(1, totalHits / 2000) +
            (totalHits > 2000 ? Math.log10(totalHits / 2000) * 0.2 : 0);

        return Math.pow(difficultyValue, 0.64) * 0.02105;
    }

    private calculateDifficultyRating(difficultyValue: number): number {
        return Math.sqrt(difficultyValue) * 0.0675;
    }

    private calculateStarRating(basePerformance: number): number {
        // We scale down star rating slightly to better match what players expect.
        // This doesn't affect pp in any way and is purely visual.
        return (
            Math.cbrt(
                basePerformance * OsuPerformanceCalculator.finalMultiplier,
            ) * this.starRatingVisualAdjustmentMultiplier
        );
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
            OsuPerformanceCalculator.normExponent,
            reading,
            flashlight * MathUtils.clamp(flashlight / reading, 0.25, 1),
        );
    }
}
