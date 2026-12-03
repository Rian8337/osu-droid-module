import { describe, expect, test } from "vitest";
import { ScoreRank, ScoreRankUtil } from "../../src";

// Best to worst.
const ranks: ScoreRank[] = ["XH", "X", "SH", "S", "A", "B", "C", "D"];

describe("Test score rank set", () => {
    test("Contains every rank from best to worst", () => {
        expect([...ScoreRankUtil.ranks]).toEqual(ranks);
    });

    test("Is in the same order as the rank values", () => {
        const values = [...ScoreRankUtil.ranks].map((rank) =>
            ScoreRankUtil.getValue(rank),
        );

        expect(values).toEqual([...values].sort((a, b) => b - a));
    });
});

describe("Test score rank guard", () => {
    test.each(ranks)("Accepts %s", (rank) => {
        expect(ScoreRankUtil.isRank(rank)).toBe(true);
    });

    test.each(["SS", "xh", "s ", "", "E"])("Rejects the string %j", (value) => {
        expect(ScoreRankUtil.isRank(value)).toBe(false);
    });

    test.each([undefined, null, 1, {}, ["S"], Symbol("S")])(
        "Rejects the non-string %s",
        (value) => {
            expect(ScoreRankUtil.isRank(value)).toBe(false);
        },
    );

    test("Narrows an unknown value", () => {
        const value: unknown = "XH";

        if (ScoreRankUtil.isRank(value)) {
            expect(ScoreRankUtil.getValue(value)).toBe(8);
        } else {
            expect.unreachable();
        }
    });
});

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
