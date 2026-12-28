import { describe, expect, test } from "vitest";
import {
    Beatmap,
    BeatmapDecoder,
    DroidPlayableBeatmap,
    ModAutopilot,
    ModDoubleTime,
    ModFlashlight,
    ModHidden,
    ModMap,
    ModNoFail,
    ModRelax,
    PlayableBeatmap,
} from "@rian8337/osu-base";
import {
    DroidDifficultyCalculator,
    DroidDifficultyHitObject,
    DroidTwoHandUtils,
    ExtendedDroidDifficultyAttributes,
} from "../src";
import { Skill } from "../src/base/Skill";
import { readFileSync } from "fs";
import { join } from "path";

const calculator = new DroidDifficultyCalculator();
const beatmapPath = join(process.cwd(), "tests", "files", "beatmaps");

type ModRatings = Readonly<{
    tap: number;
    rhythm: number;
    twoHand: Readonly<{ aim: number; reading: number; total: number }>;
    oneHand: Readonly<{ aim: number; reading: number; total: number }>;
}>;

const expectRatings = (
    attributes: ExtendedDroidDifficultyAttributes,
    { tap, rhythm, twoHand, oneHand }: ModRatings,
) => {
    const expectClose = (
        name: string,
        actual: number | undefined,
        expected: number,
        digits = 5,
    ) => {
        expect.soft(actual, name).toBeCloseTo(expected, digits);
    };

    expectClose("tap", attributes.tapDifficulty, tap);
    expectClose("rhythm", attributes.rhythmDifficulty, rhythm);

    expectClose("twoHand.aim", attributes.aimDifficulty, twoHand.aim);
    expectClose(
        "twoHand.reading",
        attributes.readingDifficulty,
        twoHand.reading,
    );
    expectClose("twoHand.total", attributes.starRating, twoHand.total, 6);

    expectClose("oneHand.aim", attributes.oneHand?.aimDifficulty, oneHand.aim);
    expectClose(
        "oneHand.reading",
        attributes.oneHand?.readingDifficulty,
        oneHand.reading,
    );

    expectClose(
        "oneHand.total",
        DroidTwoHandUtils.blend(attributes, 0).starRating,
        oneHand.total,
        6,
    );

    expect.soft(attributes.flashlightDifficulty).toBe(0);
    expect.soft(attributes.oneHand?.flashlightDifficulty).toBe(0);
};

const testDiffCalc = (
    name: string,
    ratings: Readonly<{
        noMod: ModRatings;
        doubleTime: ModRatings;
        hidden: ModRatings;
        flashlight: Readonly<{ twoHand: number; oneHand: number }>;
    }>,
) => {
    const data = readFileSync(join(beatmapPath, `${name}.osu`), {
        encoding: "utf-8",
    });
    const beatmap = new BeatmapDecoder().decode(data).result;

    test("No mod difficulty", () => {
        const noModAttributes = calculator.calculate(beatmap);

        expectRatings(noModAttributes, ratings.noMod);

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

        expectRatings(doubleTimeAttributes, ratings.doubleTime);
    });

    test("Hidden difficulty", () => {
        const mods = new ModMap();
        mods.set(new ModHidden());

        const hiddenAttributes = calculator.calculate(beatmap, mods);

        expectRatings(hiddenAttributes, ratings.hidden);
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
            .toBeCloseTo(ratings.flashlight.twoHand, 5);

        expect
            .soft(
                flashlightAttributes.oneHand?.flashlightDifficulty,
                "oneHand.flashlight",
            )
            .toBeCloseTo(ratings.flashlight.oneHand, 5);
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
                tap: 1.4400847871121425,
                rhythm: 0.9333054406261815,
                twoHand: {
                    aim: 1.6726106034677142,
                    reading: 0.20080770411465962,
                    total: 3.2136088998895533,
                },
                oneHand: {
                    aim: 1.791912294143326,
                    reading: 0.20080770411465962,
                    total: 3.3602121004464593,
                },
            },
            doubleTime: {
                tap: 2.1414609825625037,
                rhythm: 1.2376980555746697,
                twoHand: {
                    aim: 2.386191428573017,
                    reading: 1.1544255714074452,
                    total: 4.7338711195328855,
                },
                oneHand: {
                    aim: 2.6531447435192854,
                    reading: 1.3428543336493057,
                    total: 5.086805724733683,
                },
            },
            hidden: {
                tap: 1.4400847871121425,
                rhythm: 0.9333054406261815,
                twoHand: {
                    aim: 1.6726106034677142,
                    reading: 1.6693944186592675,
                    total: 3.7168261028504888,
                },
                oneHand: {
                    aim: 1.791912294143326,
                    reading: 1.6693944186592675,
                    total: 3.904610984701564,
                },
            },
            flashlight: {
                twoHand: 0.8084972311670593,
                oneHand: 0.862134028639081,
            },
        },
    );
});

