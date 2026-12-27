import { HighStrainSection } from "@rian8337/osu-rebalance-difficulty-calculator";

/**
 * Weighs the likelihoods of objects being aimed with two hands into one index.
 */
export abstract class TwoHandIndexCalculator {
    /**
     * Calculates the two-hand index.
     *
     * @param sections The sections of the beatmap that are difficult to aim.
     * @param likelihoods The likelihood of each object, or `null` if it is unknown. Unknown objects count as aimed with two
     * hands.
     * @returns The index, from 0 (one hand) to 1 (two hands). It is 1 if it could not be measured.
     */
    static calculate(
        sections: readonly HighStrainSection[],
        likelihoods: readonly (number | null)[],
    ): number {
        // The attributes were calculated from another version of the beatmap.
        if (sections.some((s) => s.lastObjectIndex >= likelihoods.length)) {
            return 1;
        }

        let totalWeight = 0;
        let sum = 0;

        for (const section of sections) {
            const { firstObjectIndex, lastObjectIndex, sumStrain } = section;

            // Sections only store the sum of their objects' weights to stay small, so the weight of a single object is
            // not known. Aim difficulty changes gradually, so the average is close to it.
            const weight = sumStrain / (lastObjectIndex - firstObjectIndex + 1);

            for (let i = firstObjectIndex; i <= lastObjectIndex; ++i) {
                totalWeight += weight;

                // An index below 1 is meant to raise the rating of a score, so it needs evidence. Anything that is
                // unknown must not lower the index.
                sum += weight * (likelihoods[i] ?? 1);
            }
        }

        return totalWeight > 0 ? sum / totalWeight : 1;
    }
}
