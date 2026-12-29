import { describe, expect, test } from "vitest";
import {
    ModDoubleTime,
    ModHardRock,
    ModMap,
    Vector2,
} from "@rian8337/osu-base";
import { AimingTouchFinder } from "../src/analysis/AimingTouchFinder";
import { FlickDetector } from "../src/analysis/FlickDetector";
import { createReplay, ReplayTouch } from "./helpers/createReplay";

describe("Test detecting a flick toward the next object", () => {
    // The next object is at the lower right, so that a missing vertical flip changes the direction.
    const positions = [new Vector2(100, 100), new Vector2(300, 300)];

    /**
     * Checks the touch that hits the first object at 1000 ms and lifts at 1080 ms.
     */
    const isFlick = (path: ReplayTouch["path"], mods?: ModMap) => {
        const { beatmap, data } = createReplay({
            positions,
            touches: [{ cursor: 0, path, up: 1080 }],
            mods,
        });

        const [touch] = new AimingTouchFinder(beatmap, data).find();
        const [previous, current] = beatmap.hitObjects.objects;

        return new FlickDetector(beatmap).isFlick(previous, current, touch!);
    };

    test("Moving toward the next object while lifting", () => {
        expect(
            isFlick([
                [1000, 100, 100],
                [1050, 100, 100],
                [1075, 130, 130],
            ]),
        ).toBe(true);
    });

    test("Moving toward the next object until the moment of lifting", () => {
        expect(
            isFlick([
                [1000, 100, 100],
                [1050, 100, 100],
                [1080, 130, 130],
            ]),
        ).toBe(true);
    });

    test("Staying still", () => {
        expect(isFlick([[1000, 100, 100]])).toBe(false);
        expect(
            isFlick([
                [1000, 100, 100],
                [1075, 100, 100],
            ]),
        ).toBe(false);
    });

    test("Moving away from the next object", () => {
        expect(
            isFlick([
                [1000, 100, 100],
                [1050, 100, 100],
                [1075, 70, 70],
            ]),
        ).toBe(false);
    });

    test("Moving sideways", () => {
        expect(
            isFlick([
                [1000, 100, 100],
                [1050, 100, 100],
                [1075, 130, 70],
            ]),
        ).toBe(false);
    });

    test("Moving far, but only roughly toward the next object", () => {
        // About 45 degrees off. Most of the movement is still in the direction of the next object.
        expect(
            isFlick([
                [1000, 100, 100],
                [1050, 100, 100],
                [1075, 200, 100],
            ]),
        ).toBe(false);
    });

    test("Moving toward the next object long before lifting", () => {
        expect(
            isFlick([
                [900, 70, 70],
                [950, 100, 100],
                [1075, 100, 100],
            ]),
        ).toBe(false);
    });

    test("Cursor positions are flipped with Hard Rock", () => {
        const mods = new ModMap();
        mods.set(new ModHardRock());

        expect(
            isFlick(
                [
                    [1000, 100, 100],
                    [1050, 100, 100],
                    [1075, 130, 130],
                ],
                mods,
            ),
        ).toBe(true);
    });

    test("Time is measured as the player experiences it", () => {
        const { window } = FlickDetector;
        const mods = new ModMap();
        mods.set(new ModDoubleTime());

        // The movement is over before the window starts, unless the window covers 1.5 times as much of the replay.
        const path: ReplayTouch["path"] = [
            [1000, 100, 100],
            [1075 - window * 1.4, 100, 100],
            [1075 - window * 1.1, 130, 130],
            [1075, 130, 130],
        ];

        expect(isFlick(path)).toBe(false);
        expect(isFlick(path, mods)).toBe(true);
    });
});
