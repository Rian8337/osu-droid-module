import {
    BeatmapDifficulty,
    HitObject,
    Interpolation,
    MathUtils,
    ModHidden,
    ModMap,
    ModTraceable,
    Slider,
    Spinner,
} from "@rian8337/osu-base";
import { DroidDifficultyHitObject } from "../../preprocessing/DroidDifficultyHitObject";

/**
 * Evaluator for reading difficulty in osu!droid.
 */
export abstract class DroidReadingEvaluator {
    private static readonly readingWindowSize = 3000; // 3 seconds
    private static readonly hiddenMultiplier = 0.25;
    private static readonly traceableMultiplier = 0.26;
    private static readonly densityMultiplier = 2;
    private static readonly densityDifficultyBase = 2.5;
    private static readonly preemptMultiplier = (227 * 14) / 15;
    private static readonly preemptStartingPoint = 500; // AR 9.66 in milliseconds
    private static readonly twoHandPreemptExponent = 0.89;
    private static readonly minimumAngleRelevancyTime = 2000; // 2 seconds
    private static readonly maximumAngleRelevancyTime = 200;

    /**
     * Evaluates the difficulty of reading the object.
     *
     * @param current The object.
     * @param mods The mods that were applied to the beatmap.
     * @param twoHanded Whether the object is aimed with two hands. Defaults to `true`.
     */
    static evaluateDifficultyOf(
        current: DroidDifficultyHitObject,
        mods: ModMap,
        twoHanded = true,
    ): number {
        if (current.object instanceof Spinner || current.index === 0) {
            return 0;
        }

        // 1.25 circles distance between centers
        const distanceInfluenceThreshold = current.normalizedDiameter * 1.25;

        const next = current.next(0);

        // Only allow velocity to buff
        const velocity = Math.max(1, current.jumpDistance / current.strainTime);

        const currentVisibleObjectDensity =
            this.retrieveCurrentVisibleObjectDensity(current);

        const pastObjectDifficultyInfluence =
            this.getPastObjectDifficultyInfluence(
                current,
                distanceInfluenceThreshold,
            );

        const constantAngleNerfFactor =
            this.getConstantAngleNerfFactor(current);

        let noteDensityDifficulty = this.calculateDensityDifficulty(
            next,
            distanceInfluenceThreshold,
            velocity,
            constantAngleNerfFactor,
            pastObjectDifficultyInfluence,
            currentVisibleObjectDensity,
        );

        noteDensityDifficulty *= this.highBpmBonus(current.strainTime);

        let hiddenDifficulty = this.calculateHiddenDifficulty(
            current,
            mods,
            pastObjectDifficultyInfluence,
            currentVisibleObjectDensity,
            velocity,
            constantAngleNerfFactor,
        );

        hiddenDifficulty *= this.highBpmBonus(current.strainTime);

        let traceableDifficulty = this.calculateTraceableDifficulty(
            current,
            mods,
            distanceInfluenceThreshold,
            pastObjectDifficultyInfluence,
            currentVisibleObjectDensity,
            velocity,
            constantAngleNerfFactor,
        );

        traceableDifficulty *= this.highBpmBonus(current.strainTime);

        const preemptDifficulty = this.calculatePreemptDifficulty(
            current,
            mods,
            constantAngleNerfFactor,
            current.timePreempt,
            twoHanded,
        );

        return MathUtils.norm(
            1.5,
            preemptDifficulty,
            hiddenDifficulty,
            traceableDifficulty,
            noteDensityDifficulty,
        );
    }

    /**
     * Calculates the density difficulty of the current object and how hard it is to aim it because of it based on:
     *
     * - cursor velocity to the current object,
     * - how many times the current object's angle was repeated,
     * - density of objects visible when the current object appears, and
     * - density of objects visible when the current object needs to be clicked.
     */
    private static calculateDensityDifficulty(
        next: DroidDifficultyHitObject | null,
        distanceInfluenceThreshold: number,
        velocity: number,
        constantAngleNerfFactor: number,
        pastObjectDifficultyInfluence: number,
        currentVisibleObjectDensity: number,
    ): number {
        // Consider future densities too because it can make the path the cursor takes less clear.
        let futureObjectDifficultyInfluence = Math.sqrt(
            currentVisibleObjectDensity,
        );

        if (next !== null) {
            // Reduce difficulty if movement to next object is small.
            futureObjectDifficultyInfluence *= MathUtils.smootherstep(
                next.lazyJumpDistance,
                15,
                distanceInfluenceThreshold,
            );
        }

        // Value higher note densities exponentially.
        let noteDensityDifficulty =
            Math.pow(
                pastObjectDifficultyInfluence + futureObjectDifficultyInfluence,
                1.7,
            ) *
            0.4 *
            constantAngleNerfFactor *
            velocity;

        // Award only denser than average maps.
        noteDensityDifficulty = Math.max(
            0,
            noteDensityDifficulty - this.densityDifficultyBase,
        );

        // Apply a soft cap to general density reading to account for partial memorization.
        noteDensityDifficulty =
            Math.pow(noteDensityDifficulty, 0.45) * this.densityMultiplier;

        return noteDensityDifficulty;
    }

