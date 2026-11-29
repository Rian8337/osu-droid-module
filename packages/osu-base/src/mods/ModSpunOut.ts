import { IModApplicableToOsuStable } from "./IModApplicableToOsuStable";
import { Mod } from "./Mod";
import { ModType } from "./ModType";

/**
 * Represents the SpunOut mod.
 */
export class ModSpunOut extends Mod implements IModApplicableToOsuStable {
    override readonly acronym = "SO";
    override readonly name = "Spun Out";

    readonly osuType = ModType.Automation;

    readonly osuRanked = true;
    readonly bitwise = 1 << 12;

    readonly isOsuRelevant = true;
    readonly osuScoreMultiplier = 0.9;
}
