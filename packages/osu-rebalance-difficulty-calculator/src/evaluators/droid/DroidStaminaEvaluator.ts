import { Spinner } from "@rian8337/osu-base";
import { DroidDifficultyHitObject } from "../../preprocessing/DroidDifficultyHitObject";

/**
 * Evaluates the stamina difficulty of the current object.
 */
export abstract class DroidStaminaEvaluator {
    private static readonly nextDeltaInfluenceOnDoubletaps = 1;

    static evaluateDifficultyOf(
        current: DroidDifficultyHitObject,
        considerCheesability: boolean,
    ): number {
        if (current.object instanceof Spinner) {
            return 0;
        }

        const prev = current.previous(0);
        let deltaTime = current.strainTime;

        if (prev && considerCheesability) {
            // If the current and previous objects are a doubletappable double, then we want
            // to partially combine their delta times to treat it as a single press.
            const doubletapness = current.calculateDoubletapFeasibility(prev);

            deltaTime +=
                prev.strainTime *
                doubletapness *
                this.nextDeltaInfluenceOnDoubletaps;
        }

        return 1000 / deltaTime;
    }
}
