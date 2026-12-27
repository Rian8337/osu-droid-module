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

    test("Unknown objects count as two hands", () => {
        expect(
            TwoHandIndexCalculator.calculate(
                [createSection(0, 3, 4)],
                [null, 0, 0, 0],
            ),
        ).toBeCloseTo(0.25);

        expect(
            TwoHandIndexCalculator.calculate(
                [createSection(0, 1, 1)],
                [null, null],
            ),
        ).toBe(1);
    });

    test("The index is 1 when the sections are of another beatmap", () => {
        expect(
            TwoHandIndexCalculator.calculate(
                [createSection(0, 8, 9)],
                new Array<number>(6).fill(0),
            ),
        ).toBe(1);
    });

    test("The index is 1 without sections", () => {
        expect(TwoHandIndexCalculator.calculate([], [0, 0])).toBe(1);
    });
});