    /**
     * Calculates the difficulty of aiming the current object when the approach rate is very high based on:
     *
     * - cursor velocity to the current object,
     * - how many times the current object's angle was repeated, and
     * - how many milliseconds elapse between the approach circle appearing and touching the inner circle.
     */
    private static calculatePreemptDifficulty(
        current: DroidDifficultyHitObject,
        mods: ModMap,
        constantAngleNerfFactor: number,
        preempt: number,
        twoHanded: boolean,
    ): number {
        const hiddenWithoutSettings =
            mods.get(ModHidden)?.usesDefaultSettings ?? false;

        const powerFactor = hiddenWithoutSettings ? 2.475 : 2.5;

        // Arbitrary curve for the base value preempt difficulty should have as approach rate increases.
        // https://www.desmos.com/calculator/c175335a71
        const preemptDifficulty =
            Math.pow(
                Math.max(this.preemptStartingPoint - preempt, 0) / 1000,
                powerFactor,
            ) * this.preemptMultiplier;

        // Velocity bonus, as harder patterns are harder to read
        const velocityFactor =
            (current.jumpDistance / current.strainTime) *
            this.highBpmBonus(current.strainTime) *
            10;

        // Diminishing returns on preempt difficulty above the velocity baseline,
        // to limit easy maps with extremely high AR.
        const excess = preemptDifficulty - velocityFactor;
        const baseDifficulty =
            excess > 0
                ? velocityFactor + Math.log(1 + excess)
                : preemptDifficulty;

        // Apply multipliers to inherent difficulty and velocity factor.
        let difficulty =
            25 * baseDifficulty + 0.06 * velocityFactor * preemptDifficulty;

        difficulty *= constantAngleNerfFactor;

        // Finding out where and when to aim takes the same skill with any number of hands, so only this difficulty
        // depends on them. The exponent raises difficulties below 1, so it is capped to never make an object harder.
        if (twoHanded) {
            difficulty = Math.min(
                difficulty,
                Math.pow(difficulty, this.twoHandPreemptExponent),
            );
        }

        return difficulty;
    }

    /**
     * Calculates the difficulty of aiming the current object when the Hidden mod is active based on:
     *
     * - cursor velocity to the current object,
     * - time the current object spends invisible,
     * - density of objects visible when the current object appears,
     * - density of objects visible when the current object needs to be clicked,
     * - how many times the current object's angle was repeated, and
     * - if the current object is perfectly stacked to the previous one.
     */
    private static calculateHiddenDifficulty(
        current: DroidDifficultyHitObject,
        mods: ModMap,
        pastObjectDifficultyInfluence: number,
        currentVisibleObjectDensity: number,
        velocity: number,
        constantAngleNerfFactor: number,
    ): number {
        if (
            !mods.has(ModHidden) ||
            mods.get(ModHidden)?.onlyFadeApproachCircles.value
        ) {
            return 0;
        }

        // Higher preempt means that time spent invisible is higher too, we want to reward that.
        const preemptFactor = Math.pow(current.timePreempt, 2.2) * 0.01;

        // Account for both past and current densities.
        const densityFactor =
            Math.pow(
                currentVisibleObjectDensity + pastObjectDifficultyInfluence,
                3.3,
            ) * 3;

        let hiddenDifficulty =
            (preemptFactor + densityFactor) *
            constantAngleNerfFactor *
            velocity *
            0.01;

        const prev = current.previous(0)!;

        // Buff perfect stacks only if current note is completely invisible at the time the
        // previous note was clicked.
        if (
            current.lazyJumpDistance === 0 &&
            current.opacityAt(prev.object.startTime, mods) === 0 &&
            // At the same time, we only want to buff them if the current note is already
            // animating at the time the previous note was clicked.
            prev.startTime > current.startTime - current.timePreempt
        ) {
            // Perfect stacks are harder the less time between notes.
            hiddenDifficulty += 1e6 / Math.pow(current.strainTime, 2);
        }

        // Apply a soft cap to general Hidden reading to account for partial memorization.
        return Math.pow(hiddenDifficulty, 0.4) * this.hiddenMultiplier;
    }

