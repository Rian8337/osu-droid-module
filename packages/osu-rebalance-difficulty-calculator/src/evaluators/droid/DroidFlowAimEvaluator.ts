import { MathUtils, Slider, Spinner } from "@rian8337/osu-base";
import { DroidDifficultyHitObject } from "../../preprocessing/DroidDifficultyHitObject";
import { DroidSnapAimEvaluator } from "./DroidSnapAimEvaluator";

/**
 * An evaluator for calculating osu!droid flow aim difficulty.
 */
export abstract class DroidFlowAimEvaluator {
    private static readonly velocityChangeMultiplier = 2;
    private static readonly maximumRhythmChangeBonus = 0.1;
    private static readonly acuteAngleMultiplier = 0.78;

    static evaluateDifficultyOf(
        current: DroidDifficultyHitObject,
        withSliders: boolean,
    ): number {
        if (current.object instanceof Spinner || current.index <= 1) {
            return 0;
        }

        const next = current.next(0);
        const last = current.previous(0)!;
        const lastLast = current.previous(1)!;

        const currentDistance =
            withSliders && !current.is2BSlider
                ? current.lazyJumpDistance
                : current.jumpDistance;

        const prevDistance =
            withSliders && !last.is2BSlider
                ? last.lazyJumpDistance
                : last.jumpDistance;

        const currentVelocity = this.calculateVelocity(
            current,
            last,
            currentDistance,
            withSliders,
        );
        const prevVelocity = prevDistance / last.strainTime;

        let flowDifficulty = currentVelocity;

        flowDifficulty *= this.calculateRhythmChangeBonus(current, last);
        flowDifficulty *= this.calculateAngularVelocityBonus(current, last);

        flowDifficulty += this.calculateAcuteAngleBonus(
            current,
            last,
            lastLast,
            next,
            currentVelocity,
            prevVelocity,
            withSliders,
        );

        flowDifficulty += this.calculateVelocityChangeBonus(
            current,
            last,
            currentVelocity,
            prevVelocity,
            currentDistance,
            this.calculateOverlapWeight(current, last, lastLast),
            withSliders,
        );

        if (current.object instanceof Slider && withSliders) {
            flowDifficulty += this.calculateSliderBonus(
                current,
                current.object,
            );
        }

        // The final velocity is being raised to a power because flow difficulty scales harder with both high
        // distance and time, and we want to account for that.
        flowDifficulty = Math.pow(flowDifficulty, 1.32);

        flowDifficulty += current.smallCircleBonus * 0.9;

        // Reduce difficulty for low spacing since spacing below radius is always to be flowed.
        return (
            flowDifficulty *
            MathUtils.smootherstep(currentDistance, 0, current.normalizedRadius)
        );
    }

    private static calculateRhythmChangeBonus(
        current: DroidDifficultyHitObject,
        last: DroidDifficultyHitObject,
    ): number {
        const bonus = Math.pow(
            (Math.max(current.strainTime, last.strainTime) -
                Math.min(current.strainTime, last.strainTime)) /
                50,
            4,
        );

        return 1 + Math.min(this.maximumRhythmChangeBonus, bonus);
    }

    /**
     * Scales flow difficulty by angular velocity.
     * This nerfs consistent angles whilst buffing "erratic" flow.
     */
    private static calculateAngularVelocityBonus(
        current: DroidDifficultyHitObject,
        last: DroidDifficultyHitObject,
    ): number {
        if (current.angle === null || last.angle === null) {
            return 1;
        }

        const angleDifference = Math.abs(current.angle - last.angle);
        const angleDifferenceAdjusted = Math.sin(angleDifference / 2) * 180;

        const angularVelocity =
            angleDifferenceAdjusted / (current.strainTime * 0.1);

        return 0.75 + 0.3 * Math.log10(1 + angularVelocity / 2);
    }

