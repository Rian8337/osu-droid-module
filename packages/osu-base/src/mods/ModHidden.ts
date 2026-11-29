import { IBeatmap } from "../beatmap/IBeatmap";
import { HitObject } from "../beatmap/hitobjects/HitObject";
import { Slider } from "../beatmap/hitobjects/Slider";
import { IModApplicableToBeatmap } from "./IModApplicableToBeatmap";
import { IModApplicableToDroid } from "./IModApplicableToDroid";
import { IModApplicableToOsuStable } from "./IModApplicableToOsuStable";
import { Mod } from "./Mod";
import { ModApproachDifferent } from "./ModApproachDifferent";
import { ModFreezeFrame } from "./ModFreezeFrame";
import { ModTraceable } from "./ModTraceable";
import { BooleanModSetting } from "./settings/BooleanModSetting";
import { ModType } from "./ModType";

/**
 * Represents the Hidden mod.
 */
export class ModHidden
    extends Mod
    implements
        IModApplicableToDroid,
        IModApplicableToOsuStable,
        IModApplicableToBeatmap
{
    static readonly fadeInDurationMultiplier = 0.4;
    static readonly fadeOutDurationMultiplier = 0.3;

    override readonly acronym = "HD";
    override readonly name = "Hidden";

    readonly droidType = ModType.DifficultyIncrease;
    readonly osuType = ModType.DifficultyIncrease;

    readonly isDroidRelevant = true;

    readonly isOsuRelevant = true;
    readonly bitwise = 1 << 3;

    get droidRanked(): boolean {
        return this.usesDefaultSettings;
    }

    get osuRanked(): boolean {
        return this.usesDefaultSettings;
    }

    /**
     * Whether to only fade approach circles.
     *
     * The main object body will not fade when enabled.
     */
    readonly onlyFadeApproachCircles = new BooleanModSetting(
        "Only fade approach circles",
        "onlyFadeApproachCircles",
        "The main object body will not fade when enabled.",
        false,
    );

    override isCompatibleWith(other: Mod): boolean {
        return (
            !this.isInstanceOfAny(
                other,
                ModTraceable,
                ModApproachDifferent,
                ModFreezeFrame,
            ) && super.isCompatibleWith(other)
        );
    }

    applyToBeatmap(beatmap: IBeatmap): void {
        const applyFadeInAdjustment = (hitObject: HitObject) => {
            // Sliders keep their default fade-in time to match osu!stable.
            if (!(hitObject instanceof Slider)) {
                hitObject.timeFadeIn =
                    hitObject.timePreempt * ModHidden.fadeInDurationMultiplier;
            }

            if (hitObject instanceof Slider) {
                hitObject.nestedHitObjects.forEach(applyFadeInAdjustment);
            }
        };

        beatmap.hitObjects.objects.forEach(applyFadeInAdjustment);
    }

    override toString(): string {
        if (!this.onlyFadeApproachCircles.value) {
            return super.toString();
        }

        return `${super.toString()} (approach circles only)`;
    }
}
