import { describe, expect, test } from "vitest";
import {
    Accuracy,
    Beatmap,
    HitResult,
    ModMap,
    ObjectTypes,
    PathType,
    Slider,
    SliderPath,
    TimingControlPoint,
    Vector2,
} from "@rian8337/osu-base";
import { IExtendedDroidDifficultyAttributes } from "@rian8337/osu-difficulty-calculator";
import { ReplayVersions } from "@rian8337/osu-droid-replay";
import { IExtendedDroidDifficultyAttributes as IRebalanceExtendedDroidDifficultyAttributes } from "@rian8337/osu-rebalance-difficulty-calculator";
import {
    CursorData,
    MovementType,
    RebalanceSliderCheeseChecker,
    ReplayV3Data,
    SliderCheeseChecker,
} from "../src";

describe("Test slider cheese check of nested objects passed before a late head hit", () => {
    const sliderStartTime = 1000;
    const sliderStartX = 100;
    const sliderY = 100;

    const createBeatmap = () => {
        const beatmap = new Beatmap();
        beatmap.difficulty.od = 5;
        // Ticks every 12.5 osu!pixels so that some are passed shortly after the slider starts.
        beatmap.difficulty.sliderTickRate = 8;

        // With a slider velocity of 1, the ball moves 1 osu!pixel per millisecond.
        beatmap.controlPoints.timing.add(
            new TimingControlPoint({
                time: 0,
                msPerBeat: 100,
                timeSignature: 4,
            }),
        );

        beatmap.hitObjects.add(
            new Slider({
                startTime: sliderStartTime,
                position: new Vector2(sliderStartX, sliderY),
                repeatCount: 0,
                nodeSamples: [],
                path: new SliderPath({
                    pathType: PathType.Linear,
                    controlPoints: [new Vector2(0), new Vector2(300, 0)],
                    expectedDistance: 300,
                }),
                tickDistanceMultiplier: 1,
                type: ObjectTypes.Slider,
            }),
        );

        return beatmap.createDroidPlayableBeatmap(new ModMap());
    };

    const beatmap = createBeatmap();
    const slider = beatmap.hitObjects.objects[0] as Slider;
    const { radius } = slider;
    const { mehWindow } = slider.head.hitWindow!;

    const getBallX = (time: number) => sliderStartX + (time - sliderStartTime);

    /**
     * Creates cursor data that presses at `pressX` when the head is hit, then catches up with the ball and follows it
     * until the slider ends.
     */
    const createCursorData = (headHitTime: number, pressX: number) => {
        const time = [headHitTime];
        const x = [pressX];
        const id = [MovementType.Down];

        for (let t = headHitTime + 8; t <= slider.endTime; t += 8) {
            time.push(t);
            x.push(getBallX(t));
            id.push(MovementType.Move);
        }

        time.push(slider.endTime + 10);
        x.push(getBallX(slider.endTime));
        id.push(MovementType.Up);

        return new CursorData({
            size: time.length,
            time,
            x,
            y: time.map(() => sliderY),
            id,
        });
    };

    const createData = (
        accuracy: number,
        pressX: number,
        replayVersion: number = ReplayVersions.latest,
    ) => {
        const headHitTime = sliderStartTime + accuracy;

        return new ReplayV3Data({
            accuracy: new Accuracy({ n300: 1, n100: 0, n50: 0, nmiss: 0 }),
            convertedMods: new ModMap(),
            cursorMovement: [createCursorData(headHitTime, pressX)],
            fileName: "",
            folderName: "",
            hash: "",
            hit100k: 0,
            hit300k: 0,
            hitObjectData: [
                {
                    accuracy,
                    result: HitResult.Great,
                    tickset: new Array<boolean>(
                        slider.nestedHitObjects.length - 1,
                    ).fill(true),
                },
            ],
            isFullCombo: true,
            maxCombo: slider.nestedHitObjects.length,
            playerName: "",
            rank: "S",
            replayVersion,
            score: 0,
            time: new Date(0),
        });
    };

    const attributes = {
        difficultSliders: [{ index: 0, difficultyRating: 1 }],
        sliderFactor: 0.5,
        mods: new ModMap(),
    };

    const checkers = [
        [
            "live",
            (data: ReplayV3Data) =>
                new SliderCheeseChecker(
                    beatmap,
                    data,
                    attributes as unknown as IExtendedDroidDifficultyAttributes,
                ).check(),
        ],
        [
            "rebalance",
            (data: ReplayV3Data) =>
                new RebalanceSliderCheeseChecker(
                    beatmap,
                    data,
                    attributes as unknown as IRebalanceExtendedDroidDifficultyAttributes,
                ).check(),
        ],
    ] as const;

    test("Preconditions", () => {
        expect(slider.velocity).toBeCloseTo(1);
        expect(slider.nestedHitObjects[1].startTime).toBe(
            sliderStartTime + 12.5,
        );
        expect(radius * 2.5).toBeLessThan(mehWindow);
    });

    describe.each(checkers)("%s", (_, check) => {
        test("Passed nested objects are not cheesed when the cursor and the nested objects are in the follow area", () => {
            // The ball is 1.5 radii away from the head, with the press halfway in between.
            const accuracy = Math.round(radius * 1.5);
            const pressX = sliderStartX + radius * 0.75;

            expect(check(createData(accuracy, pressX))).toBe(1);
        });

        test("Passed nested objects are cheesed when the cursor is outside the follow area", () => {
            // The press is on the head, but 2.25 radii away from the ball.
            const accuracy = Math.round(radius * 2.5);
            const pressX = sliderStartX + radius * 0.25;

            expect(check(createData(accuracy, pressX))).toBeLessThan(1);
        });

        test("Passed nested objects are cheesed when one of them is outside the follow area", () => {
            // The press is within the follow area, but the first tick is more than 2 radii behind the ball.
            const accuracy = Math.round(radius * 2 + 20);
            const pressX = sliderStartX + radius * 0.9;

            expect(
                getBallX(sliderStartTime + accuracy) - pressX,
            ).toBeLessThanOrEqual(radius * 2);
            expect(
                getBallX(sliderStartTime + accuracy) -
                    slider.nestedHitObjects[1].stackedPosition.x,
            ).toBeGreaterThan(radius * 2);

            expect(check(createData(accuracy, pressX))).toBeLessThan(1);
        });
    });
});
