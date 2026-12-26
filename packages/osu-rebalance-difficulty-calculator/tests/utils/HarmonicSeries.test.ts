import { describe, expect, test } from "vitest";
import { HarmonicSeries } from "../../src/utils/HarmonicSeries";

describe("Test harmonic series aggregation", () => {
    test("Empty list", () => {
        expect(HarmonicSeries.aggregate([])).toEqual({
            difficulty: 0,
            weightSum: 0,
        });
    });

    test("Weighs difficulties in descending order, ignoring non-positive ones", () => {
        const difficulties = [1, 0, 3, -1, 2];
        const { difficulty, weightSum } =
            HarmonicSeries.aggregate(difficulties);

        // With the default scale and exponent, the weights are 1, 0.6 and 4 / 3 / (2^0.9 + 4 / 3).
        const thirdWeight = 4 / 3 / (Math.pow(2, 0.9) + 4 / 3);

        expect(difficulty).toBeCloseTo(3 + 2 * 0.6 + thirdWeight, 10);
        expect(weightSum).toBeCloseTo(1.6 + thirdWeight, 10);
        expect(difficulties).toEqual([1, 0, 3, -1, 2]);
    });

    test("Applies the harmonic scale and decay exponent", () => {
        const { difficulty, weightSum } = HarmonicSeries.aggregate(
            [2, 2],
            20,
            0.5,
        );

        // The second weight is (1 + 20 / 2) / (1^0.5 + 1 + 20 / 2).
        expect(difficulty).toBeCloseTo(2 + 2 * (11 / 12), 10);
        expect(weightSum).toBeCloseTo(1 + 11 / 12, 10);
    });
});
