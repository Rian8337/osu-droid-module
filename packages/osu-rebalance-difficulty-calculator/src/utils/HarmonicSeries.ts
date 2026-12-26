/**
 * [Harmonic series](https://en.wikipedia.org/wiki/Harmonic_series_(mathematics)) summation.
 */
export abstract class HarmonicSeries {
    /**
     * Sums difficulties from the highest to the lowest, with each subsequent one weighing less.
     *
     * Difficulties that are not positive are ignored.
     *
     * @param difficulties The difficulties to sum. This is not modified.
     * @param harmonicScale Scaling factor applied as `harmonicScale / (1 + index)` during weight
     * calculations. A higher value increases the influence of the highest difficulties.
     * @param decayExponent An exponent that controls the rate of which decay increases as the index
     * increases. Values closer to 1 decay faster, whilst lower values give more weight to lower
     * difficulties.
     * @returns The summation result, and the sum of weights calculated during summation.
     */
    static aggregate(
        difficulties: readonly number[],
        harmonicScale = 1,
        decayExponent = 0.9,
    ): { difficulty: number; weightSum: number } {
        let difficulty = 0;
        let weightSum = 0;
        let index = 0;

        // Difficulties of 0 are excluded before sorting to avoid worst-case time complexity (e.g. /b/2351871).
        for (const value of difficulties
            .filter((d) => d > 0)
            .sort((a, b) => b - a)) {
            const weight =
                (1 + harmonicScale / (1 + index)) /
                (Math.pow(index, decayExponent) +
                    1 +
                    harmonicScale / (1 + index));

            weightSum += weight;
            difficulty += value * weight;

            ++index;
        }

        return { difficulty, weightSum };
    }
}
