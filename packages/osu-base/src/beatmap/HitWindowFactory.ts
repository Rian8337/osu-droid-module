import { DroidHitWindow } from "./DroidHitWindow";
import { HitWindow } from "./HitWindow";
import { PreciseDroidHitWindow } from "./PreciseDroidHitWindow";

/**
 * Creates {@link HitWindow}s.
 */
export abstract class HitWindowFactory {
    /**
     * Creates the osu!droid {@link HitWindow} for an overall difficulty.
     *
     * @param od The overall difficulty.
     * @param isPrecise Whether the Precise mod is active.
     * @returns The {@link HitWindow}.
     */
    static createDroid(od: number, isPrecise: boolean): HitWindow {
        return isPrecise
            ? new PreciseDroidHitWindow(od)
            : new DroidHitWindow(od);
    }
}