    private static calculateTraceableDifficulty(
        current: DroidDifficultyHitObject,
        mods: ModMap,
        distanceInfluenceThreshold: number,
        pastObjectDifficultyInfluence: number,
        currentVisibleObjectDensity: number,
        velocity: number,
        constantAngleNerfFactor: number,
    ): number {
        if (!mods.has(ModTraceable)) {
            return 0;
        }

        const approachRate = BeatmapDifficulty.difficultyRange(
            current.timePreempt,
            HitObject.preemptMax,
            HitObject.preemptMid,
            HitObject.preemptMin,
        );

        let lowApproachRateSliderVisibilityFactor = 1;
        let highApproachRateSliderVisibilityFactor = 1;

        if (current.object instanceof Slider) {
            // Sliders are easier to read as the slider body remains visible.
            // Decrease difficulty as the slider becomes longer.
            const distanceFactor = MathUtils.smootherstep(
                current.lazyTravelDistance *
                    Math.max(1, Math.pow(current.object.repeatCount, 0.3)),
                distanceInfluenceThreshold,
                15,
            );

            highApproachRateSliderVisibilityFactor = 0.5 + distanceFactor / 2;
            lowApproachRateSliderVisibilityFactor = distanceFactor;
        }

        // Start from normal curve, rewarding lower AR up to AR7.
        let preemptFactor =
            0.1 +
            0.05 *
                (12 - Math.max(approachRate, 7)) *
                highApproachRateSliderVisibilityFactor;

        // For AR up to 0 - reduce reward for very low ARs when object is visible.
        if (approachRate < 7) {
            preemptFactor +=
                0.05 *
                (7 - Math.max(approachRate, 0)) *
                lowApproachRateSliderVisibilityFactor;
        }

        // Starting from AR0 - cap values so they won't grow to infinity.
        if (approachRate < 0) {
            preemptFactor +=
                0.05 *
                (1 - Math.pow(1.5, approachRate)) *
                lowApproachRateSliderVisibilityFactor;
        }

        // Account for both past and current densities.
        const densityFactor = Math.pow(
            currentVisibleObjectDensity + pastObjectDifficultyInfluence,
            2,
        );

        let traceableDifficulty =
            (preemptFactor + densityFactor) *
            constantAngleNerfFactor *
            velocity;

        // Apply a soft cap to general Traceable reading to account for partial memorization.
        traceableDifficulty =
            Math.pow(traceableDifficulty, 0.45) * this.traceableMultiplier;

        return traceableDifficulty;
    }

    private static getPastObjectDifficultyInfluence(
        current: DroidDifficultyHitObject,
        distanceInfluenceThreshold: number,
    ): number {
        let pastObjectDifficultyInfluence = 0;

        for (const loopObj of this.retrievePastVisibleObjects(current)) {
            let loopDifficulty = current.opacityAt(loopObj.object.startTime);

            // When aiming an object small distances mean previous objects may be cheesed,
            // so it doesn't matter whether they were arranged confusingly.
            loopDifficulty *= MathUtils.smootherstep(
                loopObj.lazyJumpDistance,
                15,
                distanceInfluenceThreshold,
            );

            // Account less for objects close to the max reading window.
            const timeBetweenCurrAndLoopObj =
                current.startTime - loopObj.startTime;
            const timeNerfFactor = this.getTimeNerfFactor(
                timeBetweenCurrAndLoopObj,
            );

            loopDifficulty *= timeNerfFactor;
            pastObjectDifficultyInfluence += loopDifficulty;
        }

        return pastObjectDifficultyInfluence;
    }

    /**
     * Returns a list of objects that are visible on screen at the point in time the current object becomes visible.
     */
    private static *retrievePastVisibleObjects(
        current: DroidDifficultyHitObject,
    ) {
        for (let i = 0; i < current.index; ++i) {
            const hitObject = current.previous(i);

            if (
                !hitObject ||
                current.startTime - hitObject.startTime >
                    this.readingWindowSize ||
                // Current object not visible at the time object needs to be clicked
                hitObject.startTime < current.startTime - current.timePreempt
            ) {
                break;
            }

            if (hitObject.isOverlapping(true)) {
                continue;
            }

            yield hitObject;
        }
    }

