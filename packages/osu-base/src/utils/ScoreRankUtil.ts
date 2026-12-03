import { ScoreRank } from "../structures/ScoreRank";
import { pure } from "./pure";

/**
 * Utilities for {@link ScoreRank}s.
 */
export abstract class ScoreRankUtil {
    /**
     * All {@link ScoreRank}s, from the best (XH) to the worst (D).
     */
    static readonly ranks: ReadonlySet<ScoreRank> = pure(
        () => new Set<ScoreRank>(["XH", "X", "SH", "S", "A", "B", "C", "D"]),
    );

    /**
     * Checks whether a value is a {@link ScoreRank}.
     *
     * @param value The value to check.
     * @returns Whether the value is a rank. This is `false` for anything that is not a string, and for strings that
     * are not a rank, including different casings and names such as `"SS"`.
     */
    static isRank(value: unknown): value is ScoreRank {
        return typeof value === "string" && this.ranks.has(value as ScoreRank);
    }

    /**
     * Gets the value of a rank, where a better rank has a higher value: from 1 for D to 8 for XH.
     *
     * The order is XH, X, SH, S, A, B, C, D, so a silver rank is below the next rank up.
     *
     * @param rank The rank.
     * @returns The value of the rank.
     */
    static getValue(rank: ScoreRank): number {
        switch (rank) {
            case "XH":
                return 8;

            case "X":
                return 7;

            case "SH":
                return 6;

            case "S":
                return 5;

            case "A":
                return 4;

            case "B":
                return 3;

            case "C":
                return 2;

            case "D":
                return 1;
        }
    }

    /**
     * Compares two ranks.
     *
     * Sorting with `(a, b) => ScoreRankUtil.compare(a, b)` puts ranks in order from worst to best.
     *
     * @param a The first rank.
     * @param b The second rank.
     * @returns A positive number if `a` is better than `b`, a negative number if it is worse, or 0 if they are the
     * same.
     */
    static compare(a: ScoreRank, b: ScoreRank): number {
        return this.getValue(a) - this.getValue(b);
    }
}
