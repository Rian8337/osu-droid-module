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
        flicks: boolean,
        objectInterval = interval,
    ): ReplayTouch => {
        const time = firstObjectTime + index * objectInterval;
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

    test("A shifted index without flicks is unknown", () => {
        expect(
            calculate({
                positions: createJumps(10),
                touches: createTouches(10, (i) =>
                    createHop(i < 5 ? 1 : 0, i, false),
                ),
            }),
        ).toEqual(new Array<null>(10).fill(null));
    });

    test("Two aiming fingers that are down together are never a shifted index", () => {
        // Cursor 0 rests while cursor 1 presses the first object, so nothing that aims held the lower index then. After
        // that, cursor 1 stays down on the even objects while cursor 0 taps the odd ones.
        expect(
            calculate({
                positions: createJumps(8),
                touches: [
                    { cursor: 0, path: [[500, 250, 380]], up: 1050 },
                    ...[1, 3, 5, 7].map((i) => createHop(0, i, false)),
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
                createHop(2, 2, false),
                createHop(1, 3, false),
            ],
            misses: [1, 4],
        });

        expect(likelihoods[3]).toBe(1);
    });

    test("Drags do not count against flicks", () => {
        // Every touch is dragged up and down over three objects, then flicks sideways to the next three.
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
                const { x } = createPosition(first);
                const nextX = createPosition(first + 3).x;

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
                        [lastTime + 60, x, 50],
                        [lastTime + 80, x + (nextX - x) * 0.2, 50],
                    ],
                    up: lastTime + 85,
                };
            }),
        });

        // An object in the middle, where a new touch starts.
        expect(likelihoods[15]).toBe(0);
    });

    test("Following a slider is not a flick", () => {
        // Every slider points to the next object, and is followed until its end.
        const positions = Array.from(
            { length: 10 },
            (_, i) => new Vector2(i % 2 === 0 ? 50 : 350, 192),
        );

        expect(
            calculate({
                positions,
                sliders: positions.map((_, i) => i).filter((i) => i % 2 === 0),
                touches: positions.map((p, i) => {
                    const time = firstObjectTime + i * interval;

                    return {
                        cursor: 0,
                        path:
                            i % 2 === 0
                                ? [
                                      [time, p.x, p.y],
                                      [time + 150, p.x + 100, p.y],
                                  ]
                                : [[time, p.x, p.y]],
                        up: time + 155,
                    };
                }),
            }),
        ).toEqual(new Array<null>(10).fill(null));
    });

    describe("The same index among frequent changes", () => {
        // Object 6 is hit by the finger that hit object 5, while the other finger moves aside and stays down. The
        // fingers alternate again after it.
        const calculateLikelihoods = (withFlicks: boolean) =>
            calculate({
                positions: createJumps(12),
                touches: createTouches(12, (i) => {
                    const cursor = (i < 6 ? i : i + 1) % 2;
                    const time = firstObjectTime + i * interval;
                    const x = getX(i);

                    if (i === 4) {
                        return {
                            cursor,
                            path: [
                                [time, x, 192],
                                [time + interval, 250, 192],
                            ],
                            up: time + interval * 2 + 50,
                        };
                    }

                    if (i === 5) {
                        return createHop(cursor, i, withFlicks);
                    }

                    if (!withFlicks) {
                        return createHeld(cursor, i);
                    }

                    // Moves toward the next object only after the other finger has pressed it.
                    return {
                        cursor,
                        path: [
                            [time, x, 192],
                            [time + interval + 20, x, 192],
                            [
                                time + interval + 40,
                                x + (getX(i + 1) - x) * 0.2,
                                192,
                            ],
                        ],
                        up: time + interval + 50,
                    };
                }),
            });

        test("Flicks do not outweigh the changes", () => {
            const likelihoods = calculateLikelihoods(true);
            const [same] = likelihoods.splice(6, 1);

            expect(same).toBeGreaterThan(0.5);
            expect(same).toBeLessThan(1);
            expect(likelihoods).toEqual([
                null,
                ...new Array<number>(10).fill(1),
            ]);
        });

        test("It is unknown without flicks", () => {
            expect(calculateLikelihoods(false)[6]).toBeNull();
        });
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

        // Every object is hit by a new touch of the same cursor, which flicks to the next object.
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

        test.each([
            ["Close objects", 40],
            ["Jumps", 300],
        ])(
            "%s are unknown when one finger cannot press again",
            (_, distance) => {
                expect(calculateTaps(distance, minPressInterval * 0.8)).toEqual(
                    unknown,
                );

                expect(calculateTaps(distance, minPressInterval)).toEqual([
                    null,
                    ...zeros(9),
                ]);
            },
        );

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

    test("Jumps that are far away in time are not evidence", () => {
        const { maxSurroundingTime } = TwoHandLikelihoodCalculator;

        // Every jump flicks, but a jump needs enough other jumps near it.
        const calculateHops = (objectInterval: number) =>
            calculate({
                positions: createJumps(10),
                interval: objectInterval,
                touches: createTouches(10, (i) =>
                    createHop(0, i, true, objectInterval),
                ),
            });

        expect(calculateHops(maxSurroundingTime / 4)[5]).toBe(0);
        expect(calculateHops(maxSurroundingTime * 0.9)[5]).toBeNull();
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
