import { describe, expect, test } from "vitest";
import {
    BeatmapDecoder,
    ModClassic,
    ModDoubleTime,
    ModFlashlight,
    ModMap,
    ModNoFail,
} from "@rian8337/osu-base";
import { OsuDifficultyCalculator } from "../src";
import { readFileSync } from "fs";
import { join } from "path";

const calculator = new OsuDifficultyCalculator();
const beatmapPath = join(process.cwd(), "tests", "files", "beatmaps");

const testDiffCalc = (
    name: string,
    ratings: Readonly<{
        noMod: Readonly<{
            aim: number;
            speed: number;
            reading: number;
            total: number;
        }>;
        doubleTime: Readonly<{
            aim: number;
            speed: number;
            reading: number;
            total: number;
        }>;
        flashlight: number;
    }>,
) => {
    const data = readFileSync(join(beatmapPath, `${name}.osu`), {
        encoding: "utf-8",
    });

    const beatmap = new BeatmapDecoder().decode(data).result;

    test("No mod difficulty", () => {
        const noModAttributes = calculator.calculate(beatmap);

        expect
            .soft(noModAttributes.aimDifficulty)
            .toBeCloseTo(ratings.noMod.aim, 5);

        expect
            .soft(noModAttributes.speedDifficulty)
            .toBeCloseTo(ratings.noMod.speed, 5);

        expect.soft(noModAttributes.flashlightDifficulty).toBe(0);
        expect
            .soft(noModAttributes.readingDifficulty)
            .toBeCloseTo(ratings.noMod.reading, 5);

        expect
            .soft(noModAttributes.starRating)
            .toBeCloseTo(ratings.noMod.total, 6);

        const str = `${noModAttributes.starRating.toFixed(
            2,
        )} stars (${noModAttributes.aimDifficulty.toFixed(
            2,
        )} aim, ${noModAttributes.speedDifficulty.toFixed(2)} speed, 0.00 flashlight, ${noModAttributes.readingDifficulty.toFixed(2)} reading)`;

        expect.soft(noModAttributes.toString()).toBe(str);
    });

    test("Double Time difficulty", () => {
        const mods = new ModMap();
        mods.set(new ModDoubleTime());

        const doubleTimeAttributes = calculator.calculate(beatmap, mods);

        expect
            .soft(doubleTimeAttributes.aimDifficulty)
            .toBeCloseTo(ratings.doubleTime.aim, 5);

        expect
            .soft(doubleTimeAttributes.speedDifficulty)
            .toBeCloseTo(ratings.doubleTime.speed, 5);

        expect.soft(doubleTimeAttributes.flashlightDifficulty).toBe(0);

        expect
            .soft(doubleTimeAttributes.readingDifficulty)
            .toBeCloseTo(ratings.doubleTime.reading, 5);

        expect
            .soft(doubleTimeAttributes.starRating)
            .toBeCloseTo(ratings.doubleTime.total, 6);
    });

    test("Flashlight difficulty calculation", () => {
        const mods = new ModMap();
        mods.set(new ModFlashlight());

        const flashlightAttributes = calculator.calculate(beatmap, mods);

        expect
            .soft(flashlightAttributes.flashlightDifficulty)
            .toBeCloseTo(ratings.flashlight, 5);
    });
};

test("Test difficulty adjustment mod retention", () => {
    const retainedMods = calculator.retainDifficultyAdjustmentMods([
        new ModDoubleTime(),
        new ModFlashlight(),
        new ModNoFail(),
    ]);

    expect(retainedMods.length).toBe(2);
    expect(retainedMods[0]).toBeInstanceOf(ModDoubleTime);
    expect(retainedMods[1]).toBeInstanceOf(ModFlashlight);
});

test("Test Classic mod does not alter difficulty with default settings", () => {
    const data = readFileSync(
        join(beatmapPath, "Kenji Ninuma - DISCOPRINCE (peppy) [Normal].osu"),
        { encoding: "utf-8" },
    );

    const beatmap = new BeatmapDecoder().decode(data).result;
    const noModAttributes = calculator.calculate(beatmap);

    const mods = new ModMap();
    mods.set(new ModClassic());

    const classicAttributes = calculator.calculate(beatmap, mods);

    expect(classicAttributes.starRating).toBeCloseTo(
        noModAttributes.starRating,
        10,
    );
    expect(classicAttributes.maxCombo).toBe(noModAttributes.maxCombo);
});

