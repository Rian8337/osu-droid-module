import { describe, expect, test } from "vitest";
import { ModHardRock, ModMap, Slider, Vector2 } from "@rian8337/osu-base";
import { AimingTouchFinder } from "../src/analysis/AimingTouchFinder";
import {
    createReplay,
    CreateReplayOptions,
    ReplayTouch,
} from "./helpers/createReplay";

describe("Test finding the touch that aimed each object", () => {
    // Objects are at 1000, 1200 and 1400 ms.
    const positions = [
        new Vector2(100, 100),
        new Vector2(300, 100),
        new Vector2(300, 300),
    ];

    const drag: ReplayTouch = {
        cursor: 0,
        path: [
            [900, 100, 100],
            [1000, 100, 100],
            [1200, 300, 100],
            [1400, 300, 300],
        ],
        up: 1500,
    };

    const find = (options: CreateReplayOptions) => {
        const { beatmap, data } = createReplay(options);

        return new AimingTouchFinder(beatmap, data).find();
    };

    const findCursors = (options: CreateReplayOptions) =>
        find(options).map((t) => t?.cursorIndex ?? null);

    const createTap = (
        cursor: number,
        time: number,
        x: number,
        y: number,
    ): ReplayTouch => ({ cursor, path: [[time, x, y]], up: time + 50 });

    test("Dragging while tapping on the side", () => {
        expect(
            findCursors({
                positions,
                touches: [
                    drag,
                    createTap(1, 1000, 500, 380),
                    createTap(1, 1200, 500, 380),
                    createTap(1, 1400, 500, 380),
                ],
            }),
        ).toEqual([0, 0, 0]);
    });

    test("Tapping on top of the aim cursor", () => {
        expect(
            findCursors({
                positions: positions.slice(0, 1),
                touches: [
                    { cursor: 0, path: [[900, 110, 100]], up: 1100 },
                    createTap(1, 1000, 100, 100),
                ],
            }),
        ).toEqual([0]);
    });

    test("The touch that aimed the previous object is preferred", () => {
        // Cursor 1 is nearer to the second object and was also down before the tap that hit it.
        expect(
            findCursors({
                positions: positions.slice(0, 2),
                touches: [
                    {
                        cursor: 0,
                        path: [
                            [900, 100, 100],
                            [1000, 100, 100],
                            [1200, 310, 100],
                        ],
                        up: 1300,
                    },
                    { cursor: 1, path: [[1100, 300, 100]], up: 1300 },
                    createTap(2, 1200, 500, 380),
                ],
            }),
        ).toEqual([0, 0]);
    });

    test("Alternating fingers", () => {
        expect(
            findCursors({
                positions,
                touches: [
                    createTap(0, 1000, 100, 100),
                    createTap(1, 1200, 300, 100),
                    createTap(0, 1400, 300, 300),
                ],
            }),
        ).toEqual([0, 1, 0]);
    });

    test("The touch of each object is returned", () => {
        const touches = find({
            positions: positions.slice(0, 2),
            touches: [
                createTap(0, 1000, 100, 100),
                createTap(0, 1200, 300, 100),
            ],
        });

        expect(touches.map((t) => t?.group.startTime)).toEqual([1000, 1200]);
    });

    test("The pressing touch is not used when it is away from the object", () => {
        expect(
            findCursors({
                positions: positions.slice(0, 1),
                touches: [createTap(0, 1000, 500, 380)],
            }),
        ).toEqual([null]);
    });

    test("Missed objects have no touch", () => {
        expect(
            findCursors({ positions, touches: [drag], misses: [1] }),
        ).toEqual([0, null, 0]);
    });

    test("A touch that was never released is held until the end", () => {
        expect(
            findCursors({
                // Close enough for a touch that does not move to be on both.
                positions: [new Vector2(100, 100), new Vector2(110, 100)],
                touches: [{ cursor: 0, path: [[900, 105, 100]] }],
            }),
        ).toEqual([0, 0]);
    });

    test("The touch that hit an object can be recorded slightly after the hit", () => {
        expect(
            findCursors({
                positions: positions.slice(0, 1),
                touches: [
                    createTap(
                        0,
                        1000 + AimingTouchFinder.lateDownTolerance,
                        100,
                        100,
                    ),
                ],
            }),
        ).toEqual([0]);
    });

    test("Touches that start long after the hit are not used", () => {
        expect(
            findCursors({
                positions: positions.slice(0, 1),
                touches: [createTap(0, 1100, 100, 100)],
            }),
        ).toEqual([null]);
    });

    test("A touch on the object is preferred over one that starts after the hit", () => {
        const late = 1000 + AimingTouchFinder.lateDownTolerance / 2;

        // The same finger already presses the next object.
        expect(
            find({
                positions: positions.slice(0, 1),
                touches: [
                    { cursor: 0, path: [[995, 100, 100]], up: 1001 },
                    createTap(0, late, 300, 100),
                ],
            }).map((t) => t?.group.startTime),
        ).toEqual([995]);

        // Cursor 1 taps on top of cursor 0, after which another finger already presses the next object.
        expect(
            findCursors({
                positions: positions.slice(0, 1),
                touches: [
                    { cursor: 0, path: [[900, 110, 100]], up: 1100 },
                    createTap(1, 1000, 100, 100),
                    createTap(2, late, 300, 100),
                ],
            }),
        ).toEqual([0]);
    });

    test("Released touches are not used", () => {
        expect(
            findCursors({
                positions: positions.slice(0, 1),
                touches: [{ cursor: 0, path: [[500, 100, 100]], up: 700 }],
            }),
        ).toEqual([null]);
    });

    test("Cursor positions are flipped with Hard Rock", () => {
        const mods = new ModMap();
        mods.set(new ModHardRock());

        expect(findCursors({ positions, touches: [drag], mods })).toEqual([
            0, 0, 0,
        ]);
    });

    test("Slider heads that were not hit in time have no touch", () => {
        const options = {
            positions: positions.slice(0, 1),
            touches: [{ cursor: 0, path: [[900, 100, 100]] }],
            sliders: [0],
        } satisfies CreateReplayOptions;

        const slider = createReplay(options).beatmap.hitObjects
            .objects[0] as Slider;
        const { mehWindow } = slider.head.hitWindow!;

        expect(findCursors({ ...options, offsets: { 0: 10 } })).toEqual([0]);
        expect(
            findCursors({
                ...options,
                offsets: { 0: Math.floor(mehWindow) + 13 },
            }),
        ).toEqual([null]);
    });
});
