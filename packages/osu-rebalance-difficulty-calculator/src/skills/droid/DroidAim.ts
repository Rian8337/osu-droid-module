import {
    Interpolation,
    MathUtils,
    ModAutopilot,
    ModMap,
    ModRelax,
    Slider,
    Spinner,
} from "@rian8337/osu-base";
import { VariableLengthStrainSkill } from "../../base/VariableLengthStrainSkill";
import { DroidAgilityEvaluator } from "../../evaluators/droid/DroidAgilityEvaluator";
import { DroidFlowAimEvaluator } from "../../evaluators/droid/DroidFlowAimEvaluator";
import { DroidSnapAimEvaluator } from "../../evaluators/droid/DroidSnapAimEvaluator";
import { DroidDifficultyHitObject } from "../../preprocessing/DroidDifficultyHitObject";
import { StrainPeak } from "../../structures/StrainPeak";
import { DroidSpinnerEvaluator } from "../../evaluators/droid/DroidSpinnerEvaluator";

/**
 * Represents the skill required to correctly aim at every object in the map with a uniform CircleSize and normalized distances.
 */
export class DroidAim extends VariableLengthStrainSkill {
    private currentStrain = 0;

    private readonly skillMultiplierSnap = 83.5;
    private readonly skillMultiplierAgility = 39.9;
    private readonly skillMultiplierFlow = 277;
    private readonly skillMultiplierSpinner = 1.8;
    private readonly skillMultiplierTotal = 1.18;
    private readonly combinedSnapNormExponent = 1.5;

    private readonly twoHandExponent = 0.82;
    private readonly oneHandExponent = 1;

    /**
     * The number of sections with the highest strains, which the peak strain reductions will apply to.
     * This is done in order to decrease their impact on the overall difficulty of the beatmap.
     */
    private readonly reducedSectionTime = 4000;

    /**
     * The baseline multiplier applied to the section with the biggest strain.
     */
    private readonly reducedStrainBaseline = 0.727;

    private readonly sliderStrains: number[] = [];
    private maxSliderStrain = 0;

    constructor(
        mods: ModMap,
        readonly withSliders: boolean,
        readonly twoHanded = true,
    ) {
        super(mods);
    }

    /**
     * Obtains the amount of sliders that are considered difficult in terms of relative strain.
     */
    countDifficultSliders(): number {
        if (this.sliderStrains.length === 0 || this.maxSliderStrain === 0) {
            return 0;
        }

        return this.sliderStrains.reduce(
            (total, strain) =>
                total +
                1 / (1 + Math.exp(-((strain / this.maxSliderStrain) * 12 - 6))),
            0,
        );
    }

    /**
     * Obtains the amount of sliders that are considered difficult in terms of relative strain, weighted by consistency.
     *
     * @param difficultyValue The final difficulty value.
     */
    countTopWeightedSliders(difficultyValue: number): number {
        if (this.sliderStrains.length === 0) {
            return 0;
        }

        const consistentTopStrain = difficultyValue / 10;

        if (consistentTopStrain === 0) {
            return 0;
        }

        // Use a weighted sum of all strains. Constants are arbitrary and give nice values
        return this.sliderStrains.reduce(
            (total, next) =>
                total +
                MathUtils.offsetLogistic(
                    next / consistentTopStrain,
                    0.88,
                    10,
                    1.1,
                ),
            0,
        );
    }

    protected override strainValueAt(
        current: DroidDifficultyHitObject,
    ): number {
        if (this.mods.has(ModAutopilot)) {
            return 0;
        }

        const decay = this.strainDecay(current.strainTime);

        this.currentStrain *= decay;
        this.currentStrain +=
            this.calculateAdjustedDifficulty(current) * (1 - decay);

        if (current.object instanceof Slider) {
            this.sliderStrains.push(this.currentStrain);

            this.maxSliderStrain = Math.max(
                this.maxSliderStrain,
                this.currentStrain,
            );
        }

        return this.currentStrain;
    }

