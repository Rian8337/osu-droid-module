import {
    DroidPlayableBeatmap,
    ModHardRock,
    PlaceableHitObject,
} from "@rian8337/osu-base";
import { CursorPositionUtils } from "../utils/CursorPositionUtils";
import { AimingTouch } from "./structures/AimingTouch";

/**
 * Detects flicks: movements of a finger toward the next object while it is being lifted.
 */
export class FlickDetector {
    // A flick is evidence that one finger aims both objects. A finger has to travel to the next object itself, so it
    // often already moves toward it while lifting. A finger that is about to be replaced by another one has no reason
    // to: in replays where two fingers clearly alternate, the movement before lifting is unrelated to where the
    // next object is.
    //
    // The opposite does not hold. Some players who aim with one finger rarely flick, so its absence says nothing.

    /**
     * The time before the last movement of a touch in which a flick is looked for, in milliseconds.
     */
    static readonly window = 40;

    // Relative to the radius of the object. This only has to be large enough to ignore the small movements of a finger
    // that is pressed on the screen.
    private static readonly minDistance = 0.3;

    private readonly isHardRock: boolean;

    /**
     * @param beatmap The beatmap that was played, with the mods of the replay applied.
     */
    constructor(private readonly beatmap: DroidPlayableBeatmap) {
        this.isHardRock = beatmap.mods.has(ModHardRock);
    }

    /**
     * Determines whether a touch flicked toward the next object.
     *
     * @param previous The object that the touch aimed.
     * @param current The object after it.
     * @param touch The touch.
     * @returns Whether the touch flicked toward the next object.
     */
    isFlick(
        previous: PlaceableHitObject,
        current: PlaceableHitObject,
        touch: AimingTouch,
    ): boolean {
        const { down, moves } = touch.group;

        // The event of lifting a finger has no position, so the last known position is that of the last movement.
        // This is read directly instead of by time, as the last movement can have the same time as the lift, at
        // which point the touch no longer has a position.
        const last = moves.at(-1) ?? down;

        // Replay times run faster than real time with speed-changing mods, but fingers do not.
        const startTime = Math.max(
            down.time,
            last.time - FlickDetector.window * this.beatmap.speedMultiplier,
        );

        const startPosition =
            touch.group.positionAt(startTime) ?? down.position;

        const movement = CursorPositionUtils.toPlayfield(
            last.position,
            this.isHardRock,
        ).subtract(
            CursorPositionUtils.toPlayfield(startPosition, this.isHardRock),
        );

        const direction = current.stackedPosition.subtract(
            previous.stackedEndPosition,
        );

        if (direction.length === 0) {
            return false;
        }

        // Only count the part of the movement that is in the direction of the next object.
        const distance = movement.dot(direction) / direction.length;

        return distance > FlickDetector.minDistance * previous.radius;
    }
}