describe("Test difficulty calculation sample beatmap 2", () => {
    testDiffCalc("Kenji Ninuma - DISCOPRINCE (peppy) [Normal]", {
        noMod: {
            tap: 0.888050485791926,
            rhythm: 0.6144939987729362,
            twoHand: {
                aim: 0.8344629723282573,
                reading: 0,
                total: 1.7687570530009815,
            },
            oneHand: {
                aim: 0.8348578051339262,
                reading: 0,
                total: 1.7691327934476482,
            },
        },
        doubleTime: {
            tap: 1.298008008515071,
            rhythm: 0.8391881637371296,
            twoHand: {
                aim: 1.111181239495961,
                reading: 0,
                total: 2.488079337089193,
            },
            oneHand: {
                aim: 1.1179326810526973,
                reading: 0,
                total: 2.493765901535473,
            },
        },
        hidden: {
            tap: 0.888050485791926,
            rhythm: 0.6144939987729362,
            twoHand: {
                aim: 0.8344629723282573,
                reading: 1.231188734213621,
                total: 2.368238658034641,
            },
            oneHand: {
                aim: 0.8348578051339262,
                reading: 1.231188734213621,
                total: 2.4558807914174956,
            },
        },
        flashlight: {
            twoHand: 0.22579334526887188,
            oneHand: 0.22915524844778284,
        },
    });
});

describe("Test difficulty calculation sample beatmap 3", () => {
    testDiffCalc(
        "sphere - HIGH POWERED (TV Size) (Azunyan-) [POWER OVERLOAD EXPERT]",
        {
            noMod: {
                tap: 2.973144761702706,
                rhythm: 1.2497870031412892,
                twoHand: {
                    aim: 1.9266679015217891,
                    reading: 0.6121358668753737,
                    total: 5.282243850384522,
                },
                oneHand: {
                    aim: 2.1606127352415454,
                    reading: 0.6121358668753737,
                    total: 5.421071018148883,
                },
            },
            doubleTime: {
                tap: 4.290745197251786,
                rhythm: 1.5138922786367834,
                twoHand: {
                    aim: 2.6715293278214163,
                    reading: 1.2331857216595647,
                    total: 7.588390739614427,
                },
                oneHand: {
                    aim: 3.1721625981460813,
                    reading: 1.4201575445354062,
                    total: 7.893965759807812,
                },
            },
            hidden: {
                tap: 2.973144761702706,
                rhythm: 1.2497870031412892,
                twoHand: {
                    aim: 1.9266679015217891,
                    reading: 1.7595489035472762,
                    total: 5.493208504289222,
                },
                oneHand: {
                    aim: 2.1606127352415454,
                    reading: 1.7595489035472762,
                    total: 5.659936865683037,
                },
            },
            flashlight: {
                twoHand: 0.9136021006842081,
                oneHand: 1.0198916111740195,
            },
        },
    );
});

describe("Test difficulty calculation sample beatmap 4", () => {
    testDiffCalc("Ocelot - KAEDE (Hollow Wings) [EX EX]", {
        noMod: {
            tap: 1.3200003457084835,
            rhythm: 0.7660843798109929,
            twoHand: {
                aim: 2.394161864305687,
                reading: 0.20534662901633496,
                total: 4.142713878948518,
            },
            oneHand: {
                aim: 2.836464069253899,
                reading: 0.20534662901633496,
                total: 4.828123614340647,
            },
        },
        doubleTime: {
            tap: 1.9450743993437862,
            rhythm: 1.033114963493977,
            twoHand: {
                aim: 3.2291954676910803,
                reading: 1.806898833089823,
                total: 5.860575778321912,
            },
            oneHand: {
                aim: 3.9515802917457354,
                reading: 2.28382083493268,
                total: 7.0478307065591075,
            },
        },
        hidden: {
            tap: 1.3200003457084835,
            rhythm: 0.7660843798109929,
            twoHand: {
                aim: 2.394161864305687,
                reading: 1.4698314060181434,
                total: 4.350189888624418,
            },
            oneHand: {
                aim: 2.836464069253899,
                reading: 1.4698314060181434,
                total: 5.006644068587379,
            },
        },
        flashlight: {
            twoHand: 1.7338420489571755,
            oneHand: 2.1876862628261353,
        },
    });
});

