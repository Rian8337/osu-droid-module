import { ModPrecise } from "../mods/ModPrecise";
import { HitWindow } from "./HitWindow";
import { HitWindowFactory } from "./HitWindowFactory";
import { PlayableBeatmap } from "./PlayableBeatmap";

/**
 * Represents a `PlayableBeatmap` for osu!droid.
 */
export class DroidPlayableBeatmap extends PlayableBeatmap {
    protected override createHitWindow(): HitWindow {
        return HitWindowFactory.createDroid(
            this.difficulty.od,
            this.mods.has(ModPrecise),
        );
    }
}
