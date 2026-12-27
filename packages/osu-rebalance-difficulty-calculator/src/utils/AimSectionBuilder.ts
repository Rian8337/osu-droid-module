import { MathUtils } from "@rian8337/osu-base";
import { DroidDifficultyHitObject } from "../preprocessing/DroidDifficultyHitObject";
import { HighStrainSection } from "../structures/HighStrainSection";

/**
 * Builds the sections of a beatmap that are difficult to aim.
 *
 * Difficulty attributes are cached, so they cannot hold the aim strain of every object. Aim strain changes
 * gradually between objects, so sections with a summed weight are a close replacement for it.
 */
export abstract class AimSectionBuilder {
    /**
     * The maximum amount of easy objects between two difficult objects for both to be in the same section.
     */
    static readonly maxGapObjects = 4;

    /**
     * The maximum real-time between two difficult objects for both to be in the same section, in milliseconds.
     *
     * This is measured from the end of the first object to the start of the second one.
     */
    static readonly maxGapTime = 2000;

    /**
     * The maximum amount of sections to keep.
     */
    static readonly maxSections = 100;

    /**
     * The minimum weight of an object to be considered difficult.
     */
    private static readonly minWeight = 0.1;

    /**
     * Builds the sections that are difficult to aim.
     *
     * The {@link HighStrainSection.sumStrain} of a section is the sum of its objects' weights. The weight of an
     * object is between 0 and 1, based on its strain relative to the highest strain in the beatmap.
     *
     * @param objects The objects of the beatmap, with their aim strains calculated.
     * @returns The sections, in beatmap order.
     */
    static build(
        objects: readonly Pick<
            DroidDifficultyHitObject,
            "aimStrainWithSliders" | "startTime" | "endTime"
        >[],
    ): HighStrainSection[] {
        const maxStrain = MathUtils.max(
            objects.map((o) => o.aimStrainWithSliders),
        );

        if (maxStrain <= 0) {
            return [];
        }

        const sections: HighStrainSection[] = [];

        let firstIndex = -1;
        let lastIndex = -1;
        let sum = 0;
        // The weights of the easy objects since the last difficult object. They only count if the section continues.
        let gapSum = 0;

        const endSection = () => {
            if (firstIndex !== -1) {
                sections.push({
                    firstObjectIndex: firstIndex,
                    lastObjectIndex: lastIndex,
                    sumStrain: MathUtils.round(sum, 2),
                });
            }
        };

        for (let i = 0; i < objects.length; ++i) {
            const object = objects[i];

            const weight = MathUtils.offsetLogistic(
                object.aimStrainWithSliders / maxStrain,
                0.5,
                12,
            );

            if (weight < this.minWeight) {
                gapSum += weight;
                continue;
            }

            if (
                firstIndex !== -1 &&
                i - lastIndex - 1 <= this.maxGapObjects &&
                object.startTime - objects[lastIndex].endTime <= this.maxGapTime
            ) {
                sum += gapSum + weight;
            } else {
                endSection();

                firstIndex = i;
                sum = weight;
            }

            lastIndex = i;
            gapSum = 0;
        }

        endSection();

        if (sections.length <= this.maxSections) {
            return sections;
        }

        return sections
            .sort((a, b) => b.sumStrain - a.sumStrain)
            .slice(0, this.maxSections)
            .sort((a, b) => a.firstObjectIndex - b.firstObjectIndex);
    }
}