describe("Test difficulty calculation sample beatmap 5", () => {
    testDiffCalc(
        "m1dlet - Tell Me Why Speedcore Is So Awesome (None1637) [DROID Ultimate PP CS32 x2]",
        {
            noMod: {
                tap: 8.351774593718998,
                rhythm: 1.6959729732285824,
                twoHand: {
                    aim: 9.460191677885366,
                    reading: 6.619121799940998,
                    total: 19.31973841194768,
                },
                oneHand: {
                    aim: 16.332351926434576,
                    reading: 6.622072159220393,
                    total: 28.504575063626866,
                },
            },
            doubleTime: {
                tap: 11.992449197885547,
                rhythm: 1.8605371039628729,
                twoHand: {
                    aim: 10.673321426722076,
                    reading: 9.593141045191068,
                    total: 25.180077794970195,
                },
                oneHand: {
                    aim: 18.764795263010132,
                    reading: 10.920137960342805,
                    total: 34.68199185980679,
                },
            },
            hidden: {
                tap: 8.351774593718998,
                rhythm: 1.6959729732285824,
                twoHand: {
                    aim: 9.460191677885366,
                    reading: 7.245262854783065,
                    total: 19.63163706775223,
                },
                oneHand: {
                    aim: 16.332351926434576,
                    reading: 7.247997572464229,
                    total: 28.66098225820581,
                },
            },
            flashlight: {
                twoHand: 7.264155222303724,
                oneHand: 9.827712756795597,
            },
        },
    );
});

describe("Test difficulty calculation sample beatmap 6", () => {
    testDiffCalc("negativeOD", {
        noMod: {
            tap: 0.06843847602043751,
            rhythm: 0,
            twoHand: { aim: 0, reading: 0, total: 0.11379735592156094 },
            oneHand: { aim: 0, reading: 0, total: 0.11379735592156094 },
        },
        doubleTime: {
            tap: 0.08381967251188711,
            rhythm: 0,
            twoHand: { aim: 0, reading: 0, total: 0.13937272804285508 },
            oneHand: { aim: 0, reading: 0, total: 0.13937272804285508 },
        },
        hidden: {
            tap: 0.06843847602043751,
            rhythm: 0,
            twoHand: { aim: 0, reading: 0, total: 0.11379735592156094 },
            oneHand: { aim: 0, reading: 0, total: 0.11379735592156094 },
        },
        flashlight: { twoHand: 0, oneHand: 0 },
    });
});

