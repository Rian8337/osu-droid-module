import { ModFlashlight } from "../mods/ModFlashlight";
import { ModHidden } from "../mods/ModHidden";
import { ModMap } from "../mods/ModMap";
import { ScoreRank } from "../structures/ScoreRank";
import { AccuracyHitCounts } from "../utils/Accuracy";

/**
 * Calculates the rank of an osu!droid score.
 */
export abstract class DroidScoreRankCalculator {
    /**
     * Calculates the rank of an osu!droid score.
     *
     * @param hitCounts The hit counts of the score. An `Accuracy` can be passed directly.
     * @param mods The mods of the score.
     * @returns The rank of the score.
     */
    static calculate(
        hitCounts: Readonly<Required<AccuracyHitCounts>>,
        mods: ModMap,
    ): ScoreRank {
        const { n300, n100, n50, nmiss } = hitCounts;
        const isSilver = mods.has(ModHidden) || mods.has(ModFlashlight);

        if (n100 === 0 && n50 === 0 && nmiss === 0) {
            return isSilver ? "XH" : "X";
        }

        const total = n300 + n100 + n50 + nmiss;
        const n300Ratio = n300 / total;

        if (n300Ratio > 0.9 && nmiss === 0 && n50 / total < 0.01) {
            return isSilver ? "SH" : "S";
        }

        if ((n300Ratio > 0.8 && nmiss === 0) || n300Ratio > 0.9) {
            return "A";
        }

        if ((n300Ratio > 0.7 && nmiss === 0) || n300Ratio > 0.8) {
            return "B";
        }

        if (n300Ratio > 0.6) {
            return "C";
        }

        return "D";
    }
}
