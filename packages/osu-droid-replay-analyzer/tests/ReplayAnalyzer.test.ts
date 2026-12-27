import { describe, expect, test } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import {
    Accuracy,
    Beatmap,
    Circle,
    DroidHitWindow,
    HitResult,
    ModEasy,
    ModHardRock,
    ModMap,
    ObjectTypes,
    PathType,
    Slider,
    SliderPath,
    Vector2,
} from "@rian8337/osu-base";
import { IExtendedDroidDifficultyAttributes } from "@rian8337/osu-difficulty-calculator";
import { ReplayVersions } from "@rian8337/osu-droid-replay";
import { ReplayAnalyzer, ReplayV3Data } from "../src";

const replay = readFileSync(
    join(process.cwd(), "tests", "files", "replay.odr"),
);

const analyze = async (file: Buffer) => {
    const analyzer = new ReplayAnalyzer();
    analyzer.originalODR = file;

    return analyzer.analyze();
};

describe("Test replay analysis", () => {
    test("Complete replay", async () => {
        const analyzer = await analyze(replay);

        expect(analyzer.data).not.toBeNull();
        expect(analyzer.data?.isReplayV3()).toBe(true);
        expect((analyzer.data as ReplayV3Data).playerName).toBe("Rian8337");
    });

    test.each([0.02, 0.5, 0.9])(
        "Replay truncated inside its data entry (%s of the file)",
        async (fraction) => {
            const analyzer = await analyze(
                replay.subarray(0, Math.floor(replay.length * fraction)),
            );

            expect(analyzer.data).toBeNull();
        },
    );
});

describe("Test hit window with difficulty-adjusting mods", () => {
    // Easy halves OD 7 to 3.5. Applying it twice would give 1.75, whose wider meh window lets a slider
    // break through as a hit.
    const correctMehWindow = new DroidHitWindow(3.5).mehWindow;
    const doubleAppliedMehWindow = new DroidHitWindow(1.75).mehWindow;
    const sliderBreakAccuracy = Math.round(
        (correctMehWindow + doubleAppliedMehWindow) / 2,
    );

    const createMods = () => {
        const mods = new ModMap();
        mods.set(new ModEasy());

        return mods;
    };

    const createBeatmap = () => {
        const beatmap = new Beatmap();
        beatmap.difficulty.od = 7;

        beatmap.hitObjects.add(
            new Circle({ startTime: 1000, position: new Vector2(100) }),
        );

        beatmap.hitObjects.add(
            new Circle({ startTime: 2000, position: new Vector2(100) }),
        );

        beatmap.hitObjects.add(
            new Slider({
                startTime: 3000,
                position: new Vector2(100),
                repeatCount: 0,
                nodeSamples: [],
                path: new SliderPath({
                    pathType: PathType.Linear,
                    controlPoints: [new Vector2(0), new Vector2(400, 0)],
                    expectedDistance: 400,
                }),
                tickDistanceMultiplier: 1,
                type: ObjectTypes.Slider,
            }),
        );

        return beatmap;
    };

    const createData = () =>
        new ReplayV3Data({
            accuracy: new Accuracy({ n300: 2, n100: 0, n50: 1, nmiss: 0 }),
            convertedMods: createMods(),
            cursorMovement: [],
            fileName: "",
            folderName: "",
            hash: "",
            hit100k: 0,
            hit300k: 0,
            // The circles are hit early, so only the slider head can contribute to the positive average.
            hitObjectData: [
                { accuracy: -10, result: HitResult.Great, tickset: [] },
                { accuracy: -10, result: HitResult.Great, tickset: [] },
                {
                    accuracy: sliderBreakAccuracy,
                    result: HitResult.Meh,
                    tickset: [true],
                },
            ],
            isFullCombo: false,
            maxCombo: 0,
            playerName: "",
            rank: "D",
            replayVersion: ReplayVersions.latest,
            score: 0,
            time: new Date(0),
        });

    const createAnalyzer = (
        map: Beatmap | ReturnType<Beatmap["createDroidPlayableBeatmap"]>,
    ) => {
        const analyzer = new ReplayAnalyzer({ map });
        analyzer.data = createData();

        return analyzer;
    };

    test("Preconditions", () => {
        expect(sliderBreakAccuracy).toBeGreaterThan(correctMehWindow);
        expect(sliderBreakAccuracy).toBeLessThanOrEqual(doubleAppliedMehWindow);
    });

    test("Playable beatmap does not get its mods applied again", () => {
        const analyzer = createAnalyzer(
            createBeatmap().createDroidPlayableBeatmap(createMods()),
        );

        expect(analyzer.calculateHitError()?.positiveAvg).toBe(0);
    });

    test("Non-playable beatmap gets the replay's mods applied", () => {
        const analyzer = createAnalyzer(createBeatmap());

        expect(analyzer.calculateHitError()?.positiveAvg).toBe(0);
    });

    test("Reassigning the beatmap discards the previous playable beatmap", () => {
        // OD 7 with the replay's Easy gives OD 3.5, so the slider head counts as a slider break.
        const analyzer = createAnalyzer(createBeatmap());

        expect(analyzer.calculateHitError()?.positiveAvg).toBe(0);

        // OD 3.5 with the replay's Easy gives OD 1.75, so the slider head counts as a hit.
        const widerBeatmap = createBeatmap();
        widerBeatmap.difficulty.od = 3.5;
        analyzer.beatmap = widerBeatmap;

        expect(analyzer.calculateHitError()?.positiveAvg).toBe(
            sliderBreakAccuracy,
        );
    });
});

