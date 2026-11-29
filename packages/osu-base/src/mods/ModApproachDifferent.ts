import { Easing } from "../constants/Easing";
import { IModApplicableToDroid } from "./IModApplicableToDroid";
import { IModApplicableToOsu } from "./IModApplicableToOsu";
import { Mod } from "./Mod";
import { ModFreezeFrame } from "./ModFreezeFrame";
import { ModHidden } from "./ModHidden";
import { DecimalModSetting } from "./settings/DecimalModSetting";
import { EnumModSetting } from "./settings/EnumModSetting";
import { ModType } from "./ModType";

/**
 * Represents the Approach Different mod.
 */
export class ModApproachDifferent
    extends Mod
    implements IModApplicableToDroid, IModApplicableToOsu
{
    override readonly name = "Approach Different";
    override readonly acronym = "AD";

    readonly droidType = ModType.Fun;
    readonly osuType = ModType.Fun;

    readonly droidRanked = false;
    readonly isDroidRelevant = true;

    readonly osuRanked = false;
    readonly isOsuRelevant = true;

    /**
     * The initial size of the approach circle, relative to hit circles.
     */
    readonly scale = new DecimalModSetting(
        "Initial size",
        "scale",
        "The initial size of the approach circle, relative to hit circles.",
        3,
        1.5,
        10,
        0.1,
        1,
    );

    /**
     * The animation style of the approach circles.
     */
    readonly style = new EnumModSetting<AnimationStyle>(
        "Style",
        "style",
        "The animation style of the approach circles.",
        AnimationStyle.Gravity,
        [
            AnimationStyle.Linear,
            AnimationStyle.Gravity,
            AnimationStyle.InOut1,
            AnimationStyle.InOut2,
            AnimationStyle.Accelerate1,
            AnimationStyle.Accelerate2,
            AnimationStyle.Accelerate3,
            AnimationStyle.Decelerate1,
            AnimationStyle.Decelerate2,
            AnimationStyle.Decelerate3,
            AnimationStyle.BounceIn,
            AnimationStyle.BounceOut,
            AnimationStyle.BounceInOut,
        ],
        (v) => AnimationStyle[v],
    );

    /**
     * The {@link Easing} to apply to the approach circle animation.
     */
    get easing(): Easing {
        switch (this.style.value) {
            case AnimationStyle.Linear:
                return Easing.None;

            case AnimationStyle.Gravity:
                return Easing.InBack;

            case AnimationStyle.InOut1:
                return Easing.InOutCubic;

            case AnimationStyle.InOut2:
                return Easing.InOutQuint;

            case AnimationStyle.Accelerate1:
                return Easing.In;

            case AnimationStyle.Accelerate2:
                return Easing.InCubic;

            case AnimationStyle.Accelerate3:
                return Easing.InQuint;

            case AnimationStyle.Decelerate1:
                return Easing.Out;

            case AnimationStyle.Decelerate2:
                return Easing.OutCubic;

            case AnimationStyle.Decelerate3:
                return Easing.OutQuint;

            case AnimationStyle.BounceIn:
                return Easing.InBounce;

            case AnimationStyle.BounceOut:
                return Easing.OutBounce;

            case AnimationStyle.BounceInOut:
                return Easing.InOutBounce;
        }
    }

    override isCompatibleWith(other: Mod): boolean {
        return (
            !this.isInstanceOfAny(other, ModHidden, ModFreezeFrame) &&
            super.isCompatibleWith(other)
        );
    }
}

export enum AnimationStyle {
    Linear,
    Gravity,
    InOut1,
    InOut2,
    Accelerate1,
    Accelerate2,
    Accelerate3,
    Decelerate1,
    Decelerate2,
    Decelerate3,
    BounceIn,
    BounceOut,
    BounceInOut,
}
