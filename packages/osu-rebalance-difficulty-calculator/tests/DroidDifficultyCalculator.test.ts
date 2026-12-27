import { describe, expect, test } from "vitest";
import {
    BeatmapDecoder,
    ModAutopilot,
    ModDoubleTime,
    ModFlashlight,
    ModHidden,
    ModMap,
    ModNoFail,
    ModRelax,
} from "@rian8337/osu-base";
import {
    DroidDifficultyCalculator,
    ExtendedDroidDifficultyAttributes,
} from "../src";
import { readFileSync } from "fs";
import { join } from "path";

const calculator = new DroidDifficultyCalculator();
const beatmapPath = join(process.cwd(), "tests", "files", "beatmaps");

const testDiffCalc = (
    name: string,
    ratings: Readonly<{
        noMod: Readonly<{
            aim: number;
            tap: number;
            rhythm: number;
            reading: number;
            total: number;
        }>;
        doubleTime: Readonly<{
            aim: number;
            tap: number;
            rhythm: number;
            reading: number;
            total: number;
        }>;
        hidden: Readonly<{
            aim: number;
            tap: number;
            rhythm: number;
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
            .soft(noModAttributes.tapDifficulty)
            .toBeCloseTo(ratings.noMod.tap, 5);

        expect
            .soft(noModAttributes.rhythmDifficulty)
            .toBeCloseTo(ratings.noMod.rhythm, 5);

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
        )} aim, ${noModAttributes.tapDifficulty.toFixed(
            2,
        )} tap, ${noModAttributes.rhythmDifficulty.toFixed(
            2,
        )} rhythm, ${noModAttributes.flashlightDifficulty.toFixed(
            2,
        )} flashlight, ${noModAttributes.readingDifficulty.toFixed(2)} reading)`;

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
            .soft(doubleTimeAttributes.tapDifficulty)
            .toBeCloseTo(ratings.doubleTime.tap, 5);

        expect
            .soft(doubleTimeAttributes.rhythmDifficulty)
            .toBeCloseTo(ratings.doubleTime.rhythm, 5);

        expect.soft(doubleTimeAttributes.flashlightDifficulty).toBe(0);

        expect
            .soft(doubleTimeAttributes.readingDifficulty)
            .toBeCloseTo(ratings.doubleTime.reading, 5);

        expect
            .soft(doubleTimeAttributes.starRating)
            .toBeCloseTo(ratings.doubleTime.total, 6);
    });

    test("Hidden difficulty", () => {
        const mods = new ModMap();
        mods.set(new ModHidden());

        const hiddenAttributes = calculator.calculate(beatmap, mods);

        expect
            .soft(hiddenAttributes.aimDifficulty)
            .toBeCloseTo(ratings.hidden.aim, 5);

        expect
            .soft(hiddenAttributes.tapDifficulty)
            .toBeCloseTo(ratings.hidden.tap, 5);

        expect
            .soft(hiddenAttributes.rhythmDifficulty)
            .toBeCloseTo(ratings.hidden.rhythm, 5);

        expect.soft(hiddenAttributes.flashlightDifficulty).toBe(0);

        expect
            .soft(hiddenAttributes.readingDifficulty)
            .toBeCloseTo(ratings.hidden.reading, 5);

        expect
            .soft(hiddenAttributes.starRating)
            .toBeCloseTo(ratings.hidden.total, 6);
    });

    test("Autopilot aim difficulty calculation", () => {
        const mods = new ModMap();
        mods.set(new ModAutopilot());

        const autopilotAttributes = calculator.calculate(beatmap, mods);

        expect.soft(autopilotAttributes.aimDifficulty).toBe(0);
    });

    test("Relax tap and rhythm difficulty calculation", () => {
        const mods = new ModMap();
        mods.set(new ModRelax());

        const relaxAttributes = calculator.calculate(beatmap, mods);

        expect.soft(relaxAttributes.tapDifficulty).toBe(0);
        expect.soft(relaxAttributes.rhythmDifficulty).toBe(0);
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
                aim: 1.611823550035364,
                tap: 1.4400847871121425,
                rhythm: 0.9333054406261815,
                reading: 0.21534227206141102,
                total: 3.142449543829862,
            },
            doubleTime: {
                aim: 2.3597187153196497,
                tap: 2.1414609825625037,
                rhythm: 1.2376980555746697,
                reading: 1.3473574137845803,
                total: 4.753357542425589,
            },
            hidden: {
                aim: 1.611823550035364,
                tap: 1.4400847871121425,
                rhythm: 0.9333054406261815,
                reading: 1.7668594442230798,
                total: 3.7551390958247217,
            },
            flashlight: 0.8084972311670593,
        },
    );
});

describe("Test difficulty calculation sample beatmap 2", () => {
    testDiffCalc("Kenji Ninuma - DISCOPRINCE (peppy) [Normal]", {
        noMod: {
            aim: 0.8215763945881867,
            tap: 0.888050485791926,
            rhythm: 0.6144939987729362,
            reading: 0,
            total: 1.7566180376642864,
        },
        doubleTime: {
            aim: 1.0999637388929997,
            tap: 1.298008008515071,
            rhythm: 0.8391881637371296,
            reading: 0,
            total: 2.4787406630440296,
        },
        hidden: {
            aim: 0.8215763945881867,
            tap: 0.888050485791926,
            rhythm: 0.6144939987729362,
            reading: 1.3029676830854553,
            total: 2.450026841910963,
        },
        flashlight: 0.22579334526887188,
    });
});

describe("Test difficulty calculation sample beatmap 3", () => {
    testDiffCalc(
        "sphere - HIGH POWERED (TV Size) (Azunyan-) [POWER OVERLOAD EXPERT]",
        {
            noMod: {
                aim: 1.8754490264818604,
                tap: 2.973144761702706,
                rhythm: 1.2497870031412892,
                reading: 0.6564425850312843,
                total: 5.257779240021768,
            },
            doubleTime: {
                aim: 2.6429996176870856,
                tap: 4.290745197251786,
                rhythm: 1.5138922786367834,
                reading: 1.4393363034999975,
                total: 7.5950998203802085,
            },
            hidden: {
                aim: 1.8754490264818604,
                tap: 2.973144761702706,
                rhythm: 1.2497870031412892,
                reading: 1.8637622250681127,
                total: 5.512766735754687,
            },
            flashlight: 0.9136021006842081,
        },
    );
});

describe("Test difficulty calculation sample beatmap 4", () => {
    testDiffCalc("Ocelot - KAEDE (Hollow Wings) [EX EX]", {
        noMod: {
            aim: 2.3458709869900205,
            tap: 1.3200003457084835,
            rhythm: 0.7660843798109929,
            reading: 0.2202097267507231,
            total: 4.069751310835413,
        },
        doubleTime: {
            aim: 3.1860639686328804,
            tap: 1.9450743993437862,
            rhythm: 1.033114963493977,
            reading: 2.2845441939071662,
            total: 6.02619253032039,
        },
        hidden: {
            aim: 2.3458709869900205,
            tap: 1.3200003457084835,
            rhythm: 0.7660843798109929,
            reading: 1.5555341796450386,
            total: 4.3265053451736595,
        },
        flashlight: 1.7338420489571755,
    });
});

describe("Test difficulty calculation sample beatmap 5", () => {
    testDiffCalc(
        "m1dlet - Tell Me Why Speedcore Is So Awesome (None1637) [DROID Ultimate PP CS32 x2]",
        {
            noMod: {
                aim: 9.45422164786273,
                tap: 8.351774593718998,
                rhythm: 1.6959729732285824,
                reading: 7.099122081391905,
                total: 19.548047954038406,
            },
            doubleTime: {
                aim: 10.705406854663462,
                tap: 11.992449197885547,
                rhythm: 1.8605371039628729,
                reading: 11.333753978116755,
                total: 26.3780915549023,
            },
            hidden: {
                aim: 9.45422164786273,
                tap: 8.351774593718998,
                rhythm: 1.6959729732285824,
                reading: 7.747416170779184,
                total: 19.914835509606675,
            },
            flashlight: 7.264155222303724,
        },
    );
});

describe("Test difficulty calculation sample beatmap 6", () => {
    testDiffCalc("negativeOD", {
        noMod: {
            aim: 0,
            tap: 0.06843847602043751,
            rhythm: 0,
            reading: 0,
            total: 0.11379735592156094,
        },
        doubleTime: {
            aim: 0,
            tap: 0.08381967251188711,
            rhythm: 0,
            reading: 0,
            total: 0.13937272804285508,
        },
        hidden: {
            aim: 0,
            tap: 0.06843847602043751,
            rhythm: 0,
            reading: 0,
            total: 0.11379735592156094,
        },
        flashlight: 0,
    });
});

describe("Test difficulty calculation sample beatmap 7", () => {
    testDiffCalc("Camellia - crystallized (-ckopoctb-) [Emilia's C9H13NO3]", {
        noMod: {
            aim: 2.3212205094858662,
            tap: 2.5640426291799736,
            rhythm: 1.3873224674771434,
            reading: 0.28401642937784943,
            total: 5.0256588329881975,
        },
        doubleTime: {
            aim: 3.4703266305145823,
            tap: 3.87008065194887,
            rhythm: 1.7411771942519765,
            reading: 2.7902903462640873,
            total: 7.984045102825481,
        },
        hidden: {
            aim: 2.3212205094858662,
            tap: 2.5640426291799736,
            rhythm: 1.3873224674771434,
            reading: 2.161418677103257,
            total: 5.47965992767237,
        },
        flashlight: 1.5895414747242178,
    });
});

describe("Test difficult aim sections", () => {
    const beatmap = new BeatmapDecoder().decode(
        readFileSync(
            join(
                beatmapPath,
                "Kenji Ninuma - DISCOPRINCE (peppy) [Normal].osu",
            ),
            { encoding: "utf-8" },
        ),
    ).result;

    test("Sections are within the beatmap and do not overlap", () => {
        const sections = calculator.calculate(beatmap).difficultAimSections!;
        let previousLastIndex = -1;

        expect(sections.length).toBeGreaterThan(0);

        for (const section of sections) {
            expect(section.firstObjectIndex).toBeGreaterThan(previousLastIndex);
            expect(section.lastObjectIndex).toBeGreaterThanOrEqual(
                section.firstObjectIndex,
            );
            expect(section.sumStrain).toBeGreaterThan(0);

            previousLastIndex = section.lastObjectIndex;
        }

        expect(previousLastIndex).toBeLessThan(
            beatmap.hitObjects.objects.length,
        );
    });

    test("There are no sections with Autopilot", () => {
        const mods = new ModMap();
        mods.set(new ModAutopilot());

        expect(
            calculator.calculate(beatmap, mods).difficultAimSections,
        ).toEqual([]);
    });

    test("Sections are restored from cached attributes", () => {
        const attributes = calculator.calculate(beatmap);

        expect(
            new ExtendedDroidDifficultyAttributes(
                attributes.toCacheableAttributes(),
            ).difficultAimSections,
        ).toEqual(attributes.difficultAimSections);
    });

    test("Attributes cached without sections do not have them", () => {
        const cachedAttributes = calculator
            .calculate(beatmap)
            .toCacheableAttributes();

        delete cachedAttributes.difficultAimSections;

        expect(
            new ExtendedDroidDifficultyAttributes(cachedAttributes)
                .difficultAimSections,
        ).toBeUndefined();
    });
});
