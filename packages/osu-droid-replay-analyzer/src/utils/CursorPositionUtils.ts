import { Playfield, Vector2 } from "@rian8337/osu-base";

/**
 * Utilities for the positions of cursors in a replay.
 */
export abstract class CursorPositionUtils {
    /**
     * Converts a recorded cursor position to the position it was at in the playfield.
     *
     * @param position The recorded position.
     * @param isHardRock Whether the replay uses the Hard Rock mod.
     * @returns The position in the playfield.
     */
    static toPlayfield(position: Vector2, isHardRock: boolean): Vector2 {
        // Hard Rock flips objects vertically, but replays store cursor positions as if it did not.
        return isHardRock
            ? new Vector2(position.x, Playfield.baseSize.y - position.y)
            : position;
    }
}