describe("Test slider head hit window in old replays", () => {
    const createBeatmap = () => {
        const beatmap = new Beatmap();
        beatmap.difficulty.od = 7;

        // A slider shorter than its meh window.
        beatmap.hitObjects.add(
            new Slider({
                startTime: 1000,
                position: new Vector2(100),
                repeatCount: 0,
                nodeSamples: [],
                path: new SliderPath({
                    pathType: PathType.Linear,
                    controlPoints: [new Vector2(0), new Vector2(5, 0)],
                    expectedDistance: 5,
                }),
                tickDistanceMultiplier: 1,
                type: ObjectTypes.Slider,
            }),
        );

        return beatmap.createDroidPlayableBeatmap(new ModMap());
    };

    const beatmap = createBeatmap();
    const slider = beatmap.hitObjects.objects[0] as Slider;
    const { mehWindow } = slider.head.hitWindow!;

    // Earlier than the meh window allows.
    const earlyHeadAccuracy = -Math.ceil(mehWindow) - 10;

    const createAnalyzer = (replayVersion: number) => {
        const analyzer = new ReplayAnalyzer({ map: createBeatmap() });

        analyzer.data = new ReplayV3Data({
            accuracy: new Accuracy({ n300: 0, n100: 0, n50: 1, nmiss: 0 }),
            convertedMods: new ModMap(),
            cursorMovement: [],
            fileName: "",
            folderName: "",
            hash: "",
            hit100k: 0,
            hit300k: 0,
            hitObjectData: [
                {
                    accuracy: earlyHeadAccuracy,
                    result: HitResult.Meh,
                    tickset: [true],
                },
            ],
            isFullCombo: false,
            maxCombo: 0,
            playerName: "",
            rank: "D",
            replayVersion,
            score: 0,
            time: new Date(0),
        });

        return analyzer;
    };

    test("Preconditions", () => {
        expect(slider.duration).toBeLessThan(mehWindow);
    });

    test("Before replay version 6, an early head counts as hit", () => {
        const analyzer = createAnalyzer(5);

        expect(analyzer.calculateHitError()?.negativeAvg).toBe(
            earlyHeadAccuracy,
        );
        expect(analyzer.obtainSliderHitInformation()?.head.obtained).toBe(1);
    });

    test("From replay version 6, an early head counts as a slider break", () => {
        const analyzer = createAnalyzer(6);

        expect(analyzer.calculateHitError()?.negativeAvg).toBe(0);
        expect(analyzer.obtainSliderHitInformation()?.head.obtained).toBe(0);
    });
});

describe("Test cursor positions of old replays", () => {
    // Written by osu-droid-replay's `tests/files/java/replays/WriteReplays.java`. The first cursor touches down at
    // (200, 150): on the screen in replay version 1, and on the playfield in version 2.
    const readReplay = (version: number) =>
        readFileSync(
            join(
                process.cwd(),
                "tests",
                "files",
                `replay-v${version.toString()}.odr`,
            ),
        );

    // The screen was 1024x600, with the 820x570 playfield centered in it.
    const playfieldX = ((200 - 102) * 512) / 820;
    const playfieldY = ((150 - 15) * 384) / 570;
    const flippedPlayfieldY = ((600 - 150 - 15) * 384) / 570;

    const createBeatmap = () => {
        const beatmap = new Beatmap();

        beatmap.hitObjects.add(
            new Circle({ startTime: 1000, position: new Vector2(256, 192) }),
        );

        return beatmap;
    };

    const createHardRockMods = () => {
        const mods = new ModMap();
        mods.set(new ModHardRock());

        return mods;
    };

    const firstTouch = async (analyzer: ReplayAnalyzer, version: number) => {
        analyzer.originalODR = readReplay(version);
        await analyzer.analyze();

        return analyzer.data!.cursorMovement[0].occurrenceGroups[0].down
            .position;
    };

    test("Replay version 1 positions are converted from screen space", async () => {
        const position = await firstTouch(new ReplayAnalyzer(), 1);

        expect(position.x).toBeCloseTo(playfieldX);
        expect(position.y).toBeCloseTo(playfieldY);
    });

    test("Replay version 1 positions have the Hard Rock flip undone when the beatmap has Hard Rock", async () => {
        const analyzer = new ReplayAnalyzer({
            map: createBeatmap().createDroidPlayableBeatmap(
                createHardRockMods(),
            ),
        });

        const position = await firstTouch(analyzer, 1);

        expect(position.x).toBeCloseTo(playfieldX);
        expect(position.y).toBeCloseTo(flippedPlayfieldY);
    });

    test("Replay version 1 positions have the Hard Rock flip undone when the difficulty attributes have Hard Rock", async () => {
        const analyzer = new ReplayAnalyzer({
            map: createBeatmap(),
            difficultyAttributes: {
                mods: createHardRockMods(),
            } as unknown as IExtendedDroidDifficultyAttributes,
        });

        const position = await firstTouch(analyzer, 1);

        expect(position.y).toBeCloseTo(flippedPlayfieldY);
    });

    test("Replay version 1 positions keep the flip when Hard Rock is not known", async () => {
        const analyzer = new ReplayAnalyzer({ map: createBeatmap() });

        const position = await firstTouch(analyzer, 1);

        expect(position.y).toBeCloseTo(playfieldY);
    });

    test("Replay version 2 positions are already in playfield space", async () => {
        const analyzer = new ReplayAnalyzer({
            map: createBeatmap().createDroidPlayableBeatmap(
                createHardRockMods(),
            ),
        });

        const position = await firstTouch(analyzer, 2);

        expect(position).toEqual(new Vector2(200, 150));
    });
});
