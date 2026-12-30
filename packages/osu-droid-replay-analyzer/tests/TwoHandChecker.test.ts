import { describe, expect, test } from "vitest";
import { Vector2 } from "@rian8337/osu-base";
import {
    HighStrainSection,
    IExtendedDroidDifficultyAttributes,
} from "@rian8337/osu-rebalance-difficulty-calculator";
import { ReplayAnalyzer, TwoHandChecker } from "../src";
import {
    createReplay,
    CreateReplayOptions,
    firstObjectTime,
    ReplayTouch,
} from "./helpers/createReplay";

describe("Test two-hand check", () => {
    const interval = 200;
    const objectCount = 10;

    // Every object is a jump away from the previous one.
    const getX = (index: number) => (index % 2 === 0 ? 100 : 400);
    const getTime = (index: number) => firstObjectTime + index * interval;

    const positions = Array.from(
        { length: objectCount },
        (_, i) => new Vector2(getX(i), 192),
    );

    const createTouches = (create: (index: number) => ReplayTouch) =>
        positions.map((_, i) => create(i));

    const drag: ReplayTouch = {
        cursor: 0,
        path: positions.map((p, i) => [getTime(i), p.x, p.y] as const),
    };

    const alternatingTouches = createTouches((i) => ({
        cursor: i % 2,
        path: [[getTime(i), getX(i), 192]],
        up: getTime(i + 1) + 50,
    }));

    const createAttributes = (difficultAimSections?: HighStrainSection[]) =>
        ({
            difficultAimSections,
        }) as unknown as IExtendedDroidDifficultyAttributes;

    // All objects are equally difficult. The first one is left out, as there is no jump to it to judge.
    const attributes = createAttributes([
        {
            firstObjectIndex: 1,
            lastObjectIndex: objectCount - 1,
            sumStrain: objectCount - 1,
        },
    ]);

    const check = (options: Partial<CreateReplayOptions>) => {
        const { beatmap, data } = createReplay({
            positions,
            touches: [],
            interval,
            ...options,
        });

        return new TwoHandChecker(beatmap, attributes, data).check();
    };

    test("One finger dragging with taps on the side", () => {
        const { twoHandIndex, likelihoods } = check({
            touches: [
                drag,
                ...createTouches((i) => ({
                    cursor: 1,
                    path: [[getTime(i), 500, 380]],
                    up: getTime(i) + 50,
                })),
            ],
        });

        expect(twoHandIndex).toBe(0);
        expect(likelihoods).toHaveLength(objectCount);
    });

    test("Alternating fingers", () => {
        const { twoHandIndex, likelihoods } = check({
            touches: alternatingTouches,
        });

        expect(twoHandIndex).toBe(1);
        expect(likelihoods).toEqual([
            null,
            ...new Array<number>(objectCount - 1).fill(1),
        ]);
    });

    test("One finger whose index is shifted by a resting finger", () => {
        const { twoHandIndex, likelihoods } = check({
            touches: [
                { cursor: 0, path: [[500, 500, 380]], up: getTime(4) + 100 },
                ...createTouches((i) => {
                    const time = getTime(i);
                    const x = getX(i);

                    return {
                        cursor: i < 5 ? 1 : 0,
                        path: [
                            [time, x, 192],
                            [time + 60, x, 192],
                            [time + 80, x + (getX(i + 1) - x) * 0.2, 192],
                        ],
                        up: time + 85,
                    };
                }),
            ],
        });

        expect(twoHandIndex).toBeLessThan(0.2);
        expect(likelihoods[5]).toBeLessThan(0.5);
    });

    test("Easy jumps that are too isolated to judge do not count", () => {
        const slowInterval = 1800;
        const getSlowTime = (index: number) =>
            firstObjectTime + index * slowInterval;

        const checkSlow = (cursor: number, heldUntil: number) =>
            check({
                interval: slowInterval,
                touches: createTouches((i) => ({
                    cursor: i === 5 ? cursor : 0,
                    path: [[getSlowTime(i), getX(i), 192]],
                    up: getSlowTime(i) + (i === 4 ? heldUntil : 85),
                })),
            });

        // The fifth touch is still down when the sixth one starts, so the jumps to and from the sixth object needed
        // another finger. All other jumps have too few jumps around them.
        const overlapping = checkSlow(1, slowInterval + 50);

        expect(overlapping.likelihoods.filter((l) => l === null)).toHaveLength(
            objectCount - 2,
        );
        expect(overlapping.twoHandIndex).toBe(1);

        // Only the jump that was dragged can be judged.
        const dragged = check({
            interval: slowInterval,
            touches: createTouches((i) => ({
                cursor: 0,
                path:
                    i === 4
                        ? [
                              [getSlowTime(4), getX(4), 192],
                              [getSlowTime(5), getX(5), 192],
                          ]
                        : [[getSlowTime(i), getX(i), 192]],
                up: getSlowTime(i === 4 ? 5 : i) + 85,
            })).filter((_, i) => i !== 5),
        });

        expect(dragged.likelihoods.filter((l) => l === null)).toHaveLength(
            objectCount - 1,
        );
        expect(dragged.twoHandIndex).toBe(0);
    });

    test("Nothing is measured when every object was missed", () => {
        expect(
            check({ touches: [drag], misses: positions.map((_, i) => i) }),
        ).toEqual({
            twoHandIndex: 1,
            likelihoods: new Array<null>(objectCount).fill(null),
        });
    });

    describe("Replays that cannot be checked", () => {
        const unmeasured = { twoHandIndex: 1, likelihoods: [] };

        test("Attributes without difficult aim sections", () => {
            const { beatmap, data } = createReplay({
                positions,
                touches: [drag],
            });

            expect(
                new TwoHandChecker(beatmap, createAttributes(), data).check(),
            ).toEqual(unmeasured);
        });

        test("Replays without a result for each object", () => {
            expect(check({ touches: [drag], replayVersion: 0 })).toEqual(
                unmeasured,
            );
        });

        test("Replays of a different beatmap", () => {
            const { beatmap, data } = createReplay({
                positions,
                touches: [drag],
            });

            data.hitObjectData.pop();

            expect(
                new TwoHandChecker(beatmap, attributes, data).check(),
            ).toEqual(unmeasured);
        });
    });

    test("Replay analyzer stores the index", () => {
        const { beatmap, data } = createReplay({ positions, touches: [drag] });
        const analyzer = new ReplayAnalyzer({
            map: beatmap,
            difficultyAttributes: attributes,
        });

        expect(analyzer.twoHandIndex).toBe(1);
        expect(analyzer.hasBeenCheckedFor2Hand).toBe(false);

        analyzer.data = data;
        analyzer.checkFor2Hand();

        expect(analyzer.twoHandIndex).toBe(0);
        expect(analyzer.hasBeenCheckedFor2Hand).toBe(true);
    });
});
