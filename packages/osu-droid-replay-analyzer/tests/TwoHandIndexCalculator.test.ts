import { describe, expect, test } from "vitest";
import { TwoHandIndexCalculator } from "../src/analysis/TwoHandIndexCalculator";

describe("Test weighing likelihoods into a two-hand index", () => {
    const createSection = (
        firstObjectIndex: number,
        lastObjectIndex: number,
        sumStrain: number,
    ) => ({ firstObjectIndex, lastObjectIndex, sumStrain });

    const calculate = (
        sections: Parameters<typeof TwoHandIndexCalculator.calculate>[0],
        likelihoods: readonly (number | null)[],
        jumps = likelihoods.map(() => true),
        ignored = likelihoods.map(() => false),
    ) =>
        TwoHandIndexCalculator.calculate(sections, likelihoods, jumps, ignored);

    test("Difficult sections weigh more", () => {
        expect(
            calculate(
                [createSection(1, 1, 0.75), createSection(3, 3, 0.25)],
                [null, 1, 0, 0],
            ),
        ).toBeCloseTo(0.75);
    });

    test("The weight of a section is spread evenly over its objects", () => {
        expect(calculate([createSection(0, 3, 1)], [1, 0, 0, 1])).toBeCloseTo(
            0.5,
        );

        // Both sections weigh the same, although one has more objects.
        expect(
            calculate(
                [createSection(0, 3, 1), createSection(4, 4, 1)],
                [1, 1, 1, 1, 0],
            ),
        ).toBeCloseTo(0.5);
    });

    test("Objects outside of sections are ignored", () => {
        expect(calculate([createSection(0, 1, 1)], [0, 0, 1, 1])).toBe(0);
    });

    test("Unknown objects count as two hands", () => {
        expect(
            calculate([createSection(0, 3, 4)], [null, 0, 0, 0]),
        ).toBeCloseTo(0.25);

        expect(calculate([createSection(0, 1, 1)], [null, null])).toBe(1);
    });

    test("Ignored objects have no effect", () => {
        const sections = [createSection(0, 3, 4)];
        const jumps = [true, true, true, true];

        // Neither as two hands nor as one hand.
        expect(
            calculate(sections, [null, 1, 0, 0], jumps, [
                true,
                false,
                false,
                false,
            ]),
        ).toBeCloseTo(1 / 3);

        expect(
            calculate(sections, [null, null, null, 1], jumps, [
                true,
                true,
                true,
                false,
            ]),
        ).toBe(1);
    });

    test("Ignored objects have no effect when there are hardly any jumps", () => {
        expect(
            calculate(
                [createSection(0, 3, 4)],
                [null, 0, 0, 0],
                [true, false, false, false],
                [true, false, false, false],
            ),
        ).toBe(0);
    });

    test("The index is 1 when every object is ignored", () => {
        expect(
            calculate(
                [createSection(0, 1, 2)],
                [null, null],
                [true, true],
                [true, true],
            ),
        ).toBe(1);
    });

    test("The index is 1 when the sections are of another beatmap", () => {
        expect(
            calculate([createSection(0, 8, 9)], new Array<number>(6).fill(0)),
        ).toBe(1);
    });

    test("The index is 1 without sections", () => {
        expect(calculate([], [0, 0])).toBe(1);
    });

    test("Objects that are not jumps do not hide jumps with two hands", () => {
        expect(
            calculate(
                [createSection(0, 9, 10)],
                [1, 1, 0, 0, 0, 0, 0, 0, 0, 0],
                [true, true, ...new Array<boolean>(8).fill(false)],
            ),
        ).toBe(1);
    });

    test("All objects count when there are hardly any jumps", () => {
        const count = 100;
        const likelihoods = Array.from({ length: count }, (_, i) =>
            i === 0 ? 1 : 0,
        );

        expect(
            calculate(
                [createSection(0, count - 1, count)],
                likelihoods,
                likelihoods.map((_, i) => i === 0),
            ),
        ).toBeCloseTo(0.01);

        expect(
            calculate(
                [createSection(0, count - 1, count)],
                likelihoods,
                likelihoods.map(() => false),
            ),
        ).toBeCloseTo(0.01);
    });
});
