import { describe, expect, test } from "vitest";
import { Vector2 } from "@rian8337/osu-base";
import { AimingTouchFinder } from "../src/analysis/AimingTouchFinder";
import { TwoHandLikelihoodCalculator } from "../src/analysis/TwoHandLikelihoodCalculator";
import {
    createReplay,
    CreateReplayOptions,
    firstObjectTime,
    ReplayTouch,
} from "./helpers/createReplay";

describe("Test the likelihood that objects were aimed with two hands", () => {
    const interval = 200;

    // Every object is a jump away from the previous one.
    const getX = (index: number) => (index % 2 === 0 ? 100 : 400);
    const createJumps = (count: number) =>
        Array.from({ length: count }, (_, i) => new Vector2(getX(i), 192));

    const calculate = (options: CreateReplayOptions) => {
        const { beatmap, data } = createReplay({ ...options, interval });

        return new TwoHandLikelihoodCalculator(
            beatmap,
            new AimingTouchFinder(beatmap, data).find(),
        ).calculate();
    };

    /**
     * Creates a touch that hits an object and lifts before the next one.
     */
    const createHop = (
        cursor: number,
        index: number,
        flicks: boolean,
    ): ReplayTouch => {
        const time = firstObjectTime + index * interval;
        const x = getX(index);
        const nextX = getX(index + 1);

        return {
            cursor,
            path: flicks
                ? [
                      [time, x, 192],
                      [time + 60, x, 192],
                      [time + 80, x + (nextX - x) * 0.2, 192],
                  ]
                : [[time, x, 192]],
            up: time + 85,
        };
    };

    /**
     * Creates a touch that is still held when the next object is hit.
     */
    const createHeld = (cursor: number, index: number): ReplayTouch => {
        const time = firstObjectTime + index * interval;

        return {
            cursor,
            path: [[time, getX(index), 192]],
            up: time + interval + 50,
        };
    };

    const createTouches = (
        count: number,
        create: (index: number) => ReplayTouch,
    ) => Array.from({ length: count }, (_, i) => create(i));

    const zeros = (count: number) => new Array<number>(count).fill(0);

    test("One finger dragging", () => {
        expect(
            calculate({
                positions: createJumps(10),
                touches: [
                    {
                        cursor: 0,
                        path: Array.from(
                            { length: 10 },
                            (_, i) =>
                                [
                                    firstObjectTime + i * interval,
                                    getX(i),
                                    192,
                                ] as const,
                        ),
                    },
                ],
            }),
        ).toEqual([null, ...zeros(9)]);
    });

    test("One finger hopping with flicks", () => {
        expect(
            calculate({
                positions: createJumps(10),
                touches: createTouches(10, (i) => createHop(0, i, true)),
            }),
        ).toEqual([null, ...zeros(9)]);
    });

    test("One finger hopping with some flicks missing", () => {
        expect(
            calculate({
                positions: createJumps(12),
                touches: createTouches(12, (i) => createHop(0, i, i !== 5)),
            }),
        ).toEqual([null, ...zeros(11)]);
    });

    test("Hopping without flicks is unknown", () => {
        expect(
            calculate({
                positions: createJumps(10),
                touches: createTouches(10, (i) => createHop(0, i, false)),
            }),
        ).toEqual(new Array<null>(10).fill(null));
    });

    test("Too few jumps to judge are unknown", () => {
        expect(
            calculate({
                positions: createJumps(4),
                touches: createTouches(4, (i) => createHop(0, i, true)),
            }),
        ).toEqual([null, null, null, null]);
    });

    test("Alternating fingers", () => {
        expect(
            calculate({
                positions: createJumps(10),
                touches: createTouches(10, (i) => createHeld(i % 2, i)),
            }),
        ).toEqual([null, ...new Array<number>(9).fill(1)]);
    });

    test("An index that was shifted by a resting finger is unlikely", () => {
        const likelihoods = calculate({
            positions: createJumps(10),
            touches: createTouches(10, (i) =>
                createHop(i < 5 ? 1 : 0, i, true),
            ),
        });

        const [shifted] = likelihoods.splice(5, 1);

        expect(shifted).toBeGreaterThan(0);
        expect(shifted).toBeLessThan(0.5);
        expect(likelihoods).toEqual([null, ...zeros(8)]);
    });

    test("The same index among frequent changes is likely", () => {
        // Object 6 is hit by the finger that hit object 5, while the other finger moves aside and stays down. The
        // fingers alternate again after it.
        const likelihoods = calculate({
            positions: createJumps(12),
            touches: createTouches(12, (i) => {
                const cursor = (i < 6 ? i : i + 1) % 2;

                if (i === 4) {
                    const time = firstObjectTime + i * interval;

                    return {
                        cursor,
                        path: [
                            [time, getX(i), 192],
                            [time + interval, 250, 192],
                        ],
                        up: time + interval * 2 + 50,
                    };
                }

                return i === 5
                    ? createHop(cursor, i, false)
                    : createHeld(cursor, i);
            }),
        });

        const [same] = likelihoods.splice(6, 1);

        expect(same).toBeGreaterThan(0.5);
        expect(same).toBeLessThan(1);
        expect(likelihoods).toEqual([null, ...new Array<number>(10).fill(1)]);
    });

    test("Close objects do not need two hands", () => {
        expect(
            calculate({
                positions: Array.from(
                    { length: 10 },
                    (_, i) => new Vector2(100 + (i % 2) * 40, 192),
                ),
                touches: createTouches(10, (i) => ({
                    ...createHeld(i % 2, i),
                    path: [
                        [
                            firstObjectTime + i * interval,
                            100 + (i % 2) * 40,
                            192,
                        ],
                    ],
                })),
            }),
        ).toEqual([null, ...zeros(9)]);
    });

    test("Objects without a touch, and those after them, are unknown", () => {
        expect(
            calculate({
                positions: createJumps(5),
                touches: [
                    {
                        cursor: 0,
                        path: Array.from(
                            { length: 5 },
                            (_, i) =>
                                [
                                    firstObjectTime + i * interval,
                                    getX(i),
                                    192,
                                ] as const,
                        ),
                    },
                ],
                misses: [2],
            }),
        ).toEqual([null, 0, null, null, 0]);
    });
});
