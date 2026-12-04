import { describe, expect, expectTypeOf, test } from "vitest";
import {
    CursorData,
    type CursorInformation,
    CursorOccurrence,
    CursorOccurrenceGroup,
    MovementType,
    WritableCursorData,
    WritableCursorOccurrenceGroup,
} from "../../src";

const { Down, Move, Up } = MovementType;

const at = (time: number, id: MovementType, x = 0, y = 0) =>
    new CursorOccurrence(time, id === Up ? -1 : x, id === Up ? -1 : y, id);

const createMovements = (
    ...movements: readonly (readonly [number, MovementType, number?, number?])[]
): CursorInformation => ({
    size: movements.length,
    time: movements.map(([time]) => time),
    id: movements.map(([, id]) => id),
    x: movements.map(([, id, x]) => (id === Up ? -1 : (x ?? 0))),
    y: movements.map(([, id, , y]) => (id === Up ? -1 : (y ?? 0))),
});

describe("Test writable cursor occurrence group", () => {
    const makeGroup = () =>
        new WritableCursorOccurrenceGroup(at(10, Down, 1, 2), []);

    test("Is a cursor occurrence group", () => {
        expect(makeGroup()).toBeInstanceOf(CursorOccurrenceGroup);
    });

    test("appendMove adds a move after the down", () => {
        const group = makeGroup();

        group.appendMove(at(20, Move, 3, 4));
        group.appendMove(at(30, Move, 5, 6));

        expect(group.moves.map((move) => move.time)).toEqual([20, 30]);
        expect(group.endTime).toBe(30);
    });

    test("close ends the group with the up", () => {
        const group = makeGroup();
        const up = at(40, Up);

        group.close(up);

        expect(group.up).toBe(up);
        expect(group.endTime).toBe(40);
    });

    test("appendMove refuses an occurrence that is not a move", () => {
        const group = makeGroup();

        expect(() => {
            group.appendMove(at(20, Down));
        }).toThrow(TypeError);
        expect(() => {
            group.appendMove(at(20, Up));
        }).toThrow(TypeError);
        expect(group.moves).toHaveLength(0);
    });

    test("close refuses an occurrence that is not an up", () => {
        const group = makeGroup();

        expect(() => {
            group.close(at(20, Move));
        }).toThrow(TypeError);
        expect(group.up).toBeUndefined();
    });
});

describe("Test base cursor occurrence group", () => {
    test("Refuses a move that is not a move", () => {
        expect(
            () =>
                new CursorOccurrenceGroup(at(10, Down), [
                    at(20, Move),
                    at(30, Down),
                ]),
        ).toThrow(TypeError);
        expect(
            () =>
                new CursorOccurrenceGroup(
                    at(10, Down),
                    [at(20, Up)],
                    at(30, Up),
                ),
        ).toThrow(TypeError);
    });

    test("Accepts moves that are all moves", () => {
        const group = new CursorOccurrenceGroup(at(10, Down), [
            at(20, Move),
            at(30, Move),
        ]);

        expect(group.moves).toHaveLength(2);
    });

    test("Refuses a down that is not a down, or an up that is not an up", () => {
        expect(() => new CursorOccurrenceGroup(at(10, Move), [])).toThrow(
            TypeError,
        );
        expect(
            () => new CursorOccurrenceGroup(at(10, Down), [], at(20, Move)),
        ).toThrow(TypeError);
    });
});

