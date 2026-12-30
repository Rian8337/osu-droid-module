import { HighStrainSection } from "@rian8337/osu-rebalance-difficulty-calculator";

/**
 * Weighs the likelihoods of objects being aimed with two hands into one index.
 */
export abstract class TwoHandIndexCalculator {
    // Below this share of the total weight, jumps are too small a part of the beatmap to speak for the whole score.
    private static readonly minJumpShare = 0.05;

    /**
     * Calculates the two-hand index.
     *
     * @param sections The sections of the beatmap that are difficult to aim.
     * @param likelihoods The likelihood of each object, or `null` if it is unknown. Unknown objects count as aimed with two
     * hands.
     * @param jumps Whether each object is a jump. Other objects only count when the beatmap has hardly any jumps.
     * @param ignored Whether each object is left out, as if it was not in the beatmap.
     * @returns The index, from 0 (one hand) to 1 (two hands). It is 1 if it could not be measured.
     */
    static calculate(
        sections: readonly HighStrainSection[],
        likelihoods: readonly (number | null)[],
        jumps: readonly boolean[],
        ignored: readonly boolean[],
    ): number {
        // The attributes were calculated from another version of the beatmap.
        if (sections.some((s) => s.lastObjectIndex >= likelihoods.length)) {
            return 1;
        }

        let totalWeight = 0;
        let sum = 0;
        let jumpWeight = 0;
        let jumpSum = 0;

        for (const section of sections) {
            const { firstObjectIndex, lastObjectIndex, sumStrain } = section;

            // Sections only store the sum of their objects' weights to stay small, so the weight of an object is
            // not known. Aim difficulty changes gradually, so the average is close to it.
            const weight = sumStrain / (lastObjectIndex - firstObjectIndex + 1);

            for (let i = firstObjectIndex; i <= lastObjectIndex; ++i) {
                if (ignored[i]) {
                    continue;
                }

                // An index below 1 is meant to raise the rating of a score, so it needs evidence. Anything that is
                // unknown must not lower the index.
                const value = weight * (likelihoods[i] ?? 1);

                totalWeight += weight;
                sum += value;

                if (jumps[i]) {
                    jumpWeight += weight;
                    jumpSum += value;
                }
            }
        }

        if (totalWeight === 0) {
            return 1;
        }

        // Objects that are close together can be aimed with one finger by anyone, so they do not tell how the player aims.
        // Counting them would let long streams hide jumps that were aimed with two hands.
        return jumpWeight >= this.minJumpShare * totalWeight
            ? jumpSum / jumpWeight
            : sum / totalWeight;
    }
}
