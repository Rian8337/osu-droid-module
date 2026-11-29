import { describe, expect, test } from "vitest";
import { ScoreRank, ScoreRankUtil } from "../../src";

// Best to worst.
const ranks: ScoreRank[] = ["XH", "X", "SH", "S", "A", "B", "C", "D"];

describe("Test score rank values", () => {
    test("Go from 1 for D to 8 for XH", () => {
        expect(ranks.map((rank) => ScoreRankUtil.getValue(rank))).toEqual([
            8, 7, 6, 5, 4, 3, 2, 1,
        ]);
    });

    test("X is above SH", () => {
        expect(ScoreRankUtil.getValue("X")).toBeGreaterThan(
            ScoreRankUtil.getValue("SH"),
        );
    });
});

describe("Test score rank comparison", () => {
    test("Is positive when the first rank is better", () => {
        expect(ScoreRankUtil.compare("X", "SH")).toBeGreaterThan(0);
    });

    test("Is negative when the first rank is worse", () => {
        expect(ScoreRankUtil.compare("SH", "X")).toBeLessThan(0);
    });

    test("Is 0 for the same rank", () => {
        expect(ScoreRankUtil.compare("A", "A")).toBe(0);
    });

    test("Sorts ranks from worst to best", () => {
        expect([...ranks].sort((a, b) => ScoreRankUtil.compare(a, b))).toEqual(
            [...ranks].reverse(),
        );
    });
});