test("Test timed difficulty calculation", () => {
    const data = readFileSync(
        join(beatmapPath, "Kenji Ninuma - DISCOPRINCE (peppy) [Normal].osu"),
        { encoding: "utf-8" },
    );

    const beatmap = new BeatmapDecoder().decode(data).result;
    const timedAttributes = calculator.calculateTimed(beatmap);

    expect(timedAttributes.length).toBe(beatmap.hitObjects.objects.length);

    // Regression test: `attributes.hitCircleCount`/`sliderCount`/`spinnerCount`/`maxCombo` must
    // be progressive (as of each entry's own object index), not the whole map's totals. Every
    // hit object is exactly one circle, slider, or spinner, so the three counts must sum to
    // exactly `index + 1` at every entry - this holds regardless of the sample beatmap's actual
    // composition, and would fail immediately if these fields were whole-map totals instead
    // (every entry would sum to the same, full object count).
    timedAttributes.forEach((entry, index) => {
        const { hitCircleCount, sliderCount, spinnerCount } = entry.attributes;

        expect(hitCircleCount + sliderCount + spinnerCount).toBe(index + 1);
    });

    // maxCombo must never decrease, and must actually grow across the beatmap (not stay
    // constant, which is what a whole-map/non-progressive value would look like).
    for (let i = 1; i < timedAttributes.length; ++i) {
        expect(timedAttributes[i].attributes.maxCombo).toBeGreaterThanOrEqual(
            timedAttributes[i - 1].attributes.maxCombo,
        );
    }

    expect(timedAttributes.at(-1)!.attributes.maxCombo).toBeGreaterThan(
        timedAttributes[0].attributes.maxCombo,
    );
});

describe("Test difficulty calculation sample beatmap 1", () => {
    testDiffCalc(
        "YOASOBI - Love Letter (ohm002) [Please accept my overflowing emotions.]",
        {
            noMod: {
                aim: 2.525195545118824,
                speed: 1.5603692775613627,
                reading: 0.6890026038179342,
                total: 4.308663317550681,
            },
            doubleTime: {
                aim: 3.691851541793044,
                speed: 2.393487645515487,
                reading: 1.7213808649995719,
                total: 6.454601283899479,
            },
            flashlight: 1.6041045253933082,
        },
    );
});

describe("Test difficulty calculation sample beatmap 2", () => {
    testDiffCalc("Kenji Ninuma - DISCOPRINCE (peppy) [Normal]", {
        noMod: {
            aim: 1.2765241845283124,
            speed: 0.8944600294674802,
            reading: 0.6212214898352766,
            total: 2.2730128438864377,
        },
        doubleTime: {
            aim: 1.8045523714174947,
            speed: 1.3042743793457905,
            reading: 0.6240015977197506,
            total: 3.192614516994056,
        },
        flashlight: 0.41281274009674057,
    });
});

describe("Test difficulty calculation sample beatmap 3", () => {
    testDiffCalc(
        "sphere - HIGH POWERED (TV Size) (Azunyan-) [POWER OVERLOAD EXPERT]",
        {
            noMod: {
                aim: 3.2044982008464395,
                speed: 3.0795110484932327,
                reading: 1.2064113165545711,
                total: 6.2731323422569165,
            },
            doubleTime: {
                aim: 4.546382763304304,
                speed: 4.681809656888029,
                reading: 2.157258727883228,
                total: 9.263089695483476,
            },
            flashlight: 1.8623334664301103,
        },
    );
});

describe("Test difficulty calculation sample beatmap 4", () => {
    testDiffCalc("Ocelot - KAEDE (Hollow Wings) [EX EX]", {
        noMod: {
            aim: 4.907511969780516,
            speed: 1.3209235273341864,
            reading: 0.9185895313162018,
            total: 7.928531608790376,
        },
        doubleTime: {
            aim: 6.170105339571529,
            speed: 1.9473351233452703,
            reading: 3.1330682359790267,
            total: 10.28886352490534,
        },
        flashlight: 3.2693469282903846,
    });
});

describe("Test difficulty calculation sample beatmap 5", () => {
    testDiffCalc(
        "m1dlet - Tell Me Why Speedcore Is So Awesome (None1637) [DROID Ultimate PP CS32 x2]",
        {
            noMod: {
                aim: 41.11178983306558,
                speed: 11.344729920193503,
                reading: 10.26631210756171,
                total: 66.56647766631681,
            },
            doubleTime: {
                aim: 48.293154899828046,
                speed: 15.843432661638321,
                reading: 20.29842584599056,
                total: 79.50949084095492,
            },
            flashlight: 39.344951362753086,
        },
    );
});

describe("Test difficulty calculation sample beatmap 6", () => {
    testDiffCalc("negativeOD", {
        noMod: {
            aim: 0,
            speed: 0.06843847602043751,
            reading: 0,
            total: 0.11000124921408852,
        },
        doubleTime: {
            aim: 0,
            speed: 0.08381967251188711,
            reading: 0,
            total: 0.134723465821623,
        },
        flashlight: 0,
    });
});

describe("Test difficulty calculation sample beatmap 7", () => {
    testDiffCalc("Camellia - crystallized (-ckopoctb-) [Emilia's C9H13NO3]", {
        noMod: {
            aim: 5.5312671569919205,
            speed: 2.588178248492643,
            reading: 1.3446195089060842,
            total: 9.128109084252339,
        },
        doubleTime: {
            aim: 7.175785972096934,
            speed: 3.9147411504222593,
            reading: 3.7417773212829717,
            total: 12.346507701417464,
        },
        flashlight: 3.3751002307228193,
    });
});
