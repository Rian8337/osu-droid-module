import {
    BeatmapDecoder,
    ModDoubleTime,
    ModFlashlight,
    ModMap,
} from "@rian8337/osu-base";
import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, test } from "vitest";
import {
    DroidDifficultyCalculator,
    DroidOneHandDifficultyAttributes,
    DroidTwoHandUtils,
} from "../../src";

const beatmap = new BeatmapDecoder().decode(
    readFileSync(
        join(
            process.cwd(),
            "tests",
            "files",
            "beatmaps",
            "sphere - HIGH POWERED (TV Size) (Azunyan-) [POWER OVERLOAD EXPERT].osu",
        ),
        { encoding: "utf-8" },
    ),
).result;

// Double Time and Flashlight together make aim, flashlight and reading all differ between one and two hands. Reading
// only differs at high approach rates, which Double Time reaches.
const mods = new ModMap();
mods.set(new ModDoubleTime());
mods.set(new ModFlashlight());

const attributes = new DroidDifficultyCalculator().calculate(beatmap, mods);
const oneHand = attributes.oneHand!;
const keys = Object.keys(oneHand) as (keyof DroidOneHandDifficultyAttributes)[];

describe("Test blending of one-hand and two-hand difficulty", () => {
    test("An index of 1 gives the two-hand values", () => {
        const blended = DroidTwoHandUtils.blend(attributes, 1);

        for (const key of keys) {
            expect.soft(blended[key], key).toBe(attributes[key]);
        }

        expect(blended.starRating).toBe(attributes.starRating);
        expect(blended.twoHandIndex).toBe(1);
    });

    test("An index of 0 gives the one-hand values", () => {
        const blended = DroidTwoHandUtils.blend(attributes, 0);

        for (const key of keys) {
            expect.soft(blended[key], key).toBe(oneHand[key]);
        }

        expect(blended.starRating).toBeGreaterThan(attributes.starRating);
        expect(blended.twoHandIndex).toBe(0);
    });

    test("An index in between gives values in between", () => {
        const low = DroidTwoHandUtils.blend(attributes, 1);
        const middle = DroidTwoHandUtils.blend(attributes, 0.5);
        const high = DroidTwoHandUtils.blend(attributes, 0);

        for (const key of [
            "aimDifficulty",
            "flashlightDifficulty",
            "readingDifficulty",
            "starRating",
        ] as const) {
            expect.soft(middle[key], key).toBeGreaterThan(low[key]);
            expect.soft(middle[key], key).toBeLessThan(high[key]);
        }

        // The other values can be lower with one hand.
        for (const key of keys) {
            expect
                .soft(middle[key], key)
                .toBeGreaterThan(Math.min(low[key], high[key]));
            expect
                .soft(middle[key], key)
                .toBeLessThan(Math.max(low[key], high[key]));
        }

        expect(middle.twoHandIndex).toBe(0.5);
    });

    test("Attributes without one-hand values are two-handed", () => {
        const blended = DroidTwoHandUtils.blend(
            { ...attributes.toCacheableAttributes(), oneHand: undefined },
            0,
        );

        expect(blended).toEqual({
            ...DroidTwoHandUtils.blend(attributes, 1),
            twoHandIndex: 0,
        });
    });

    test("The index is limited", () => {
        const blend = (index: number) =>
            DroidTwoHandUtils.blend(attributes, index);

        expect(blend(-1)).toEqual(blend(0));
        expect(blend(2)).toEqual(blend(1));
        expect(blend(NaN)).toEqual(blend(1));
    });
});
