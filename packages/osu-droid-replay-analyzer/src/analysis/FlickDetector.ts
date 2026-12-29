import {
    DroidPlayableBeatmap,
    ModHardRock,
    PlaceableHitObject,
} from "@rian8337/osu-base";
import { CursorPositionUtils } from "../utils/CursorPositionUtils";
import { AimingTouch } from "./structures/AimingTouch";

/**
 * Detects flicks: movements of a finger toward the next object just before it is lifted.
 */
export class FlickDetector {
    // One finger that aims both objects has to travel to the next one itself, and starts to do so before it fully leaves
    // the screen. A finger that is about to be replaced by another one has no reason to go there.

    /**
     * The time before the last movement of a touch in which a flick is looked for, in milliseconds.
     */
    static readonly window = 40;

    // Relative to the radius of the object. This only has to be large enough to ignore the small movements of a finger
    // that is pressed on the screen.
    private static readonly minDistance = 0.3;

    // How far the movement can be off the direction of the next object, in radians. Fingers also slide in other
    // directions, for example when a hand relaxes, and a long slide to the side is no sign of going to the next object.
    private static readonly maxAngle = Math.PI / 6;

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

        if (movement.length <= FlickDetector.minDistance * previous.radius) {
            return false;
        }

        const direction = current.stackedPosition.subtract(
            previous.stackedEndPosition,
        );

        return (
            movement.dot(direction) >=
            Math.cos(FlickDetector.maxAngle) *
                movement.length *
                direction.length
        );
    }
}
