/**
 * A score that counts toward a player's totals.
 */
export interface PlayerTotalsScore {
    /**
     * The performance points of the score.
     */
    readonly pp: number;

    /**
     * The accuracy of the score, from 0 to 1.
     */
    readonly accuracy: number;
}

/**
 * A player's total performance points and overall accuracy.
 */
export interface PlayerTotals {
    /**
     * The total performance points.
     */
    readonly pp: number;

    /**
     * The overall accuracy, from 0 to 1.
     */
    readonly accuracy: number;
}

/**
 * Calculates a player's total performance points and overall accuracy from their best scores.
 *
 * Only the {@link PlayerTotalsCalculator.countedScores} best scores by performance points count. The score at
 * position `i` (from 0) is weighted by `0.95^i`.
 */
export abstract class PlayerTotalsCalculator {
    /**
     * The amount of best scores that count toward a player's totals.
     */
    static readonly countedScores = 100;

    /**
     * Gets the weight of a score at a position among a player's best scores.
     *
     * @param index The position of the score, from 0, when sorted by performance points in descending order.
     * @returns The weight of the score, or 0 if the score does not count.
     */
    static getWeight(index: number): number {
        return index < this.countedScores ? 0.95 ** index : 0;
    }

    /**
     * Calculates a player's totals from their scores.
     *
     * @param scores The player's scores, in any order. Scores with equal performance points keep their given order.
     * @returns The player's totals. The accuracy is 1 when there are no scores.
     */
    static calculate(scores: Iterable<PlayerTotalsScore>): PlayerTotals {
        const best = [...scores]
            .sort((a, b) => b.pp - a.pp)
            .slice(0, this.countedScores);

        let pp = 0;
        let accuracy = 0;
        let weight = 0;

        for (const [i, score] of best.entries()) {
            const scoreWeight = this.getWeight(i);

            pp += score.pp * scoreWeight;
            accuracy += score.accuracy * scoreWeight;
            weight += scoreWeight;
        }

        return { pp, accuracy: weight > 0 ? accuracy / weight : 1 };
    }
}
