import { describe, expect, test } from "vitest";
import { PlayerTotalsCalculator } from "../src/PlayerTotalsCalculator";

describe("Test weights", () => {
    test("Decrease by 5% per position", () => {
        expect(PlayerTotalsCalculator.getWeight(0)).toBe(1);
        expect(PlayerTotalsCalculator.getWeight(1)).toBeCloseTo(0.95);
        expect(PlayerTotalsCalculator.getWeight(99)).toBeCloseTo(0.95 ** 99);
    });

    test("Are 0 past the counted scores", () => {
        expect(PlayerTotalsCalculator.countedScores).toBe(100);
        expect(PlayerTotalsCalculator.getWeight(100)).toBe(0);
    });
});

describe("Test player totals calculation", () => {
    test("No scores", () => {
        expect(PlayerTotalsCalculator.calculate([])).toEqual({
            pp: 0,
            accuracy: 1,
        });
    });

    test("Weights scores by position", () => {
        const totals = PlayerTotalsCalculator.calculate([
            { pp: 100, accuracy: 1 },
            { pp: 50, accuracy: 0.5 },
        ]);

        expect(totals.pp).toBeCloseTo(100 + 50 * 0.95);
        expect(totals.accuracy).toBeCloseTo((1 + 0.5 * 0.95) / (1 + 0.95));
    });

    test("Sorts scores by pp", () => {
        const totals = PlayerTotalsCalculator.calculate([
            { pp: 50, accuracy: 0.5 },
            { pp: 100, accuracy: 1 },
        ]);

        expect(totals.pp).toBeCloseTo(100 + 50 * 0.95);
        expect(totals.accuracy).toBeCloseTo((1 + 0.5 * 0.95) / (1 + 0.95));
    });

    test("Only counts the best 100 scores", () => {
        const scores = Array.from({ length: 100 }, () => ({
            pp: 100,
            accuracy: 1,
        }));

        const best100 = PlayerTotalsCalculator.calculate(scores);
        const with101st = PlayerTotalsCalculator.calculate([
            ...scores,
            { pp: 1, accuracy: 0 },
        ]);

        expect(with101st).toEqual(best100);
    });

    test("Does not modify the given scores", () => {
        const scores = [
            { pp: 50, accuracy: 0.5 },
            { pp: 100, accuracy: 1 },
        ];

        PlayerTotalsCalculator.calculate(scores);

        expect(scores[0].pp).toBe(50);
    });

    test("Accepts any iterable", () => {
        const scores = new Map([
            ["a", { pp: 100, accuracy: 1 }],
            ["b", { pp: 50, accuracy: 0.5 }],
        ]);

        expect(
            PlayerTotalsCalculator.calculate(scores.values()).pp,
        ).toBeCloseTo(100 + 50 * 0.95);
    });
});
