import { IModApplicableToOsu } from "./IModApplicableToOsu";
import { Mod } from "./Mod";
import { ModFlashlight } from "./ModFlashlight";
import { ModType } from "./ModType";

/**
 * Represents the Blinds mod.
 */
export class ModBlinds extends Mod implements IModApplicableToOsu {
    override readonly acronym = "BL";
    override readonly name = "Blinds";

    readonly osuType = ModType.DifficultyIncrease;

    readonly osuRanked = true;
    readonly isOsuRelevant = true;
    readonly osuScoreMultiplier = 1.12;

    override isCompatibleWith(other: Mod): boolean {
        return (
            !this.isInstanceOfAny(other, ModFlashlight) &&
            super.isCompatibleWith(other)
        );
    }
}
