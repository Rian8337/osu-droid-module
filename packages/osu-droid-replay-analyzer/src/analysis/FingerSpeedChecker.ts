import { DroidPlayableBeatmap } from "@rian8337/osu-base";
import { AimingTouch } from "./structures/AimingTouch";

/**
 * Checks whether one finger could have moved from one touch to the next.
 */
export class FingerSpeedChecker {
    // A finger that lifts has to travel to where it presses next, and that takes time. When a second finger is already
    // waiting there, the next press can come at any moment, even before the first finger is lifted. Unlike the index of
    // a touch, players cannot hide this by not letting their fingers touch the screen together.
    //
    // The opposite does not hold. When there is plenty of time, two fingers can look like one.

    /**
     * The least time a finger needs to press the screen again after it was lifted, in milliseconds of real time.
     */
    static readonly minLiftTime = 10;

    /**
     * The highest speed at which a finger can travel above the screen, in osu!pixels per millisecond of real time.
     */
    // Above what players who aim with one finger reach, so that a fast one is not mistaken for two.
    static readonly maxSpeed = 8;

    /**
     * @param beatmap The beatmap that was played, with the mods of the replay applied.
     */
    constructor(private readonly beatmap: DroidPlayableBeatmap) {}

    /**
     * Determines whether one finger would have had to move too fast to make two touches.
     *
     * @param previous The first touch.
     * @param current The second touch.
     * @returns Whether it would have been too fast, or `null` if the first touch was never lifted.
     */
    isTooFast(previous: AimingTouch, current: AimingTouch): boolean | null {
        const { down, moves, up } = previous.group;

        if (!up) {
            return null;
        }

        // Replay times run faster than real time with speed-changing mods, but fingers do not.
        const duration =
            (current.group.startTime - up.time) / this.beatmap.speedMultiplier;

        if (duration <= FingerSpeedChecker.minLiftTime) {
            return true;
        }

        // The event of lifting a finger has no position, so the last known position is that of the last movement.
        const liftPosition = (moves.at(-1) ?? down).position;

        const distance = liftPosition.getDistance(current.group.down.position);

        return distance / duration > FingerSpeedChecker.maxSpeed;
    }
}
