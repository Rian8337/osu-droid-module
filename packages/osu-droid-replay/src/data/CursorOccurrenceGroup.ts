import { MovementType } from "../constants/MovementType";
import { CursorOccurrence } from "./CursorOccurrence";

/**
 * Represents a group of cursor occurrences representing a cursor instance's
 * movement when a player places their finger on the screen.
 */
export class CursorOccurrenceGroup {
    /**
     * The cursor occurrence of movement type `movementType.DOWN`.
     */
    get down(): CursorOccurrence {
        return this._down;
    }

    /**
     * The cursor occurrence of movement type `movementType.DOWN`.
     */
    set down(value: CursorOccurrence) {
        if (value.id !== MovementType.Down) {
            throw new TypeError(
                "Attempting to set the down cursor occurrence to one with different movement type.",
            );
        }

        this._down = value;
    }

    /**
     * The cursor occurrences of movement type `movementType.MOVE`.
     */
    get moves(): readonly CursorOccurrence[] {
        return this._moves;
    }

    /**
     * The cursor occurrence of movement type `movementType.UP`.
     *
     * May not exist, such as when the player holds their cursor until the end of a beatmap.
     */
    get up(): CursorOccurrence | undefined {
        return this._up;
    }

    /**
     * The cursor occurrence of movement type `movementType.UP`.
     *
     * May not exist, such as when the player holds their cursor until the end of a beatmap.
     */
    set up(value: CursorOccurrence | undefined) {
        if (value && value.id !== MovementType.Up) {
            throw new TypeError(
                "Attempting to set the up cursor occurrence to one with different movement type.",
            );
        }

        this._up = value;
    }

    /**
     * The time at which this cursor occurrence group starts.
     */
    get startTime(): number {
        return this._down.time;
    }

    /**
     * The time at which this cursor occurrence group ends.
     */
    get endTime(): number {
        return this._up?.time ?? this._moves.at(-1)?.time ?? this._down.time;
    }

    /**
     * The duration this cursor occurrence group is active for.
     */
    get duration(): number {
        return this.endTime - this.startTime;
    }

    /**
     * All cursor occurrences in this group.
     *
     * This iterates all occurrences and as such should be used sparingly or stored locally.
     */
    get allOccurrences(): CursorOccurrence[] {
        const cursors: CursorOccurrence[] = [this._down, ...this._moves];

        if (this._up) {
            cursors.push(this._up);
        }

        return cursors;
    }

    /**
     * The cursor occurrence of movement type `movementType.DOWN`.
     */
    private _down: CursorOccurrence;

    /**
     * The cursor occurrences of movement type `movementType.MOVE`.
     */
    private _moves: CursorOccurrence[];

    /**
     * The cursor occurrence of movement type `movementType.UP`.
     *
     * May not exist, such as when the player holds their cursor until the end of a beatmap.
     */
    private _up?: CursorOccurrence;

    constructor(
        down: CursorOccurrence,
        moves: CursorOccurrence[],
        up?: CursorOccurrence,
    ) {
        this._down = down;
        this._moves = moves;

        // Re-set down cursor occurrence for checking.
        this.down = down;
        this.up = up;
    }

    /**
     * Determines whether this cursor occurrence group is active at the specified time.
     *
     * @param time The time.
     * @returns Whether this cursor occurrence group is active at the specified time.
     */
    isActiveAt(time: number): boolean {
        return time >= this.startTime && time <= this.endTime;
    }

    /**
     * Finds the cursor occurrence that is active at a given time, that is, the last occurrence at
     * or before it. When several occurrences share that time, the latest one is returned.
     *
     * @param time The time.
     * @returns The cursor occurrence at the given time, `null` if this group is not active then.
     */
    cursorAt(time: number): CursorOccurrence | null {
        if (!this.isActiveAt(time)) {
            return null;
        }

        if (this._up?.time === time) {
            return this._up;
        }

        // Find the first move after the given time; the one before it is the last move at or
        // before it, or none if the cursor has not moved yet.
        let l = 0;
        let r = this._moves.length - 1;

        while (l <= r) {
            const pivot = l + ((r - l) >> 1);

            if (this._moves[pivot].time <= time) {
                l = pivot + 1;
            } else {
                r = pivot - 1;
            }
        }

        return l > 0 ? this._moves[l - 1] : this._down;
    }

    /**
     * Returns a string representation of this `CursorOccurrenceGroup`.
     */
    toString(): string {
        return `Down: ${this.down.time.toString()}ms (${this.down.position.x.toFixed(2)}, ${this.down.position.y.toFixed(2)}) | Moves: ${this.moves.length.toString()} | Up: ${
            this.up ? `${this.up.time.toString()}ms` : "N/A"
        }`;
    }
}
