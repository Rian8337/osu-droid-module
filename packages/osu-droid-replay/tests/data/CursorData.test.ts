import { describe, expect, test } from "vitest";
import { CursorData, type CursorInformation, MovementType } from "../../src";

const { Down, Move, Up } = MovementType;

/**
 * Creates the movements of a cursor from `[time, type, x, y]` tuples.
 */
const createMovements = (
    ...movements: readonly (readonly [number, MovementType, number?, number?])[]
): CursorInformation => ({
    size: movements.length,
    time: movements.map(([time]) => time),
    id: movements.map(([, id]) => id),
    x: movements.map(([, id, x]) => (id === Up ? -1 : (x ?? 0))),
    y: movements.map(([, id, , y]) => (id === Up ? -1 : (y ?? 0))),
});

const describeOccurrences = (cursor: CursorData) =>
    cursor.allOccurrences.map((o) => [
        o.time,
        o.id,
        o.position.x,
        o.position.y,
    ]);

describe("Test occurrence groups", () => {
    test("A cursor without movements has no groups", () => {
        const cursor = new CursorData(createMovements());

        expect(cursor.occurrenceGroups).toHaveLength(0);
        expect(cursor.allOccurrences).toHaveLength(0);
    });

    test("A press with an up is one group", () => {
        const cursor = new CursorData(
            createMovements([10, Down, 1, 2], [20, Move, 3, 4], [30, Up]),
        );

        expect(cursor.occurrenceGroups).toHaveLength(1);

        const [group] = cursor.occurrenceGroups;

        expect(group.down.time).toBe(10);
        expect(group.moves).toHaveLength(1);
        expect(group.up?.time).toBe(30);
        expect(cursor.totalOccurrences).toBe(3);
    });

    test("A press without an up, as when it is held until the end, is a group", () => {
        const cursor = new CursorData(
            createMovements([10, Down, 1, 2], [20, Move, 3, 4]),
        );

        expect(cursor.occurrenceGroups).toHaveLength(1);

        const [group] = cursor.occurrenceGroups;

        expect(group.up).toBeUndefined();
        expect(group.endTime).toBe(20);
    });

    test("A press that has not moved or ended when the replay ends is a group", () => {
        const cursor = new CursorData(createMovements([10, Down, 1, 2]));

        expect(cursor.occurrenceGroups).toHaveLength(1);

        const [group] = cursor.occurrenceGroups;

        expect(group.down.time).toBe(10);
        expect(group.moves).toHaveLength(0);
        expect(group.up).toBeUndefined();
        expect(group.startTime).toBe(10);
        expect(group.endTime).toBe(10);
        expect(group.duration).toBe(0);
        expect(group.isActiveAt(10)).toBe(true);
        expect(group.cursorAt(10)).toBe(group.down);
        expect(group.cursorAt(11)).toBeNull();
        expect(cursor.totalOccurrences).toBe(1);
        expect(cursor.latestOccurrenceTime).toBe(10);
    });

    test("A final press that has not moved follows the complete groups before it", () => {
        const cursor = new CursorData(
            createMovements([10, Down, 1, 2], [20, Up], [30, Down, 5, 6]),
        );

        expect(cursor.occurrenceGroups).toHaveLength(2);
        expect(cursor.occurrenceGroups[0].up?.time).toBe(20);
        expect(cursor.occurrenceGroups[1].down.time).toBe(30);
        expect(cursor.occurrenceGroups[1].up).toBeUndefined();
    });

    test("An up closes a press without moves", () => {
        const cursor = new CursorData(
            createMovements([10, Down, 1, 2], [10, Up]),
        );

        expect(cursor.occurrenceGroups).toHaveLength(1);
        expect(cursor.occurrenceGroups[0].up?.time).toBe(10);
    });

    test("A press does not take the moves of a press that was not released", () => {
        const cursor = new CursorData(
            createMovements(
                [10, Down, 1, 2],
                [20, Move, 3, 4],
                [30, Down, 5, 6],
                [40, Move, 7, 8],
                [50, Up],
            ),
        );

        expect(cursor.occurrenceGroups).toHaveLength(1);

        const [group] = cursor.occurrenceGroups;

        expect(group.down.time).toBe(30);
        expect(group.moves.map((move) => move.time)).toEqual([40]);
        expect(group.up?.time).toBe(50);
    });

    test("A move before any press does not join the press that follows", () => {
        const cursor = new CursorData(
            createMovements([5, Move, 9, 9], [10, Down, 1, 2], [20, Up]),
        );

        expect(cursor.occurrenceGroups).toHaveLength(1);
        expect(cursor.occurrenceGroups[0].moves).toHaveLength(0);
    });

    test("A move after an up does not change the finished group", () => {
        const cursor = new CursorData(
            createMovements(
                [10, Down, 1, 2],
                [15, Move, 3, 4],
                [20, Up],
                [25, Move, 5, 6],
                [30, Down, 7, 8],
                [40, Up],
            ),
        );

        expect(cursor.occurrenceGroups).toHaveLength(2);

        expect(
            cursor.occurrenceGroups[0].moves.map((move) => move.time),
        ).toEqual([15]);

        expect(cursor.occurrenceGroups[1].moves).toHaveLength(0);
    });
});