    /**
     * Returns the density of objects visible at the point in time the current object needs to be clicked capped by the reading window.
     */
    private static retrieveCurrentVisibleObjectDensity(
        current: DroidDifficultyHitObject,
    ): number {
        let visibleObjectCount = 0;
        let hitObject = current.next(0);

        while (hitObject !== null) {
            if (
                hitObject.startTime - current.startTime >
                    this.readingWindowSize ||
                // Object not visible at the time current object needs to be clicked.
                current.startTime + hitObject.timePreempt < hitObject.startTime
            ) {
                break;
            }

            if (hitObject.isOverlapping(true)) {
                hitObject = hitObject.next(0);
                continue;
            }

            const timeBetweenCurrAndLoopObj =
                hitObject.startTime - current.startTime;
            const timeNerfFactor = this.getTimeNerfFactor(
                timeBetweenCurrAndLoopObj,
            );

            visibleObjectCount +=
                hitObject.opacityAt(current.object.startTime) * timeNerfFactor;

            hitObject = hitObject.next(0);
        }

        return visibleObjectCount;
    }

    /**
     * Returns a factor of how often the current object's angle has been repeated in a certain time frame.
     * It does this by checking the difference in angle between current and past objects and sums them based on a range of similarity.
     * https://www.desmos.com/calculator/eb057a4822
     */
    private static getConstantAngleNerfFactor(
        current: DroidDifficultyHitObject,
    ): number {
        let constantAngleCount = 0;
        let index = 0;
        let currentTimeGap = 0;

        let loopObjPrev0 = current;
        let loopObjPrev1: DroidDifficultyHitObject | null = null;
        let loopObjPrev2: DroidDifficultyHitObject | null = null;

        while (currentTimeGap < this.minimumAngleRelevancyTime) {
            const loopObj = current.previous(index);

            if (!loopObj) {
                break;
            }

            // Account less for objects that are close to the time limit.
            const longIntervalFactor =
                1 -
                Interpolation.reverseLerp(
                    loopObj.strainTime,
                    this.maximumAngleRelevancyTime,
                    this.minimumAngleRelevancyTime,
                );

            if (loopObj.angle !== null && current.angle !== null) {
                const angleDifference = Math.abs(current.angle - loopObj.angle);
                let angleDifferenceAlternating = Math.PI;

                if (
                    loopObjPrev0.angle !== null &&
                    typeof loopObjPrev1?.angle === "number" &&
                    typeof loopObjPrev2?.angle === "number"
                ) {
                    angleDifferenceAlternating = Math.abs(
                        loopObjPrev1.angle - loopObj.angle,
                    );

                    angleDifferenceAlternating += Math.abs(
                        loopObjPrev2.angle - loopObjPrev0.angle,
                    );

                    let weight = 1;

                    // Be sure that one of the angles is very sharp, when other is wide.
                    weight *= Interpolation.reverseLerp(
                        MathUtils.radiansToDegrees(
                            Math.min(loopObj.angle, loopObjPrev0.angle),
                        ),
                        20,
                        5,
                    );

                    weight *= Interpolation.reverseLerp(
                        MathUtils.radiansToDegrees(
                            Math.max(loopObj.angle, loopObjPrev0.angle),
                        ),
                        60,
                        120,
                    );

                    // Interpolate between max angle difference and rescaled alternating difference, with
                    // harsher scaling compared to normal difference.
                    angleDifferenceAlternating = Interpolation.lerp(
                        Math.PI,
                        0.1 * angleDifferenceAlternating,
                        weight,
                    );
                }

                const stackFactor = MathUtils.smootherstep(
                    loopObj.lazyJumpDistance,
                    0,
                    current.normalizedRadius,
                );

                constantAngleCount +=
                    Math.cos(
                        3 *
                            Math.min(
                                MathUtils.degreesToRadians(30),
                                Math.min(
                                    angleDifference,
                                    angleDifferenceAlternating,
                                ) * stackFactor,
                            ),
                    ) * longIntervalFactor;
            }

            currentTimeGap = current.startTime - loopObj.startTime;
            index++;

            loopObjPrev2 = loopObjPrev1;
            loopObjPrev1 = loopObjPrev0;
            loopObjPrev0 = loopObj;
        }

        return MathUtils.clamp(2 / constantAngleCount, 0.2, 1);
    }

    /**
     * Returns a nerfing factor for when objects are very distant in time, affecting reading less.
     */
    private static getTimeNerfFactor(deltaTime: number): number {
        return MathUtils.clamp(
            2 - deltaTime / (this.readingWindowSize / 2),
            0,
            1,
        );
    }

    private static highBpmBonus(ms: number): number {
        return 1 / (1 - Math.pow(0.8, ms / 1000));
    }
}