describe("Test difficulty calculation sample beatmap 7", () => {
    testDiffCalc("Camellia - crystallized (-ckopoctb-) [Emilia's C9H13NO3]", {
        noMod: {
            tap: 2.5640426291799736,
            rhythm: 1.3873224674771434,
            twoHand: {
                aim: 2.374355595574544,
                reading: 0.2651176728367535,
                total: 5.074408985493496,
            },
            oneHand: {
                aim: 2.6776159114835223,
                reading: 0.2651176728367535,
                total: 5.379835111306325,
            },
        },
        doubleTime: {
            tap: 3.87008065194887,
            rhythm: 1.7411771942519765,
            twoHand: {
                aim: 3.4413354070869175,
                reading: 2.2110683712808696,
                total: 7.736488228427035,
            },
            oneHand: {
                aim: 4.087120547079715,
                reading: 2.7867396332922105,
                total: 8.532492195103028,
            },
        },
        hidden: {
            tap: 2.5640426291799736,
            rhythm: 1.3873224674771434,
            twoHand: {
                aim: 2.374355595574544,
                reading: 2.042262690247736,
                total: 5.449527406086947,
            },
            oneHand: {
                aim: 2.6776159114835223,
                reading: 2.042262690247736,
                total: 5.775409498850359,
            },
        },
        flashlight: {
            twoHand: 1.5895414747242178,
            oneHand: 1.7982009718906509,
        },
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

describe("Test one-hand difficulty", () => {
    const beatmaps = [
        "YOASOBI - Love Letter (ohm002) [Please accept my overflowing emotions.]",
        "Kenji Ninuma - DISCOPRINCE (peppy) [Normal]",
        "sphere - HIGH POWERED (TV Size) (Azunyan-) [POWER OVERLOAD EXPERT]",
        "Ocelot - KAEDE (Hollow Wings) [EX EX]",
        "m1dlet - Tell Me Why Speedcore Is So Awesome (None1637) [DROID Ultimate PP CS32 x2]",
        "negativeOD",
        "Camellia - crystallized (-ckopoctb-) [Emilia's C9H13NO3]",
    ].map((name) => ({
        name,
        beatmap: new BeatmapDecoder().decode(
            readFileSync(join(beatmapPath, `${name}.osu`), {
                encoding: "utf-8",
            }),
        ).result,
    }));

    describe.each([
        { modName: "no mods", mod: null },
        { modName: "Hidden", mod: new ModHidden() },
        { modName: "Flashlight", mod: new ModFlashlight() },
        { modName: "Relax", mod: new ModRelax() },
        { modName: "Autopilot", mod: new ModAutopilot() },
    ])("With $modName", ({ mod }) => {
        test.each(beatmaps)(
            "One-hand difficulty is not below two-hand difficulty in $name",
            ({ beatmap }) => {
                const mods = new ModMap();

                if (mod) {
                    mods.set(mod);
                }

                const attributes = calculator.calculate(beatmap, mods);
                const oneHand = attributes.oneHand!;

                for (const key of [
                    "aimDifficulty",
                    "flashlightDifficulty",
                    "readingDifficulty",
                ] as const) {
                    expect
                        .soft(oneHand[key], key)
                        .toBeGreaterThanOrEqual(attributes[key] - 1e-9);
                }

                expect
                    .soft(
                        DroidTwoHandUtils.blend(attributes, 0).starRating,
                        "starRating",
                    )
                    .toBeGreaterThanOrEqual(attributes.starRating - 1e-9);

                for (const [key, value] of Object.entries(oneHand)) {
                    expect.soft(value, key).toSatisfy(Number.isFinite);
                }
            },
        );
    });

    test.each(beatmaps)(
        "One-hand skills do not change the difficulty objects in $name",
        ({ beatmap }) => {
            class ObjectDifficultyCalculator extends DroidDifficultyCalculator {
                savedValues: number[][] = [];

                constructor(private readonly twoHandedOnly: boolean) {
                    super();
                }

                protected override createSkills(
                    beatmap: DroidPlayableBeatmap,
                ): Skill[] {
                    return super
                        .createSkills(beatmap)
                        .filter(
                            (s) =>
                                !this.twoHandedOnly ||
                                !("twoHanded" in s) ||
                                s.twoHanded,
                        );
                }

                protected override createDifficultyAttributes(
                    beatmap: Beatmap,
                    playableBeatmap: PlayableBeatmap,
                    skills: Skill[],
                    objects: DroidDifficultyHitObject[],
                ): ExtendedDroidDifficultyAttributes {
                    this.savedValues = objects.map((o) => [
                        o.aimStrainWithSliders,
                        o.aimStrainWithoutSliders,
                        o.flashlightStrain,
                        o.readingDifficulty,
                    ]);

                    return super.createDifficultyAttributes(
                        beatmap,
                        playableBeatmap,
                        skills,
                        objects,
                    );
                }
            }

            const mods = new ModMap();
            mods.set(new ModFlashlight());

            const [bothHands, twoHands] = [false, true].map((twoHandedOnly) => {
                const calculator = new ObjectDifficultyCalculator(
                    twoHandedOnly,
                );
                const { difficultAimSections } = calculator.calculate(
                    beatmap,
                    mods,
                );

                return {
                    difficultAimSections,
                    savedValues: calculator.savedValues,
                };
            });

            expect(bothHands).toEqual(twoHands);
        },
    );

    test("One-hand attributes are restored from cached attributes", () => {
        const attributes = calculator.calculate(beatmaps[0].beatmap);
        const cachedAttributes = JSON.parse(
            JSON.stringify(attributes.toCacheableAttributes()),
        ) as ReturnType<typeof attributes.toCacheableAttributes>;

        expect(attributes.oneHand).toBeDefined();
        expect(
            new ExtendedDroidDifficultyAttributes(cachedAttributes).oneHand,
        ).toEqual(attributes.oneHand);

        delete cachedAttributes.oneHand;

        expect(
            new ExtendedDroidDifficultyAttributes(cachedAttributes).oneHand,
        ).toBeUndefined();
    });
});
