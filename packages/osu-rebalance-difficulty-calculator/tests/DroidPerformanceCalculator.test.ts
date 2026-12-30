import { describe, expect, test } from "vitest";
import {
    Accuracy,
    BeatmapDecoder,
    ModAutopilot,
    ModFlashlight,
    ModDoubleTime,
    ModMap,
    ModRelax,
} from "@rian8337/osu-base";
import { readFileSync } from "fs";
import { join } from "path";
import {
    DroidDifficultyCalculator,
    DroidPerformanceCalculator,
    PerformanceCalculationOptions,
} from "../src";

const calculator = new DroidDifficultyCalculator();
const beatmapPath = join(process.cwd(), "tests", "files", "beatmaps");

test("Test performance calculation with no successful hits does not return NaN", () => {
    const data = readFileSync(
        join(beatmapPath, "Kenji Ninuma - DISCOPRINCE (peppy) [Normal].osu"),
        { encoding: "utf-8" },
    );

    const beatmap = new BeatmapDecoder().decode(data).result;
    const timedAttributes = calculator.calculateTimed(beatmap);

    for (const entry of timedAttributes) {
        const performance = new DroidPerformanceCalculator(
            entry.attributes,
        ).calculate({
            combo: 0,
            accPercent: new Accuracy({ n300: 0, n100: 0, n50: 0, nmiss: 0 }),
            sliderEndsDropped: 0,
            sliderTicksMissed: 0,
        });

        expect(performance.total).not.toBeNaN();
        expect(performance.tap).not.toBeNaN();
        expect(performance.total).toBe(0);
    }
});

test.each([
    { modName: "no mods", mod: null },
    { modName: "Relax", mod: new ModRelax() },
    { modName: "Autopilot", mod: new ModAutopilot() },
    { modName: "Flashlight", mod: new ModFlashlight() },
])(
    "Test performance calculation with any amount of misses does not return NaN with $modName",
    ({ mod }) => {
        const data = readFileSync(
            join(
                beatmapPath,
                "Kenji Ninuma - DISCOPRINCE (peppy) [Normal].osu",
            ),
            { encoding: "utf-8" },
        );

        const beatmap = new BeatmapDecoder().decode(data).result;
        const mods = new ModMap();

        if (mod) {
            mods.set(mod);
        }

        const performanceCalculator = new DroidPerformanceCalculator(
            calculator.calculate(beatmap, mods),
        );

        for (let miss = 0; miss <= beatmap.hitObjects.objects.length; ++miss) {
            const performance = performanceCalculator.calculate({ miss });

            expect
                .soft(performance.tap, `tap, ${miss.toString()} misses`)
                .toSatisfy(Number.isFinite);
            expect
                .soft(performance.total, `total, ${miss.toString()} misses`)
                .toSatisfy(Number.isFinite);
        }
    },
);

describe("Test two-hand index", () => {
    const beatmap = new BeatmapDecoder().decode(
        readFileSync(
            join(
                beatmapPath,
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

    const attributes = calculator.calculate(beatmap, mods);

    const score: PerformanceCalculationOptions = {
        accPercent: new Accuracy({ n100: 10, nmiss: 5 }),
        combo: Math.floor(attributes.maxCombo * 0.8),
    };

    const calculate = (
        from: ConstructorParameters<typeof DroidPerformanceCalculator>[0],
        options?: PerformanceCalculationOptions,
    ) => new DroidPerformanceCalculator(from).calculate(options);

    test("The index defaults to two hands", () => {
        const performance = calculate(attributes, score);

        expect(performance.twoHandIndex).toBe(1);
        expect(performance).toEqual(
            calculate(attributes, { ...score, twoHandIndex: 1 }),
        );
    });

    // How misses are penalized depends on how many there are and on the combo, and each penalty uses different
    // attributes. Together, these scores use all of them.
    test.each([
        { n100: 10, nmiss: 1, comboPortion: 0.9 },
        { n100: 10, nmiss: 2, comboPortion: 0.9 },
        { n100: 10, nmiss: 5, comboPortion: 0.8 },
    ])(
        "An index of 0 uses the one-hand values with $nmiss misses",
        ({ n100, nmiss, comboPortion }) => {
            const options: PerformanceCalculationOptions = {
                accPercent: new Accuracy({ n100, nmiss }),
                combo: Math.floor(attributes.maxCombo * comboPortion),
            };

            const oneHandAttributes = {
                ...attributes.toCacheableAttributes(),
                ...attributes.oneHand,
                oneHand: undefined,
            };

            expect(
                calculate(attributes, { ...options, twoHandIndex: 0 }),
            ).toEqual({
                ...calculate(oneHandAttributes, options),
                twoHandIndex: 0,
            });
        },
    );

    test("A lower index gives more performance points", () => {
        const [oneHand, middle, twoHand] = [0, 0.5, 1].map((twoHandIndex) =>
            calculate(attributes, { twoHandIndex }),
        );

        for (const key of ["total", "aim", "flashlight", "reading"] as const) {
            expect.soft(oneHand[key], key).toBeGreaterThan(middle[key]);
            expect.soft(middle[key], key).toBeGreaterThan(twoHand[key]);
        }

        for (const key of ["tap", "accuracy"] as const) {
            expect.soft(oneHand[key], key).toBe(twoHand[key]);
            expect.soft(middle[key], key).toBe(twoHand[key]);
        }
    });

    test("Attributes without one-hand values are two-handed", () => {
        const cachedAttributes = attributes.toCacheableAttributes();
        delete cachedAttributes.oneHand;

        expect(
            calculate(cachedAttributes, { ...score, twoHandIndex: 0 }).total,
        ).toBe(calculate(attributes, score).total);
    });

    test.each([0, 0.5, 1])(
        "Cached attributes give the same result at an index of %d",
        (twoHandIndex) => {
            const cachedAttributes = JSON.parse(
                JSON.stringify(attributes.toCacheableAttributes()),
            ) as ReturnType<typeof attributes.toCacheableAttributes>;

            expect(
                calculate(cachedAttributes, { ...score, twoHandIndex }),
            ).toEqual(calculate(attributes, { ...score, twoHandIndex }));
        },
    );

    test("The index does not carry over to the next calculation", () => {
        const performanceCalculator = new DroidPerformanceCalculator(
            attributes,
        );

        performanceCalculator.calculate({ ...score, twoHandIndex: 0 });

        expect(performanceCalculator.calculate(score)).toEqual(
            calculate(attributes, score),
        );
    });
});
