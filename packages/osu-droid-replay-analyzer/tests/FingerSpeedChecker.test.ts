import { describe, expect, test } from "vitest";
import { ModDoubleTime, ModMap, Vector2 } from "@rian8337/osu-base";
import { FingerSpeedChecker } from "../src/analysis/FingerSpeedChecker";
import {
    createReplay,
    firstObjectTime,
    ReplayTouch,
} from "./helpers/createReplay";

describe("Test whether one finger could have moved between two touches", () => {
    const check = (
        first: ReplayTouch,
        second: ReplayTouch,
        mods?: ModMap,
        method: "isTooFast" | "isFast" = "isTooFast",
    ) => {
        const { beatmap, data } = createReplay({
            positions: [new Vector2(100, 192), new Vector2(400, 192)],
            touches: [first, second],
            mods,
        });

        const [a, b] =
            first.cursor === second.cursor
                ? data.cursorMovement[first.cursor].occurrenceGroups
                : [first, second].map(
                      (t) => data.cursorMovement[t.cursor].occurrenceGroups[0],
                  );

        return new FingerSpeedChecker(beatmap)[method](
            { cursorIndex: first.cursor, group: a },
            { cursorIndex: second.cursor, group: b },
        );
    };

    const createTouch = (
        x: number,
        time: number,
        up?: number,
        cursor = 0,
    ): ReplayTouch => ({ cursor, path: [[time, x, 192]], up });

    const time = firstObjectTime;

    test("A finger with enough time to move", () => {
        expect(
            check(
                createTouch(100, time, time + 80),
                createTouch(400, time + 200, time + 280),
            ),
        ).toBe(false);
    });

    test("A finger that would have to move too fast", () => {
        expect(
            check(
                createTouch(100, time, time + 170),
                createTouch(400, time + 200, time + 280),
            ),
        ).toBe(true);
    });

    test("A finger cannot press again right after it was lifted, however close", () => {
        expect(
            check(
                createTouch(100, time, time + 195),
                createTouch(110, time + 200, time + 280),
            ),
        ).toBe(true);
    });

    test("Touches that are down together", () => {
        expect(
            check(
                createTouch(100, time, time + 250),
                createTouch(400, time + 200, time + 280, 1),
            ),
        ).toBe(true);
    });

    test("The movement before lifting is not part of the distance", () => {
        expect(
            check(
                {
                    cursor: 0,
                    path: [
                        [time, 100, 192],
                        [time + 160, 300, 192],
                    ],
                    up: time + 170,
                },
                createTouch(400, time + 200, time + 280),
            ),
        ).toBe(false);
    });

    test("Speed-changing mods leave less real time", () => {
        const touches = [
            createTouch(100, time, time + 150),
            createTouch(400, time + 200, time + 280),
        ] as const;

        expect(check(...touches)).toBe(false);

        const doubleTime = new ModMap();
        doubleTime.set(ModDoubleTime);

        expect(check(...touches, doubleTime)).toBe(true);
    });

    test("A fast movement that one finger can still make", () => {
        const slow = createTouch(100, time, time + 80);
        const fast = createTouch(100, time, time + 150);
        const next = createTouch(400, time + 200, time + 280);

        expect(check(fast, next)).toBe(false);
        expect(check(fast, next, undefined, "isFast")).toBe(true);
        expect(check(slow, next, undefined, "isFast")).toBe(false);
    });

    test("A touch that was never lifted cannot be told", () => {
        expect(
            check(
                createTouch(100, time),
                createTouch(400, time + 200, time + 280, 1),
            ),
        ).toBeNull();
    });
});
