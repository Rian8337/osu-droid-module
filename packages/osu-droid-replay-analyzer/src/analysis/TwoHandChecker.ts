import { DroidPlayableBeatmap } from "@rian8337/osu-base";
import { IExtendedDroidDifficultyAttributes } from "@rian8337/osu-difficulty-calculator";
import { ReplayData, ReplayVersions } from "@rian8337/osu-droid-replay";
import { IExtendedDroidDifficultyAttributes as IRebalanceExtendedDroidDifficultyAttributes } from "@rian8337/osu-rebalance-difficulty-calculator";
import { AimingTouchFinder } from "./AimingTouchFinder";
import { TwoHandIndexCalculator } from "./TwoHandIndexCalculator";
import { TwoHandLikelihoodCalculator } from "./TwoHandLikelihoodCalculator";
import { TwoHandInformation } from "./structures/TwoHandInformation";

/**
 * Utility to check how much of a replay was aimed with two hands.
 */
export class TwoHandChecker {
    // The check has three steps, each in its own class:
    //
    // 1. `AimingTouchFinder` finds the touch that was on each object when it was hit.
    // 2. `TwoHandLikelihoodCalculator` compares the touches of consecutive objects to find how likely it is that they
    //    came from different fingers. How two hands are recognized is explained there.
    // 3. `TwoHandIndexCalculator` weighs the likelihoods of the jumps by how difficult the objects are to aim.

    /**
     * The beatmap to analyze.
     */
    readonly beatmap: DroidPlayableBeatmap;

    /**
     * The difficulty attributes of the beatmap.
     */
    readonly attributes:
        | IExtendedDroidDifficultyAttributes
        | IRebalanceExtendedDroidDifficultyAttributes;

    /**
     * The data of the replay.
     */
    readonly data: ReplayData;

    /**
     * @param beatmap The beatmap to analyze, with the mods of the replay applied.
     * @param attributes The difficulty attributes of the beatmap. Only those of the rebalance difficulty calculator
     * have what is needed to measure the two-hand index.
     * @param data The data of the replay.
     */
    constructor(
        beatmap: DroidPlayableBeatmap,
        attributes:
            | IExtendedDroidDifficultyAttributes
            | IRebalanceExtendedDroidDifficultyAttributes,
        data: ReplayData,
    ) {
        this.beatmap = beatmap;
        this.attributes = attributes;
        this.data = data;
    }

    /**
     * Checks how much of the replay was aimed with two hands.
     */
    check(): TwoHandInformation {
        const { difficultAimSections } = this.attributes;

        if (!difficultAimSections || !this.canMatchObjects()) {
            return { twoHandIndex: 1, likelihoods: [] };
        }

        const touches = new AimingTouchFinder(this.beatmap, this.data).find();

        const likelihoodCalculator = new TwoHandLikelihoodCalculator(
            this.beatmap,
            touches,
        );

        const likelihoods = likelihoodCalculator.calculate();

        return {
            twoHandIndex: TwoHandIndexCalculator.calculate(
                difficultAimSections,
                likelihoods,
                likelihoods.map((_, i) => likelihoodCalculator.isJump(i)),
                likelihoods.map(
                    (likelihood, i) =>
                        likelihood === null &&
                        likelihoodCalculator.isTooEasyToMatter(i),
                ),
            ),
            likelihoods,
        };
    }

    /**
     * Determines whether the replay has a result for each object in the beatmap.
     */
    private canMatchObjects(): boolean {
        return (
            // Older replays do not store results per object.
            this.data.replayVersion >= ReplayVersions.oldestPlayable &&
            // The replay is of another version of the beatmap if this does not match.
            this.data.hitObjectData.length ===
                this.beatmap.hitObjects.objects.length
        );
    }
}