    private static calculateAcuteAngleBonus(
        current: DroidDifficultyHitObject,
        prev: DroidDifficultyHitObject,
        prevPrev: DroidDifficultyHitObject,
        next: DroidDifficultyHitObject | null,
        currentVelocity: number,
        prevVelocity: number,
        withSliders: boolean,
    ): number {
        if (current.angle === null || typeof next?.angle !== "number") {
            return 0;
        }

        const nextDistance =
            withSliders && !next.is2BSlider
                ? next.lazyJumpDistance
                : next.jumpDistance;

        const nextVelocity = this.calculateVelocity(
            next,
            current,
            nextDistance,
            withSliders,
        );

        const currentAcuteness =
            DroidSnapAimEvaluator.calculateAcuteAngleAcuteness(current.angle);

        const nextAcuteness =
            DroidSnapAimEvaluator.calculateAcuteAngleAcuteness(next.angle);

        let acuteness: number;
        let overlapWeight: number;
        let velocity: number;

        // We want to evaluate flow turns at the center point of the actual turn, but current.angle is a prev2-prev-curr angle.
        // The issue with changing that to prev-curr-next is that we might evaluate the second note of a flow pattern as snap if prev is acute.
        // With min(curr,next) the evaluation (assuming acute affects snap/flow probability enough) behaves roughly like this:
        //
        //    flow (prev-curr-next and prev2-prev-curr evaluates as wide)
        //     🡓🡓
        //     ooo 🡐 flow (prev2-prev-curr evaluates as wide)
        //      /
        //   ooo 🡐 snap (prev2-prev-curr evaluates as acute)
        //   🡑🡑
        //  flow (prev-curr-next evaluates as wide)
        //
        //
        //  flow (prev-curr-next and prev2-prev-curr evaluates as wide)
        //   🡓🡓
        //   ooo 🡐 flow (prev-curr-next and prev2-prev-curr evaluates as wide)
        //      \
        //     ooo 🡐 snap (prev-curr-next evaluates as acute as the center point of the turn)
        //     🡑🡑
        //    flow (prev-curr-next evaluates as wide)
        //
        // In both examples the first object in a flow pattern is evaluated as acute (likely snap) and the rest are wide (likely flow).
        if (currentAcuteness < nextAcuteness) {
            acuteness = currentAcuteness;

            overlapWeight = this.calculateOverlapWeight(
                current,
                prev,
                prevPrev,
            );

            velocity = Math.min(prevVelocity, currentVelocity);
        } else {
            acuteness = nextAcuteness;
            overlapWeight = this.calculateOverlapWeight(next, current, prev);
            velocity = Math.min(currentVelocity, nextVelocity);
        }

        return velocity * acuteness * overlapWeight * this.acuteAngleMultiplier;
    }

    private static calculateVelocityChangeBonus(
        current: DroidDifficultyHitObject,
        last: DroidDifficultyHitObject,
        currentVelocity: number,
        prevVelocity: number,
        currentDistance: number,
        overlappedNotesWeight: number,
        withSliders: boolean,
    ): number {
        if (Math.max(prevVelocity, currentVelocity) === 0) {
            return 0;
        }

        if (withSliders) {
            currentVelocity = currentDistance / current.strainTime;
        }

        const velocityDistanceCap = current.normalizedDiameter * 1.1;

        currentVelocity = Math.min(
            currentVelocity,
            velocityDistanceCap / current.strainTime,
        );
        prevVelocity = Math.min(
            prevVelocity,
            velocityDistanceCap / last.strainTime,
        );

        // Scale with ratio of difference compared to 0.5 * max distance.
        const distanceRatio = MathUtils.smoothstep(
            Math.abs(prevVelocity - currentVelocity) /
                Math.max(prevVelocity, currentVelocity),
            0,
            1,
        );

        let velocityChangeBonus =
            Math.abs(prevVelocity - currentVelocity) * distanceRatio;

        velocityChangeBonus *= Math.pow(
            Math.min(current.strainTime, last.strainTime) /
                Math.max(current.strainTime, last.strainTime),
            3,
        );

        return (
            velocityChangeBonus *
            overlappedNotesWeight *
            this.velocityChangeMultiplier
        );
    }

    private static calculateSliderBonus(
        current: DroidDifficultyHitObject,
        slider: Slider,
    ): number {
        // Bonus for repeat sliders until a better per nested object strain system can be achieved.
        const adjustedTravelDistance =
            current.lazyTravelDistance *
            Math.max(1, Math.pow(slider.repeatCount, 0.3));

        // Time taken to travel through the slider path, with a minimum of 25ms.
        const travelTime = Math.max(
            current.lazyTravelTime / current.clockRate,
            DroidDifficultyHitObject.minDeltaTime,
        );

        return adjustedTravelDistance / travelTime;
    }

    private static calculateVelocity(
        current: DroidDifficultyHitObject,
        prev: DroidDifficultyHitObject,
        currentDistance: number,
        withSliders: boolean,
    ): number {
        let currentVelocity = currentDistance / current.strainTime;

        if (prev.object instanceof Slider && !prev.is2BSlider && withSliders) {
            // If the last object is a slider, then we extend the travel velocity through the slider into the current object.
            const sliderDistance =
                prev.lazyTravelDistance + current.lazyJumpDistance;

            currentVelocity = Math.max(
                currentVelocity,
                sliderDistance / current.strainTime,
            );
        }

        return currentVelocity;
    }

    // If all three notes overlap, do not reward bonuses as there is no required additional movement.
    private static calculateOverlapWeight(
        first: DroidDifficultyHitObject,
        second: DroidDifficultyHitObject,
        third: DroidDifficultyHitObject,
    ): number {
        const o1 = this.calculateOverlapFactor(first, second);
        const o2 = this.calculateOverlapFactor(first, third);
        const o3 = this.calculateOverlapFactor(second, third);

        return 1 - Math.pow((o1 + o2 + o3) / 3, 2);
    }

    private static calculateOverlapFactor(
        o1: DroidDifficultyHitObject,
        o2: DroidDifficultyHitObject,
    ): number {
        const distance = o1.object.stackedPosition.getDistance(
            o2.object.stackedPosition,
        );

        const { radius } = o1.object;

        return MathUtils.clamp(
            1 - Math.pow(Math.max(distance - radius, 0) / radius, 2),
            0,
            1,
        );
    }
}
