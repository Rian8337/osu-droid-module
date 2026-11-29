import { IModApplicableToOsuStable } from "./IModApplicableToOsuStable";
import { Mod } from "./Mod";
import { ModType } from "./ModType";

/**
 * Represents the TouchDevice mod.
 */
export class ModTouchDevice extends Mod implements IModApplicableToOsuStable {
    override readonly acronym = "TD";
    override readonly name = "Touch Device";

    readonly osuType = ModType.System;

    readonly osuRanked = true;
    readonly bitwise = 1 << 2;

    readonly isOsuRelevant = true;
    readonly osuScoreMultiplier = 1;
}
