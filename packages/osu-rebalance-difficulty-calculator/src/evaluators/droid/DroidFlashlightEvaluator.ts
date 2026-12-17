import {
    Circle,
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
 * An evaluator for calculating osu!droid Flashlight skill.
 */
export abstract class DroidFlashlightEvaluator {
    // The distance objects can be _easily_ seen.
    private static readonly flashlightRadius = 75;
    private static readonly maxOpacityBonus = 0.4;
    private static readonly hiddenBonus = 0.2;
    private static readonly traceableCircleBonus = 0.15;
    private static readonly traceableObjectBonus = 0.1;
    private static readonly repeatNerf = 0.1;
    private static readonly sliderMultiplier = 2.5;
    private static readonly minAngleMultiplier = 0.2;

    /**
     * Evaluates the difficulty of memorizing and hitting the current object, based on:
     *
     * - distance between a number of previous objects and the current object,
     * - the visual opacity of the current object,
     * - the angle made by the current object,
     * - length and speed of the current object (for sliders),
     * - and whether Hidden mod is enabled.
     *
     * @param current The current object.
     * @param mods The mods used.
     */
    static evaluateDifficultyOf(
        current: DroidDifficultyHitObject,
        mods: ModMap,
    ): number {
        // Exclude overlapping objects that can be tapped at once.
        if (current.isOverlapping(true) || current.object instanceof Spinner) {
            return 0;
        }

        const scalingFactor = 52 / current.object.radius;
        let smallDistNerf = 1;
        let cumulativeStrainTime = 0;
        let result = 0;
        let last = current;
        let angleRepeatCount = 0;

        // Hidden's fade-out only affects opacity when Hidden is used with its default settings.
        const hiddenWithoutSettings =
            mods.get(ModHidden)?.usesDefaultSettings ?? false;

        const opacityMods = hiddenWithoutSettings ? mods : undefined;

        for (let i = 0; i < Math.min(current.index, 10); ++i) {
            const currentObject = current.previous(i)!;

            cumulativeStrainTime += last.strainTime;

            // Exclude overlapping objects that can be tapped at once.
            if (!currentObject.isOverlapping(false)) {
                const jumpDistance = current.object.stackedPosition.subtract(
                    currentObject.object.stackedEndPosition,
                ).length;

                // We want to nerf objects that can be easily seen within the Flashlight circle radius.
                if (i === 0) {
                    smallDistNerf = Math.min(
                        1,
                        jumpDistance / this.flashlightRadius,
                    );
                }

                // We also want to nerf stacks so that only the first object of the stack is accounted for.
                const stackNerf = Math.min(
                    1,
                    currentObject.lazyJumpDistance / scalingFactor / 25,
                );

                // Bonus based on how visible the object is.
                const opacityBonus =
                    1 +
                    this.maxOpacityBonus *
                        (1 -
                            current.opacityAt(
                                currentObject.object.startTime,
                                opacityMods,
                            ));

                result +=
                    (stackNerf * opacityBonus * scalingFactor * jumpDistance) /
                    cumulativeStrainTime;

                if (currentObject.angle !== null && current.angle !== null) {
                    const angleDifference = Math.abs(
                        currentObject.angle - current.angle,
                    );

                    // Objects further back in time should count less for the nerf.
                    angleRepeatCount +=
                        Interpolation.reverseLerp(
                            angleDifference,
                            MathUtils.degreesToRadians(2),
                            0,
                        ) * Math.max(0, 1 - 0.1 * i);
                }
            }

            last = currentObject;
        }

        result = Math.pow(smallDistNerf * result, 2);

        // Additional bonus for Hidden due to there being no approach circles.
        if (mods.has(ModHidden)) {
            result *= 1 + this.hiddenBonus;
        } else if (mods.has(ModTraceable)) {
            // Additional bonus for Traceable due to there being no primary or secondary object pieces.
            if (current.object instanceof Circle) {
                // Additional bonus for hit circles due to there being no circle piece, which is the primary piece.
                result *= 1 + this.traceableCircleBonus;
            } else {
                // The rest of the objects only hide secondary pieces.
                result *= 1 + this.traceableObjectBonus;
            }
        }

        // Nerf patterns with repeated angles.
        result *=
            this.minAngleMultiplier +
            (1 - this.minAngleMultiplier) / (angleRepeatCount + 1);

        let sliderBonus = 0;

        if (current.object instanceof Slider) {
            const { repeatCount } = current.object;

            const pixelTravelDistance =
                current.lazyTravelDistance / scalingFactor / (repeatCount + 1);

            // Longer and faster sliders require more memorization.
            sliderBonus =
                Math.pow(current.lazyTravelDistance, 0.8) *
                MathUtils.offsetLogistic(
                    current.object.velocity * current.clockRate,
                    1.2,
                    10,
                );

            // Nerf sliders whose movement is easily seen from the Flashlight radius and slider follow circle.
            sliderBonus *= Math.min(
                1,
                pixelTravelDistance / (this.flashlightRadius + 75),
            );

            // Nerf sliders whose lazy distance is much shorter than the path distance.
            const pathDistance = current.object.path.distance;

            if (pathDistance > 0) {
                sliderBonus *= Math.min(
                    1,
                    (2 * pixelTravelDistance) / pathDistance,
                );
            }

            // Nerf sliders with repeats, as less memorization is required.
            if (repeatCount > 0) {
                sliderBonus /= 1 + this.repeatNerf * repeatCount;
            }
        }

        result += sliderBonus * this.sliderMultiplier;

        return result;
    }
}
