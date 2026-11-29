import { IModApplicableToDroid } from "./IModApplicableToDroid";
import { IModApplicableToOsuStable } from "./IModApplicableToOsuStable";
import { Mod } from "./Mod";
import { ModNoFail } from "./ModNoFail";
import { ModSuddenDeath } from "./ModSuddenDeath";
import { ModType } from "./ModType";

/**
 * Represents the Perfect mod.
 */
export class ModPerfect
    extends Mod
    implements IModApplicableToDroid, IModApplicableToOsuStable
{
    override readonly acronym = "PF";
    override readonly name = "Perfect";

    readonly droidType = ModType.DifficultyIncrease;
    readonly osuType = ModType.DifficultyIncrease;

    readonly droidRanked = true;
    readonly isDroidRelevant = true;

    readonly osuRanked = true;
    readonly isOsuRelevant = true;
    readonly bitwise = 1 << 14;

    override isCompatibleWith(other: Mod): boolean {
        return (
            !this.isInstanceOfAny(other, ModNoFail, ModSuddenDeath) &&
            super.isCompatibleWith(other)
        );
    }
}