describe("Test all occurrences", () => {
    test.each([
        [
            "presses with moves",
            createMovements(
                [10, Down, 1, 2],
                [20, Move, 3, 4],
                [30, Up],
                [40, Down, 5, 6],
                [50, Move, 7, 8],
                [60, Up],
            ),
        ],
        ["a press without moves", createMovements([10, Down, 1, 2], [20, Up])],
        [
            "a final press held until the end",
            createMovements([10, Down, 1, 2], [20, Up], [30, Down, 5, 6]),
        ],
        ["a final press that has not moved", createMovements([10, Down, 1, 2])],
    ])(
        "Return every movement the game records for %s, in order",
        (_, movements) => {
            const expected = movements.time.map((time, i) => [
                time,
                movements.id[i],
                movements.x[i],
                movements.y[i],
            ]);

            expect(describeOccurrences(new CursorData(movements))).toEqual(
                expected,
            );
        },
    );
});

describe("Test cursor occurrence group cursor lookup", () => {
    const [group] = new CursorData(
        createMovements(
            [10, Down, 1, 2],
            [20, Move, 3, 4],
            [30, Move, 5, 6],
            [40, Up],
        ),
    ).occurrenceGroups;

    test.each([
        [10, 10],
        [15, 10],
        [19, 10],
        [20, 20],
        [25, 20],
        [30, 30],
        [35, 30],
        [39, 30],
        [40, 40],
    ])(
        "Return the last occurrence at or before %i, which is at %i",
        (time, expected) => {
            expect(group.cursorAt(time)?.time).toBe(expected);
        },
    );

    test("Return the occurrence itself, not an equal one", () => {
        expect(group.cursorAt(10)).toBe(group.down);
        expect(group.cursorAt(15)).toBe(group.down);
        expect(group.cursorAt(25)).toBe(group.moves[0]);
        expect(group.cursorAt(35)).toBe(group.moves[1]);
        expect(group.cursorAt(40)).toBe(group.up);
    });

    test("Return null outside the group's lifetime", () => {
        expect(group.cursorAt(9)).toBeNull();
        expect(group.cursorAt(41)).toBeNull();
    });

    test("Return the last move of a group that has not been released", () => {
        const [held] = new CursorData(
            createMovements([10, Down, 1, 2], [20, Move, 3, 4]),
        ).occurrenceGroups;

        expect(held.cursorAt(15)).toBe(held.down);
        expect(held.cursorAt(20)).toBe(held.moves[0]);
        expect(held.cursorAt(21)).toBeNull();
    });

    test("Return the down of a group whose only other occurrence is an up", () => {
        const [tap] = new CursorData(
            createMovements([10, Down, 1, 2], [20, Up]),
        ).occurrenceGroups;

        expect(tap.cursorAt(15)).toBe(tap.down);
        expect(tap.cursorAt(20)).toBe(tap.up);
    });

    test("Return the later occurrence when several share a time", () => {
        const [stacked] = new CursorData(
            createMovements(
                [10, Down, 1, 2],
                [10, Move, 3, 4],
                [20, Move, 5, 6],
                [20, Move, 7, 8],
            ),
        ).occurrenceGroups;

        expect(stacked.cursorAt(10)).toBe(stacked.moves[0]);
        expect(stacked.cursorAt(20)).toBe(stacked.moves[2]);
    });
});
