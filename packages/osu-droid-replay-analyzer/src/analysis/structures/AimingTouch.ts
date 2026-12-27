import { CursorOccurrenceGroup } from "@rian8337/osu-droid-replay";

/**
 * A touch that was used to aim an object.
 */
export interface AimingTouch {
    /**
     * The index of the cursor that made the touch.
     */
    readonly cursorIndex: number;

    /**
     * The movements of the touch.
     */
    readonly group: CursorOccurrenceGroup;
}
