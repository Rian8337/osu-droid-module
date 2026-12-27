import { HighStrainSection } from "@rian8337/osu-rebalance-difficulty-calculator";

/**
 * Weighs the likelihoods of objects being aimed with two hands into one index.
 */
export abstract class TwoHandIndexCalculator {
    // Below this share of the total weight, the known objects say too little about the whole score.
    private static readonly minKnownShare = 0.5;

    /**
     * Calculates the two-hand index.
     *
     * @param sections The sections of the beatmap that are difficult to aim.
     * @param likelihoods The likelihood of each object, or `null` if it is unknown.
     * @returns The index, from 0 (one hand) to 1 (two hands). It is 1 if it could not be measured.
     */
    static calculate(
        sections: readonly HighStrainSection[],
        likelihoods: readonly (number | null)[],
    ): number {
        let totalWeight = 0;
        let knownWeight = 0;
        let sum = 0;

        for (const section of sections) {
            const { firstObjectIndex, lastObjectIndex, sumStrain } = section;

            // Sections only store the sum of their objects' weights to stay small, so the weight of a single object is
            // not known. Aim difficulty changes gradually, so the average is close to it.
            const weight = sumStrain / (lastObjectIndex - firstObjectIndex + 1);

            for (let i = firstObjectIndex; i <= lastObjectIndex; ++i) {
                const likelihood = likelihoods[i];

                totalWeight += weight;

                if (likelihood !== null) {
                    knownWeight += weight;
                    sum += weight * likelihood;
                }
            }
        }

        // Ratings assume two hands unless there is evidence of one, so 1 leaves the score as it is.
        return totalWeight > 0 &&
            knownWeight >= totalWeight * this.minKnownShare
            ? sum / knownWeight
            : 1;
    }
}
