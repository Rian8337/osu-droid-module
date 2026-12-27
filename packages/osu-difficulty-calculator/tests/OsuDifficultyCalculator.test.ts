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
                aim: 2.5689872536692917,
                speed: 1.6067737610214845,
                reading: 0.6702350973356827,
                total: 4.502964782686812,
            },
            doubleTime: {
                aim: 3.586781417586257,
                speed: 2.4330227489025735,
                reading: 1.4776999306931493,
                total: 6.44863305656299,
            },
            flashlight: 1.6008693071588762,
        },
    );
});

describe("Test difficulty calculation sample beatmap 2", () => {
    testDiffCalc("Kenji Ninuma - DISCOPRINCE (peppy) [Normal]", {
        noMod: {
            aim: 1.3319101471227266,
            speed: 0.9312869958154305,
            reading: 0.5701519561896039,
            total: 2.414307899715623,
        },
        doubleTime: {
            aim: 1.840782025809944,
            speed: 1.3397653199492379,
            reading: 0.534341910471822,
            total: 3.3363624387378046,
        },
        flashlight: 0.40884336612390054,
    });
});

describe("Test difficulty calculation sample beatmap 3", () => {
    testDiffCalc(
        "sphere - HIGH POWERED (TV Size) (Azunyan-) [POWER OVERLOAD EXPERT]",
        {
            noMod: {
                aim: 3.200421505952102,
                speed: 3.076998133715102,
                reading: 1.1146534306276505,
                total: 6.417969818054708,
            },
            doubleTime: {
                aim: 4.4889504057556024,
                speed: 4.650934297925206,
                reading: 1.989668672198395,
                total: 9.387318650029181,
            },
            flashlight: 1.8550096676245036,
        },
    );
});

describe("Test difficulty calculation sample beatmap 4", () => {
    testDiffCalc("Ocelot - KAEDE (Hollow Wings) [EX EX]", {
        noMod: {
            aim: 4.772519573539153,
            speed: 1.3575245286123976,
            reading: 0.8565696748812119,
            total: 7.913124410519036,
        },
        doubleTime: {
            aim: 6.009389204560616,
            speed: 1.9721345489869853,
            reading: 2.976495883475944,
            total: 10.26299829291871,
        },
        flashlight: 2.9591686949109857,
    });
});

describe("Test difficulty calculation sample beatmap 5", () => {
    testDiffCalc(
        "m1dlet - Tell Me Why Speedcore Is So Awesome (None1637) [DROID Ultimate PP CS32 x2]",
        {
            noMod: {
                aim: 41.10036107861498,
                speed: 9.43800692690861,
                reading: 10.37986271865157,
                total: 68.13087203492489,
            },
            doubleTime: {
                aim: 47.65905372579978,
                speed: 13.194138543419175,
                reading: 24.505470505526056,
                total: 81.43862563286274,
            },
            flashlight: 39.3735653005381,
        },
    );
});

describe("Test difficulty calculation sample beatmap 6", () => {
    testDiffCalc("negativeOD", {
        noMod: {
            aim: 0,
            speed: 0.0726997248963158,
            reading: 0,
            total: 0.11984652300612499,
        },
        doubleTime: {
            aim: 0,
            speed: 0.08903861521834222,
            reading: 0,
            total: 0.1467814144058657,
        },
        flashlight: 0,
    });
});

describe("Test difficulty calculation sample beatmap 7", () => {
    testDiffCalc("Camellia - crystallized (-ckopoctb-) [Emilia's C9H13NO3]", {
        noMod: {
            aim: 5.250396829330823,
            speed: 2.643811344843926,
            reading: 1.362267402352303,
            total: 8.947029833323322,
        },
        doubleTime: {
            aim: 6.61685804567474,
            speed: 3.9563243641959525,
            reading: 3.9995838497107155,
            total: 12.008001893918149,
        },
        flashlight: 4.127333920549358,
    });
});
