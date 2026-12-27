import { DifficultSlider } from "./DifficultSlider";
import { IDroidDifficultyAttributes } from "./IDroidDifficultyAttributes";
import { HighStrainSection } from "./HighStrainSection";

/**
 * Holds data that can be used to calculate osu!droid performance points as well
 * as doing some analysis using the replay of a score.
 */
export interface IExtendedDroidDifficultyAttributes extends IDroidDifficultyAttributes {
    /**
     * The mode of the difficulty calculation.
     */
    mode: "rebalance";

    /**
     * Possible sections at which the player can use three fingers on.
     */
    possibleThreeFingeredSections: HighStrainSection[];

    /**
     * Sliders that are considered difficult.
     */
    difficultSliders: DifficultSlider[];

    /**
     * Sections that are considered difficult to aim, in beatmap order.
     *
     * The `sumStrain` of a section is the sum of its objects' weights, where the weight of an object is between
     * 0 and 1 based on its aim strain relative to the highest one in the beatmap.
     *
     * This is `undefined` for attributes that were cached before this property was added.
     */
    difficultAimSections?: HighStrainSection[];
}
