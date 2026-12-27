import { Interpolation, MathUtils } from "@rian8337/osu-base";
import { DroidDifficultyCalculator } from "../DroidDifficultyCalculator";
import { DroidBlendedDifficultyAttributes } from "../structures/DroidBlendedDifficultyAttributes";
import { DroidOneHandDifficultyAttributes } from "../structures/DroidOneHandDifficultyAttributes";
import { IDroidDifficultyAttributes } from "../structures/IDroidDifficultyAttributes";

/**
 * Utilities for rating osu!droid scores by how much two hands were used to aim.
 */
export abstract class DroidTwoHandUtils {
    /**
     * Blends the one-hand and two-hand difficulty of a beatmap.
     *
     * @param attributes The difficulty attributes of the beatmap. Without one-hand attributes, the result is always the
     * two-hand difficulty.
     * @param twoHandIndex How much of the score was aimed with two hands, from 0 (one hand) to 1 (two hands).
     * @returns The blended attributes and their star rating.
     */
    static blend(
        attributes: DroidOneHandDifficultyAttributes &
            Pick<IDroidDifficultyAttributes, "tapDifficulty" | "oneHand">,
        twoHandIndex: number,
    ): DroidBlendedDifficultyAttributes {
        // An unknown index counts as two hands, so that uncertainty never raises a rating.
        const index = Number.isNaN(twoHandIndex)
            ? 1
            : MathUtils.clamp(twoHandIndex, 0, 1);

        const { oneHand } = attributes;

        const blendValue = (key: keyof DroidOneHandDifficultyAttributes) =>
            // Interpolating can be off by a rounding error at 1, which would make two-hand ratings differ slightly
            // from the attributes.
            oneHand && index < 1
                ? Interpolation.lerp(oneHand[key], attributes[key], index)
                : attributes[key];

        const aimDifficulty = blendValue("aimDifficulty");
        const flashlightDifficulty = blendValue("flashlightDifficulty");
        const readingDifficulty = blendValue("readingDifficulty");

        return {
            aimDifficulty,
            aimDifficultSliderCount: blendValue("aimDifficultSliderCount"),
            aimDifficultStrainCount: blendValue("aimDifficultStrainCount"),
            aimTopWeightedSliderFactor: blendValue(
                "aimTopWeightedSliderFactor",
            ),
            sliderFactor: blendValue("sliderFactor"),
            flashlightDifficulty,
            readingDifficulty,
            readingDifficultNoteCount: blendValue("readingDifficultNoteCount"),
            starRating: DroidDifficultyCalculator.calculateStarRating(
                aimDifficulty,
                attributes.tapDifficulty,
                flashlightDifficulty,
                readingDifficulty,
            ),
            twoHandIndex: index,
        };
    }
}
