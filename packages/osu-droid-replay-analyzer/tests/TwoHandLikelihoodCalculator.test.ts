import { describe, expect, test } from "vitest";
import { ModDoubleTime, ModMap, Vector2 } from "@rian8337/osu-base";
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
        const { beatmap, data } = createReplay({ interval, ...options });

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
        objectInterval = interval,
    ): ReplayTouch => {
        const time = firstObjectTime + index * objectInterval;

        return {
            cursor,
            path: [[time, getX(index), 192]],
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

    test("One finger hopping", () => {
        expect(
            calculate({
                positions: createJumps(10),
                touches: createTouches(10, (i) => createHop(0, i)),
            }),
        ).toEqual([null, ...zeros(9)]);
    });

    test("Two fingers that are never down together", () => {
        // Each finger lifts just before the other one presses, so both get the same index.
        expect(
            calculate({
                positions: createJumps(10),
                touches: createTouches(10, (i) => ({
                    ...createHop(0, i),
                    up: firstObjectTime + (i + 1) * interval - 5,
                })),
            }),
        ).toEqual([null, ...new Array<number>(9).fill(1)]);
    });

    test("One jump that seems too fast does not make a finger look like two", () => {
        expect(
            calculate({
                positions: createJumps(20),
                touches: createTouches(20, (i) =>
                    i === 9
                        ? {
                              ...createHop(0, i),
                              up: firstObjectTime + (i + 1) * interval - 5,
                          }
                        : createHop(0, i),
                ),
            }),
        ).toEqual([null, ...zeros(19)]);
    });

    test("Too few jumps to judge are unknown", () => {
        expect(
            calculate({
                positions: createJumps(4),
                touches: createTouches(4, (i) => createHop(0, i)),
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
            touches: createTouches(10, (i) => createHop(i < 5 ? 1 : 0, i)),
        });

        const [shifted] = likelihoods.splice(5, 1);

        expect(shifted).toBeGreaterThan(0);
        expect(shifted).toBeLessThan(0.5);
        expect(likelihoods).toEqual([null, ...zeros(8)]);
    });

    test("Two aiming fingers that are down together are never a shifted index", () => {
        // Cursor 0 rests while cursor 1 presses the first object, so nothing that aims held the lower index then. After
        // that, cursor 1 stays down on the even objects while cursor 0 taps the odd ones.
        expect(
            calculate({
                positions: createJumps(8),
                touches: [
                    { cursor: 0, path: [[500, 250, 380]], up: 1050 },
                    ...[1, 3, 5, 7].map((i) => createHop(0, i)),
                    { cursor: 1, path: [[firstObjectTime, 100, 192]] },
                ],
            }),
        ).toEqual([null, ...new Array<number>(7).fill(1)]);
    });

    test("A finger that is held until the end still holds its index", () => {
        // Cursor 0 aims the first object and moves aside, and is never released. The missed object separates it from
        // the touches after it.
        const likelihoods = calculate({
            positions: createJumps(5),
            touches: [
                {
                    cursor: 0,
                    path: [
                        [firstObjectTime, 100, 192],
                        [firstObjectTime + interval, 250, 380],
                    ],
                },
                createHop(2, 2),
                createHop(1, 3),
            ],
            misses: [1, 4],
        });

        expect(likelihoods[3]).toBe(1);
    });

    test("Jumps between drags are judged by the other lifted jumps", () => {
        // Every touch is dragged up and down over three objects, then lifts to press the next three.
        const createPosition = (i: number) =>
            new Vector2(
                Math.floor(i / 3) % 2 === 0 ? 100 : 400,
                i % 3 === 1 ? 330 : 50,
            );

        const positions = Array.from({ length: 30 }, (_, i) =>
            createPosition(i),
        );

        const likelihoods = calculate({
            positions,
            touches: Array.from({ length: 10 }, (_, touch): ReplayTouch => {
                const first = touch * 3;
                const lastTime = firstObjectTime + (first + 2) * interval;

                return {
                    cursor: 0,
                    path: [
                        ...[first, first + 1, first + 2].map((i) => {
                            const position = createPosition(i);

                            return [
                                firstObjectTime + i * interval,
                                position.x,
                                position.y,
                            ] as const;
                        }),
                    ],
                    up: lastTime + 85,
                };
            }),
        });

        // An object in the middle, where a new touch starts.
        expect(likelihoods[15]).toBe(0);
    });

    test("The same index among frequent changes", () => {
        // Object 6 is hit by the finger that hit object 5, while the other finger moves aside and stays down. The
        // fingers alternate again after it.
        const likelihoods = calculate({
            positions: createJumps(12),
            touches: createTouches(12, (i) => {
                const cursor = (i < 6 ? i : i + 1) % 2;
                const time = firstObjectTime + i * interval;

                if (i === 4) {
                    return {
                        cursor,
                        path: [
                            [time, getX(i), 192],
                            [time + interval, 250, 192],
                        ],
                        up: time + interval * 2 + 50,
                    };
                }

                return i === 5 ? createHop(cursor, i) : createHeld(cursor, i);
            }),
        });

        expect(likelihoods).toEqual([null, ...new Array<number>(11).fill(1)]);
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

    describe("Objects that follow each other quickly", () => {
        const { minPressInterval } = TwoHandLikelihoodCalculator;
        const unknown = new Array<null>(10).fill(null);

        // Every object is hit by a new touch of the same cursor.
        const calculateTaps = (
            distance: number,
            interval: number,
            mods?: ModMap,
        ) => {
            const getTapX = (index: number) => 100 + (index % 2) * distance;

            return calculate({
                positions: Array.from(
                    { length: 10 },
                    (_, i) => new Vector2(getTapX(i), 192),
                ),
                interval,
                mods,
                touches: createTouches(10, (i) => {
                    const time = firstObjectTime + i * interval;
                    const x = getTapX(i);

                    return {
                        cursor: 0,
                        path: [
                            [time, x, 192],
                            [
                                time + interval * 0.6,
                                x + (getTapX(i + 1) - x) * 0.2,
                                192,
                            ],
                        ],
                        up: time + interval * 0.7,
                    };
                }),
            });
        };

        test("Close objects are unknown when one finger cannot press again", () => {
            expect(calculateTaps(40, minPressInterval * 0.8)).toEqual(unknown);

            expect(calculateTaps(40, minPressInterval)).toEqual([
                null,
                ...zeros(9),
            ]);
        });

        test("Jumps are judged by how fast the finger would have to move", () => {
            expect(calculateTaps(300, minPressInterval * 0.8)).toEqual([
                null,
                ...new Array<number>(9).fill(1),
            ]);

            expect(calculateTaps(220, minPressInterval * 0.8)).toEqual([
                null,
                ...zeros(9),
            ]);
        });

        test("Speed-changing mods are considered", () => {
            const doubleTime = new ModMap();
            doubleTime.set(ModDoubleTime);

            expect(calculateTaps(40, minPressInterval * 1.2)).toEqual([
                null,
                ...zeros(9),
            ]);

            expect(
                calculateTaps(40, minPressInterval * 1.2, doubleTime),
            ).toEqual(unknown);
        });

        test("A finger can be dragged over them", () => {
            const objectInterval = minPressInterval * 0.5;

            expect(
                calculate({
                    positions: createJumps(10),
                    interval: objectInterval,
                    touches: [
                        {
                            cursor: 0,
                            path: Array.from(
                                { length: 10 },
                                (_, i) =>
                                    [
                                        firstObjectTime + i * objectInterval,
                                        getX(i),
                                        192,
                                    ] as const,
                            ),
                        },
                    ],
                }),
            ).toEqual([null, ...zeros(9)]);
        });
    });

    describe("Fast jumps that one finger could still make", () => {
        const fastInterval = 130;
        const count = 20;

        // Every touch lifts just early enough for one finger to reach the next object.
        const createFastTouches = (
            positions: readonly Vector2[],
            withFlicks: boolean,
        ) =>
            createTouches(count, (i) => {
                const time = firstObjectTime + i * fastInterval;
                const { x } = positions[i];
                const nextX = positions[i + 1]?.x ?? x;

                return {
                    cursor: 0,
                    path: [
                        [time, x, 192],
                        [time + 60, x, 192],
                        [
                            time + 80,
                            withFlicks ? x + (nextX - x) * 0.2 : x,
                            192,
                        ],
                    ],
                    up: time + 85,
                };
            });

        const calculateFast = (
            positions: readonly Vector2[],
            withFlicks: boolean,
        ) =>
            calculate({
                positions,
                interval: fastInterval,
                touches: createFastTouches(positions, withFlicks),
            });

        test("They need two fingers without flicks", () => {
            const jumps = createJumps(count);

            expect(calculateFast(jumps, true)).toEqual([
                null,
                ...zeros(count - 1),
            ]);

            expect(calculateFast(jumps, false)).toEqual([
                null,
                ...new Array<number>(count - 1).fill(1),
            ]);
        });

        test("Flicks are expected after objects that are close together", () => {
            // Two objects at every position, so that every jump starts from a short burst.
            const bursts = Array.from(
                { length: count },
                (_, i) => new Vector2(getX(Math.floor(i / 2)), 192),
            );

            expect(calculateFast(bursts, true)).toEqual([
                null,
                ...zeros(count - 1),
            ]);

            // Only the jumps need two fingers, not the objects within a burst.
            expect(calculateFast(bursts, false)).toEqual([
                null,
                ...Array.from({ length: count - 1 }, (_, i) => i % 2),
            ]);
        });

        test("Flicks are not expected after sliders", () => {
            const positions = Array.from(
                { length: count },
                (_, i) => new Vector2(i % 2 === 0 ? 50 : 450, 192),
            );

            expect(
                calculate({
                    positions,
                    sliders: positions
                        .map((_, i) => i)
                        .filter((i) => i % 2 === 0),
                    touches: positions.map(({ x }, i) => {
                        const time = firstObjectTime + i * interval;

                        return i % 2 === 0
                            ? {
                                  cursor: 0,
                                  path: [
                                      [time, x, 192],
                                      [time + 100, x + 100, 192],
                                      [time + 150, x + 100, 192],
                                  ],
                                  up: time + 155,
                              }
                            : {
                                  cursor: 0,
                                  path: [[time, x, 192]],
                                  up: time + 85,
                              };
                    }),
                }),
            ).toEqual([null, ...zeros(count - 1)]);
        });
    });

    test("Jumps that are far away in time are not evidence", () => {
        const { maxSurroundingTime } = TwoHandLikelihoodCalculator;

        // One finger could make every jump, but a jump needs enough other jumps near it.
        const calculateHops = (objectInterval: number) =>
            calculate({
                positions: createJumps(10),
                interval: objectInterval,
                touches: createTouches(10, (i) =>
                    createHop(0, i, objectInterval),
                ),
            });

        expect(calculateHops(maxSurroundingTime / 4)[5]).toBe(0);
        expect(calculateHops(maxSurroundingTime * 0.9)[5]).toBeNull();
    });

    describe("Unknown jumps that are too easy to matter", () => {
        const count = 4;

        const isTooEasy = (
            objectInterval: number,
            options: Partial<CreateReplayOptions> = {},
        ) => {
            const { beatmap, data } = createReplay({
                positions: createJumps(count),
                interval: objectInterval,
                // Lifting early leaves enough time to travel, so that the finger is never in a hurry.
                touches: createTouches(count, (i) => ({
                    ...createHop(0, i, objectInterval),
                    up: firstObjectTime + i * objectInterval + 20,
                })),
                ...options,
            });

            const calculator = new TwoHandLikelihoodCalculator(
                beatmap,
                new AimingTouchFinder(beatmap, data).find(),
            );

            return calculator.isTooEasyToMatter(2);
        };

        // The jumps are 300 osu!pixels long.
        const limit = 300 / TwoHandLikelihoodCalculator.maxEasySpeed;

        test("Only slow jumps are", () => {
            expect(isTooEasy(limit + 5)).toBe(true);
            expect(isTooEasy(limit - 5)).toBe(false);
        });

        test("Speed-changing mods are considered", () => {
            const mods = new ModMap();
            mods.set(new ModDoubleTime());

            expect(isTooEasy(limit * 1.5 + 5, { mods })).toBe(true);
            expect(isTooEasy(limit * 1.5 - 5, { mods })).toBe(false);
        });

        test("Jumps that look like they needed a second finger are not", () => {
            expect(
                isTooEasy(interval, {
                    touches: createTouches(count, (i) => ({
                        ...createHop(0, i),
                        up: firstObjectTime + (i + 1) * interval - 5,
                    })),
                }),
            ).toBe(false);
        });

        test("Objects without a touch are not", () => {
            expect(isTooEasy(interval, { misses: [2] })).toBe(false);
        });

        test("Close objects are not", () => {
            expect(
                isTooEasy(interval, {
                    positions: new Array<Vector2>(count).fill(
                        new Vector2(100, 192),
                    ),
                    touches: createTouches(count, (i) => ({
                        ...createHop(0, i),
                        path: [[firstObjectTime + i * interval, 100, 192]],
                    })),
                }),
            ).toBe(false);
        });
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
