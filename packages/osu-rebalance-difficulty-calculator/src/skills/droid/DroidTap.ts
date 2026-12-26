import { MathUtils, ModMap, ModRelax, Slider } from "@rian8337/osu-base";
import { Skill } from "../../base/Skill";
import { DifficultyHitObject } from "../../preprocessing/DifficultyHitObject";
import { HarmonicSeries } from "../../utils/HarmonicSeries";
import { IHasPeakDifficulty } from "../../base/IHasPeakDifficulty";
import { TimedStrainPeak } from "../../structures/TimedStrainPeak";
import { DroidTapEvaluator } from "../../evaluators/droid/DroidTapEvaluator";
import { DroidDifficultyHitObject } from "../../preprocessing/DroidDifficultyHitObject";
import { DroidStaminaEvaluator } from "../../evaluators/droid/DroidStaminaEvaluator";

/**
 * Represents the skill required to press keys or tap with regards to keeping up with the speed at which objects need to be hit.
 */
export class DroidTap extends Skill implements IHasPeakDifficulty {
    private noteWeightSum = 0;
    private readonly objectTimes: number[] = [];

    private readonly burstMultiplier = 0.985;
    private readonly staminaMultiplier = 0.043;
    private readonly totalMultiplier = 1;

    private currentBurstDifficulty = 0;
    private currentStaminaDifficulty = 0;
    private currentRhythmMultiplier = 0;

    private readonly sliderDifficulties: number[] = [];

    private maxDifficulty = 0;

    readonly considerCheesability: boolean;

    constructor(mods: ModMap, considerCheesability: boolean) {
        super(mods);

        this.considerCheesability = considerCheesability;
    }

    /**
     * The amount of notes that are relevant to the difficulty.
     */
    relevantNoteCount(): number {
        if (this.objectDifficulties.length === 0 || this.maxDifficulty === 0) {
            return 0;
        }

        return this.objectDifficulties.reduce(
            (total, next) =>
                total +
                1 / (1 + Math.exp(-((next / this.maxDifficulty) * 12 - 6))),
            0,
        );
    }

    /**
     * Obtains the amount of sliders that are considered difficult in terms of relative difficulty, weighted by consistency.
     *
     * @param difficultyValue The final difficulty value.
     */
    countTopWeightedSliders(difficultyValue: number): number {
        if (this.sliderDifficulties.length === 0) {
            return 0;
        }

        if (this.noteWeightSum === 0) {
            return 0;
        }

        // What would the top note be if all note values were identical
        const consistentTopNote = difficultyValue / this.noteWeightSum;

        if (consistentTopNote === 0) {
            return 0;
        }

        // Use a weighted sum of all notes. Constants are arbitrary and give nice values
        return this.sliderDifficulties.reduce(
            (total, next) =>
                total +
                MathUtils.offsetLogistic(
                    next / consistentTopNote,
                    0.88,
                    10,
                    1.1,
                ),
            0,
        );
    }

    get peaks(): readonly TimedStrainPeak[] {
        return this.objectDifficulties.map((value, i) => ({
            time: this.objectTimes[i],
            value,
        }));
    }

    override process(current: DifficultyHitObject): void {
        const previousLength = this.objectDifficulties.length;

        super.process(current);

        if (this.objectDifficulties.length > previousLength) {
            this.objectTimes.push(current.startTime);
        }
    }

    override difficultyValue(): number {
        const { difficulty, weightSum } = HarmonicSeries.aggregate(
            this.objectDifficulties,
            20,
        );

        this.noteWeightSum = weightSum;

        return difficulty;
    }

    /**
     * Calculates the amount of object difficulties weighed against the top object difficulty.
     *
     * @param difficultyValue The final difficulty value.
     */
    countTopWeightedObjectDifficulties(difficultyValue: number): number {
        if (difficultyValue === 0 || this.noteWeightSum === 0) {
            return 0;
        }

        // This is what the top object difficulty is if all object difficulties were identical.
        const consistentTopNote = difficultyValue / this.noteWeightSum;

        return this.objectDifficulties.reduce(
            (total, next) =>
                total +
                MathUtils.offsetLogistic(
                    next / consistentTopNote,
                    0.88,
                    10,
                    1.1,
                ),
            0,
        );
    }

    protected override processInternal(
        current: DroidDifficultyHitObject,
    ): number {
        if (this.mods.has(ModRelax)) {
            return 0;
        }

        const burstDifficulty = DroidTapEvaluator.evaluateDifficultyOf(
            current,
            this.considerCheesability,
        );

        const staminaDifficulty = DroidStaminaEvaluator.evaluateDifficultyOf(
            current,
            this.considerCheesability,
        );

        this.currentBurstDifficulty *= this.strainDecayBurst(
            current.strainTime,
        );

        this.currentBurstDifficulty += burstDifficulty * this.burstMultiplier;

        this.currentStaminaDifficulty *= this.strainDecayStamina(
            current.strainTime,
        );

        this.currentStaminaDifficulty +=
            staminaDifficulty * this.staminaMultiplier;

        this.currentRhythmMultiplier = current.rhythmMultiplier;

        const difficulty = this.currentTapDifficulty;

        this.maxDifficulty = Math.max(this.maxDifficulty, difficulty);

        if (current.object instanceof Slider) {
            this.sliderDifficulties.push(difficulty);
        }

        return difficulty;
    }

    protected override saveToHitObject(current: DroidDifficultyHitObject) {
        const difficulty = this.currentTapDifficulty;

        if (this.considerCheesability) {
            current.tapDifficulty = difficulty;
        } else {
            current.originalTapDifficulty = difficulty;
        }
    }

    private get currentTapDifficulty(): number {
        return (
            (this.currentBurstDifficulty * this.currentRhythmMultiplier +
                this.currentStaminaDifficulty) *
            this.totalMultiplier
        );
    }

    private strainDecayBurst(ms: number): number {
        return Math.pow(0.3, ms / 1000);
    }

    private strainDecayStamina(ms: number): number {
        return Math.pow(0.1, Math.pow(ms / 1000, 2.5) * 2.75);
    }
}