    protected override calculateInitialStrain(
        time: number,
        current: DroidDifficultyHitObject,
    ): number {
        return (
            this.currentStrain *
            this.strainDecay(time - (current.previous(0)?.startTime ?? 0))
        );
    }

    protected override saveToHitObject(
        current: DroidDifficultyHitObject,
        difficulty: number,
    ) {
        // The aim sections are built from the saved values, and the two-hand index is measured with those sections, so
        // one-hand values must not replace them.
        if (!this.twoHanded) {
            return;
        }

        if (this.withSliders) {
            current.aimStrainWithSliders = difficulty;
        } else {
            current.aimStrainWithoutSliders = difficulty;
        }
    }

    private calculateAdjustedDifficulty(
        current: DroidDifficultyHitObject,
    ): number {
        if (current.object instanceof Spinner) {
            return (
                DroidSpinnerEvaluator.evaluateDifficultyOf(current) *
                this.skillMultiplierSpinner
            );
        }

        const twoHandSnapDifficulty = this.calculateSnapDifficulty(
            current,
            true,
        );

        const twoHandAgilityDifficulty = this.calculateAgilityDifficulty(
            current,
            true,
        );

        const flowDifficulty =
            DroidFlowAimEvaluator.evaluateDifficultyOf(
                current,
                this.withSliders,
            ) * this.skillMultiplierFlow;

        // Any number of hands uses the same probability. With its own difficulty, one hand would flow more often, which
        // can make an object easier than with two hands.
        const pSnap = this.calculateSnapProbability(
            twoHandSnapDifficulty,
            twoHandAgilityDifficulty,
            flowDifficulty,
        );

        return this.calculateTotalValue(
            this.twoHanded
                ? twoHandSnapDifficulty
                : this.calculateSnapDifficulty(current, false),
            this.twoHanded
                ? twoHandAgilityDifficulty
                : this.calculateAgilityDifficulty(current, false),
            flowDifficulty,
            pSnap,
        );
    }

    private calculateSnapDifficulty(
        current: DroidDifficultyHitObject,
        twoHanded: boolean,
    ): number {
        return (
            DroidSnapAimEvaluator.evaluateDifficultyOf(
                current,
                this.withSliders,
                twoHanded,
            ) * this.skillMultiplierSnap
        );
    }

    private calculateAgilityDifficulty(
        current: DroidDifficultyHitObject,
        twoHanded: boolean,
    ): number {
        return (
            DroidAgilityEvaluator.evaluateDifficultyOf(current, twoHanded) *
            this.skillMultiplierAgility
        );
    }

    private calculateSnapProbability(
        snapDifficulty: number,
        agilityDifficulty: number,
        flowDifficulty: number,
    ): number {
        // We compare flow to combined snap and agility because snap by itself does not have enough difficulty
        // to be above flow on streams. Agility, on the other hand, is supposed to measure the rate of cursor
        // velocity changes while snapping. This means snapping every circle on a stream requires an enormous
        // amount of agility at which point it is easier to flow.

        const combinedSnapDifficulty = MathUtils.norm(
            this.combinedSnapNormExponent,
            snapDifficulty,
            agilityDifficulty,
        );

        return this.calculateSnapFlowProbability(
            flowDifficulty / combinedSnapDifficulty,
        );
    }

    private calculateTotalValue(
        snapDifficulty: number,
        agilityDifficulty: number,
        flowDifficulty: number,
        pSnap: number,
    ): number {
        const pFlow = 1 - pSnap;

        snapDifficulty = this.adjustForHands(snapDifficulty);
        agilityDifficulty = this.adjustForHands(agilityDifficulty);

        let combinedSnapDifficulty = MathUtils.norm(
            this.combinedSnapNormExponent,
            snapDifficulty,
            agilityDifficulty,
        );

        if (this.mods.has(ModRelax)) {
            combinedSnapDifficulty *= 0.75;
            flowDifficulty *= 0.6;
        }

        const totalDifficulty =
            combinedSnapDifficulty * pSnap + flowDifficulty * pFlow;

        return totalDifficulty * this.skillMultiplierTotal;
    }

