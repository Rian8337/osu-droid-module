import { DroidOneHandDifficultyAttributes } from "./DroidOneHandDifficultyAttributes";

/**
 * osu!droid difficulty attributes between playing with one hand and with two hands.
 */
export interface DroidBlendedDifficultyAttributes extends DroidOneHandDifficultyAttributes {
    /**
     * The star rating of the blended attributes.
     */
    starRating: number;

    /**
     * The two-hand index that was used, from 0 (one hand) to 1 (two hands).
     */
    twoHandIndex: number;
}
