import { type Vector2, Utils } from "@rian8337/osu-base";
import { MovementType } from "../constants/MovementType";
import { CursorOccurrence } from "./CursorOccurrence";
import { CursorOccurrenceGroup } from "./CursorOccurrenceGroup";

/**
 * Contains information about a cursor instance.
 */
export interface CursorInformation {
    /**
     * The movement size of the cursor instance.
     */
    size: number;

    /**
     * The time during which this cursor instance is active in milliseconds.
     */
    time: number[];

    /**
     * The x coordinates of this cursor instance in osu!pixels.
     */
    x: number[];

    /**
     * The y coordinates of this cursor instance in osu!pixels.
     */
    y: number[];

    /**
     * The hit results of this cursor instance.
     */
    id: MovementType[];
}

/**
 * Represents a cursor instance in an osu!droid replay.
 *
 * Stores cursor movement data in the form of `CursorOccurrenceGroup`s.
 */
export class CursorData {
    /**
     * The occurrence groups of this cursor instance.
     */
    get occurrenceGroups(): readonly CursorOccurrenceGroup[] {
        return this._occurrenceGroups;
    }

    /**
     * The occurrence groups of this cursor instance. This is always the same array, so subclasses
     * can change it in place without invalidating anything that holds on to {@link occurrenceGroups}.
     */
    protected readonly _occurrenceGroups: CursorOccurrenceGroup[] = [];

    /**
     * The time at which the first occurrence of this cursor instance occurs.
     *
     * Will return `null` if there are no occurrences.
     */
    get earliestOccurrenceTime(): number | null {
        return this.occurrenceGroups.at(0)?.startTime ?? null;
    }

    /**
     * The time at which the latest occurrence of this cursor instance occurs.
     *
     * Will return `null` if there are no occurrences.
     */
    get latestOccurrenceTime(): number | null {
        return this.occurrenceGroups.at(-1)?.endTime ?? null;
    }

    /**
     * The amount of cursor occurrences of this cursor instance.
     */
    get totalOccurrences(): number {
        return this.occurrenceGroups.reduce((a, v) => {
            // Down cursor.
            ++a;

            // Move cursors.
            a += v.moves.length;

            if (v.up) {
                // Up cursor.
                ++a;
            }

            return a;
        }, 0);
    }

    /**
     * All cursor occurrences of this cursor instnace.
     *
     * This iterates all occurrence groups and as such should be used sparingly or stored locally.
     */
    get allOccurrences(): CursorOccurrence[] {
        return this.occurrenceGroups.flatMap((v) => v.allOccurrences);
    }

    /**
     * @param values The movements of the cursor instance. If omitted, the cursor starts with no
     * occurrence groups.
     */
    constructor(values?: CursorInformation) {
        if (values) {
            this.loadMovements(values);
        }
    }

    /**
     * Creates an occurrence group.
     *
     * This is called from the constructor, before a subclass's own fields are initialized, so an
     * override must not depend on them.
     *
     * @param down The down occurrence of the group.
     * @param moves The move occurrences of the group.
     * @param up The up occurrence of the group, if the press has been released.
     * @returns The group.
     */
    protected createGroup(
        down: CursorOccurrence,
        moves: CursorOccurrence[],
        up?: CursorOccurrence,
    ): CursorOccurrenceGroup {
        return new CursorOccurrenceGroup(down, moves, up);
    }

    /**
     * Groups the given movements into {@link occurrenceGroups}, after the groups already there.
     *
     * @param values The movements to load.
     */
    protected loadMovements(values: CursorInformation) {
        let downOccurrence: CursorOccurrence | null = null;
        let moveOccurrences: CursorOccurrence[] = [];

        for (let i = 0; i < values.size; ++i) {
            const occurrence = new CursorOccurrence(
                values.time[i],
                values.x[i],
                values.y[i],
                values.id[i],
            );

            switch (occurrence.id) {
                case MovementType.Down:
                    downOccurrence = occurrence;
                    moveOccurrences = [];
                    break;
                case MovementType.Move:
                    if (downOccurrence) {
                        moveOccurrences.push(occurrence);
                    }

                    break;
                case MovementType.Up:
                    if (downOccurrence) {
                        this._occurrenceGroups.push(
                            this.createGroup(
                                downOccurrence,
                                moveOccurrences,
                                occurrence,
                            ),
                        );

                        downOccurrence = null;
                    }
            }
        }

        if (downOccurrence) {
            this._occurrenceGroups.push(
                this.createGroup(downOccurrence, moveOccurrences),
            );
        }
    }

    /**
     * Finds the index of the last occurrence group whose down event is at or before the specified
     * time, or -1 if the cursor has not been pressed yet by then.
     *
     * @param time The time to check.
     * @returns The index of the last occurrence group whose down event is at or before the
     * specified time, or -1 if the cursor has not been pressed yet by then.
     */
    lastGroupIndexAt(time: number): number {
        const { index, found } = Utils.binarySearch(
            this.occurrenceGroups,
            (g) => g.startTime - time,
        );

        return found ? index : index - 1;
    }

    /**
     * Obtains the active occurrence group (the one that is currently pressed) at the specified time,
     * or `null` if the cursor isn't down at that time.
     *
     * @param time The time to check.
     * @returns The occurrence group active at the specified time, or `null` if there is none.
     */
    activeGroupAt(time: number): CursorOccurrenceGroup | null {
        const index = this.lastGroupIndexAt(time);

        if (index < 0) {
            return null;
        }

        const group = this.occurrenceGroups[index];

        return group.isActiveAt(time) ? group : null;
    }

    /**
     * Determines whether the cursor is pressed at the specified time. A cursor whose group
     * has no up event is considered held indefinitely.
     *
     * @param time The time to check.
     * @returns Whether the cursor is pressed at the specified time.
     */
    isDownAt(time: number): boolean {
        const index = this.lastGroupIndexAt(time);

        if (index < 0) {
            return false;
        }

        const group = this.occurrenceGroups[index];

        return group.up === undefined || time < group.up.time;
    }

    /**
     * Obtains the time of the cursor's most recent down event at or before the specified time.
     *
     * @param time The time to check.
     * @returns The time of the cursor's most recent down event at or before the specified time,
     * or `null` if there is no such event.
     */
    latestDownTimeAt(time: number): number | null {
        const index = this.lastGroupIndexAt(time);

        return index >= 0 ? this.occurrenceGroups[index].startTime : null;
    }

    /**
     * Obtains the position of the cursor's most recent non-up event at or before the specified
     * time.
     *
     * While pressed, the position is interpolated. After release, it freezes at the last recorded
     * movement.
     *
     * @param time The time to check.
     * @returns The position, or `null` if there is no such event.
     */
    nonUpPositionAt(time: number): Vector2 | null {
        const index = this.lastGroupIndexAt(time);

        if (index < 0) {
            return null;
        }

        const group = this.occurrenceGroups[index];

        return (
            group.positionAt(time) ??
            group.moves.at(-1)?.position ??
            group.down.position
        );
    }
}
