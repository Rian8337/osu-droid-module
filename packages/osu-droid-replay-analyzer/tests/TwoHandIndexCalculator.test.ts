import { describe, expect, test } from "vitest";
import { TwoHandIndexCalculator } from "../src/analysis/TwoHandIndexCalculator";

describe("Test weighing likelihoods into a two-hand index", () => {
    const createSection = (
        firstObjectIndex: number,
        lastObjectIndex: number,
        sumStrain: number,
    ) => ({ firstObjectIndex, lastObjectIndex, sumStrain });

    test("Difficult sections weigh more", () => {
        expect(
            TwoHandIndexCalculator.calculate(
                [createSection(1, 1, 0.75), createSection(3, 3, 0.25)],
                [null, 1, 0, 0],
            ),
        ).toBeCloseTo(0.75);
    });

    test("The weight of a section is spread evenly over its objects", () => {
        expect(
            TwoHandIndexCalculator.calculate(
                [createSection(0, 3, 1)],
                [1, 0, 0, 1],
            ),
        ).toBeCloseTo(0.5);

        // Both sections weigh the same, although one has more objects.
        expect(
            TwoHandIndexCalculator.calculate(
                [createSection(0, 3, 1), createSection(4, 4, 1)],
                [1, 1, 1, 1, 0],
            ),
        ).toBeCloseTo(0.5);
    });

    test("Objects outside of sections are ignored", () => {
        expect(
            TwoHandIndexCalculator.calculate(
                [createSection(0, 1, 1)],
                [0, 0, 1, 1],
            ),
        ).toBe(0);
    });

    test("Unknown objects are left out", () => {
        expect(
            TwoHandIndexCalculator.calculate(
                [createSection(0, 9, 10)],
                [null, ...new Array<number>(9).fill(0)],
            ),
        ).toBe(0);
    });

    test("The index is 1 when it could not be measured", () => {
        // Barely any of the weight is known.
        expect(
            TwoHandIndexCalculator.calculate(
                [createSection(0, 9, 10)],
                [...new Array<null>(9).fill(null), 0],
            ),
        ).toBe(1);

        expect(
            TwoHandIndexCalculator.calculate(
                [createSection(0, 1, 1)],
                [null, null],
            ),
        ).toBe(1);

        expect(TwoHandIndexCalculator.calculate([], [0, 0])).toBe(1);
    });
});
