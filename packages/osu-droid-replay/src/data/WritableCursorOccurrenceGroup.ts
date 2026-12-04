import { MovementType } from "../constants/MovementType";
import { CursorOccurrence } from "./CursorOccurrence";
import { CursorOccurrenceGroup } from "./CursorOccurrenceGroup";

/**
 * A {@link CursorOccurrenceGroup} that can still grow, for building a group incrementally from a live
 * stream of {@link CursorOccurrence}s.
 *
 * A group is open until it is closed with its up {@link CursorOccurrence}.
 */
export class WritableCursorOccurrenceGroup extends CursorOccurrenceGroup {
    /**
     * Appends a move {@link CursorOccurrence} to this group.
     *
     * @param occurrence The {@link CursorOccurrence} to append.
     * @throws A `TypeError` if the {@link CursorOccurrence} is not of movement type `MovementType.Move`.
     */
    appendMove(occurrence: CursorOccurrence) {
        if (occurrence.id !== MovementType.Move) {
            throw new TypeError(
                "Attempting to append a cursor occurrence with a movement type other than move.",
            );
        }

        this._moves.push(occurrence);
    }

    /**
     * Closes this group with its up {@link CursorOccurrence}, which marks the finger's release.
     *
     * @param occurrence The up {@link CursorOccurrence}.
     * @throws A `TypeError` if the {@link CursorOccurrence} is not of movement type `MovementType.Up`.
     */
    close(occurrence: CursorOccurrence) {
        if (occurrence.id !== MovementType.Up) {
            throw new TypeError(
                "Attempting to close a cursor occurrence group with a movement type other than up.",
            );
        }

        this._up = occurrence;
    }
}
