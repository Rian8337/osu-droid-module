import { IDroidDifficultyAttributes } from "./IDroidDifficultyAttributes";

/**
 * The osu!droid difficulty attributes that differ when a beatmap is played with one hand.
 */
export type DroidOneHandDifficultyAttributes = Pick<
    IDroidDifficultyAttributes,
    | "aimDifficulty"
    | "aimDifficultSliderCount"
    | "aimDifficultStrainCount"
    | "aimTopWeightedSliderFactor"
    | "sliderFactor"
    | "flashlightDifficulty"
    | "readingDifficulty"
    | "readingDifficultNoteCount"
    | "starRating"
>;