describe("Test writable cursor data", () => {
    test("The occurrence groups cannot be changed from the outside", () => {
        const cursor = new WritableCursorData(
            createMovements([10, Down], [20, Up]),
        );

        expectTypeOf(cursor.occurrenceGroups).toEqualTypeOf<
            readonly CursorOccurrenceGroup[]
        >();

        // There is no setter either.
        expect(() => {
            (cursor as { occurrenceGroups: unknown }).occurrenceGroups = [];
        }).toThrow(TypeError);
    });

    test("Is a cursor data, empty when built without movements", () => {
        const cursor = new WritableCursorData();

        expect(cursor).toBeInstanceOf(CursorData);
        expect(cursor.occurrenceGroups).toHaveLength(0);
        expect(cursor.latestOccurrenceTime).toBeNull();
    });

    test("A down starts a group that is visible before its up", () => {
        const cursor = new WritableCursorData();

        expect(cursor.append(at(10, Down, 1, 2))).toBe(true);

        expect(cursor.occurrenceGroups).toHaveLength(1);
        expect(cursor.occurrenceGroups[0].up).toBeUndefined();
        expect(cursor.isDownAt(1000)).toBe(true);
    });

    test("Moves join the open group and an up closes it", () => {
        const cursor = new WritableCursorData();

        cursor.append(at(10, Down, 1, 2));
        cursor.append(at(20, Move, 3, 4));
        cursor.append(at(30, Up));

        const [group] = cursor.occurrenceGroups;

        expect(group.moves.map((move) => move.time)).toEqual([20]);
        expect(group.up?.time).toBe(30);
        expect(cursor.isDownAt(30)).toBe(false);
    });

    test("Groups built by append are writable", () => {
        const cursor = new WritableCursorData();

        cursor.append(at(10, Down));

        expect(cursor.occurrenceGroups[0]).toBeInstanceOf(
            WritableCursorOccurrenceGroup,
        );
    });

    test("Drops a move or an up with no open group", () => {
        const cursor = new WritableCursorData();

        expect(cursor.append(at(5, Move, 9, 9))).toBe(true);
        expect(cursor.append(at(6, Up))).toBe(true);
        expect(cursor.occurrenceGroups).toHaveLength(0);

        cursor.append(at(10, Down));
        cursor.append(at(20, Up));

        // The group is closed now, so neither lands in it.
        expect(cursor.append(at(25, Move, 9, 9))).toBe(true);
        expect(cursor.append(at(26, Up))).toBe(true);

        const [group] = cursor.occurrenceGroups;

        expect(group.moves).toHaveLength(0);
        expect(group.up?.time).toBe(20);
    });

    test("Rejects an occurrence earlier than the latest one", () => {
        const cursor = new WritableCursorData();

        cursor.append(at(10, Down));
        cursor.append(at(30, Move, 1, 1));

        expect(cursor.append(at(20, Move, 2, 2))).toBe(false);
        expect(
            cursor.occurrenceGroups[0].moves.map((move) => move.time),
        ).toEqual([30]);
    });

    test("Accepts occurrences sharing the latest time", () => {
        const cursor = new WritableCursorData();

        cursor.append(at(10, Down));

        expect(cursor.append(at(10, Move, 1, 1))).toBe(true);
    });

    test("Groups built from movements are writable too", () => {
        const cursor = new WritableCursorData(
            createMovements([10, Down, 1, 2], [20, Move, 3, 4]),
        );

        expect(cursor.occurrenceGroups[0]).toBeInstanceOf(
            WritableCursorOccurrenceGroup,
        );

        // The press was not released when the movements ended, so a later move still joins it.
        cursor.append(at(30, Move, 5, 6));

        expect(
            cursor.occurrenceGroups[0].moves.map((move) => move.time),
        ).toEqual([20, 30]);
    });

    test("reset reloads the groups in place, keeping the array", () => {
        const cursor = new WritableCursorData(
            createMovements([10, Down], [20, Up]),
        );
        const { occurrenceGroups } = cursor;

        cursor.reset(
            createMovements([30, Down, 1, 2], [40, Move, 3, 4], [50, Up]),
        );

        expect(cursor.occurrenceGroups).toBe(occurrenceGroups);
        expect(occurrenceGroups).toHaveLength(1);
        expect(occurrenceGroups[0].startTime).toBe(30);
        expect(occurrenceGroups[0]).toBeInstanceOf(
            WritableCursorOccurrenceGroup,
        );
    });

    test("reset to no movements empties the cursor", () => {
        const cursor = new WritableCursorData(createMovements([10, Down]));

        cursor.reset();

        expect(cursor.occurrenceGroups).toHaveLength(0);
    });

    test("Appending after a reset continues from the reloaded movements", () => {
        const cursor = new WritableCursorData();

        cursor.append(at(10, Down));
        cursor.append(at(30, Move, 1, 1));
        cursor.reset(createMovements([10, Down], [20, Move, 2, 2]));

        expect(cursor.append(at(25, Move, 3, 3))).toBe(true);
        expect(
            cursor.occurrenceGroups[0].moves.map((move) => move.time),
        ).toEqual([20, 25]);
    });
});