    /**
     * Converts the ratio of snap to flow into the probability of snapping or flowing.
     *
     * Constraints:
     * - `P(snap) + P(flow) = 1` (the object is always either snapped or flowed)
     * - `P(snap) = f(snap / flow)` and `P(flow) = f(flow/snap)` (i.e., snap and flow are symmetric and
     * reversible). This means `f(x) + f(1/x) = 1`
     * - `0 <= f(x) <= 1` (cannot have negative or greater than 100% probability of snapping or flowing)
     *
     * This logistic function is a solution, which fits nicely with the general idea of interpolation and
     * provides a tuneable constant.
     *
     * @param ratio The ratio.
     * @returns The probability.
     */
    private calculateSnapFlowProbability(ratio: number): number {
        if (ratio === 0) {
            return 0;
        }

        if (Number.isNaN(ratio)) {
            return 1;
        }

        return MathUtils.logistic(-7.27 * Math.log(ratio));
    }

    override difficultyValue(): number {
        let time = 0;
        let difficulty = 0;

        for (const strain of this.getReducedStrainPeaks()) {
            /* Weighting function can be thought of as:
                    b
                    ∫ decayWeight^x dx
                    a
                where a = startTime and b = endTime
            */
            const startTime = time;
            const endTime = time + strain.sectionLength / this.maxSectionLength;

            const weight =
                Math.pow(this.decayWeight, startTime) -
                Math.pow(this.decayWeight, endTime);

            difficulty += strain.value * weight;
            time = endTime;
        }

        return difficulty / Math.log(1 / this.decayWeight);
    }

    private getReducedStrainPeaks(): StrainPeak[] {
        // Sections with 0 strain are excluded to avoid worst-case time complexity of the following sort (e.g. /b/2351871).
        // These sections will not contribute to the difficulty.
        const strains = this.currentStrainPeaks
            .filter((s) => s.value > 0)
            .sort((a, b) => b.value - a.value);

        let time = 0;
        // All strains are removed at the end for optimization.
        let strainsToRemove = 0;

        // We are reducing the highest strains first to account for extreme difficulty spikes.
        // Strains are split into 20ms chunks to try to mitigate inconsistencies caused by reducing strains.
        const chunkSize = 20;

        while (
            strains.length > strainsToRemove &&
            time < this.reducedSectionTime
        ) {
            const strain = strains[strainsToRemove];

            for (
                let addedTime = 0;
                addedTime < strain.sectionLength;
                addedTime += chunkSize
            ) {
                const scale = Math.log10(
                    Interpolation.lerp(
                        1,
                        10,
                        MathUtils.clamp(
                            (time + addedTime) / this.reducedSectionTime,
                            0,
                            1,
                        ),
                    ),
                );

                strains.push(
                    new StrainPeak(
                        strain.value *
                            Interpolation.lerp(
                                this.reducedStrainBaseline,
                                1,
                                scale,
                            ),
                        Math.min(chunkSize, strain.sectionLength - addedTime),
                    ),
                );
            }

            time += strain.sectionLength;
            ++strainsToRemove;
        }

        strains.splice(0, strainsToRemove);

        return strains.sort((a, b) => b.value - a.value);
    }

    /**
     * Adjusts a difficulty for the number of hands that are used.
     */
    private adjustForHands(difficulty: number): number {
        // Invert rating summation to obtain a more accurate TD adjustment.
        const twoHandDifficulty = this.invertRatingSummation(
            difficulty,
            this.twoHandExponent,
        );

        if (this.twoHanded) {
            return twoHandDifficulty;
        }

        // The two-hand adjustment raises low difficulties, but one hand is never easier than two.
        return Math.max(
            twoHandDifficulty,
            this.invertRatingSummation(difficulty, this.oneHandExponent),
        );
    }

    private invertRatingSummation(rating: number, exponent: number): number {
        return (
            Math.pow(0.02105 * Math.pow(10, 0.64), (exponent - 1) / 0.64) *
            Math.pow(rating, exponent)
        );
    }

    private strainDecay(ms: number): number {
        return Math.pow(0.2, ms / 1000);
    }
}
