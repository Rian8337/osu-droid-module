import { MovementType } from "../constants/MovementType";
import { CursorData, type CursorInformation } from "./CursorData";
import { CursorOccurrence } from "./CursorOccurrence";
import { CursorOccurrenceGroup } from "./CursorOccurrenceGroup";
import { WritableCursorOccurrenceGroup } from "./WritableCursorOccurrenceGroup";

/**
 * A {@link CursorData} that can be written to, for building a cursor instance incrementally from a live
 * stream of {@link CursorOccurrence}s.
 *
 * Its occurrence groups are {@link WritableCursorOccurrenceGroup}s, so a press that is still held when
 * the movements it was built from end can keep growing.
 */
export class WritableCursorData extends CursorData {
    /**
     * Appends a {@link CursorOccurrence}, incrementally building {@link occurrenceGroups} as a live stream of down,
     * move and up occurrences arrives. A group is added as soon as its down {@link CursorOccurrence} arrives rather
     * than staged until its up {@link CursorOccurrence} is received, so a cursor's in-progress position is visible
     * before the press ends.
     *
     * {@link CursorOccurrence}s must arrive in non-decreasing time order. A move or up with no open group (one
     * that arrived before any down, or after the group was closed) is dropped.
     *
     * @param occurrence The {@link CursorOccurrence} to append.
     * @returns Whether the {@link CursorOccurrence} was appended. `false` means it arrived out of order and was
     * rejected, in which case the caller should rebuild with {@link reset} from a log of every
     * {@link CursorOccurrence} it has received rather than append the same or an earlier time again.
     */
    append(occurrence: CursorOccurrence): boolean {
        const lastTime = this.latestOccurrenceTime;

        if (lastTime !== null && occurrence.time < lastTime) {
            return false;
        }

        if (occurrence.id === MovementType.Down) {
            this._occurrenceGroups.push(this.createGroup(occurrence, []));

            return true;
        }

        const group = this.occurrenceGroups.at(-1);

        if (
            group instanceof WritableCursorOccurrenceGroup &&
            group.up === undefined
        ) {
            if (occurrence.id === MovementType.Move) {
                group.appendMove(occurrence);
            } else {
                group.close(occurrence);
            }
        }

        return true;
    }

    /**
     * Replaces the occurrence groups with the ones built from the given movements, in place:
     * {@link occurrenceGroups} stays the same array, so anything holding on to it or to this
     * instance sees the new groups.
     *
     * @param values The movements to rebuild from. If omitted, the cursor is emptied.
     */
    reset(values?: CursorInformation) {
        this._occurrenceGroups.length = 0;

        if (values) {
            this.loadMovements(values);
        }
    }

    protected override createGroup(
        down: CursorOccurrence,
        moves: CursorOccurrence[],
        up?: CursorOccurrence,
    ): CursorOccurrenceGroup {
        return new WritableCursorOccurrenceGroup(down, moves, up);
    }
}
