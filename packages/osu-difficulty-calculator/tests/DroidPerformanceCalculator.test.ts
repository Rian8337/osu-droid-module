import { expect, test } from "vitest";
import {
    Accuracy,
    BeatmapDecoder,
    ModAutopilot,
    ModFlashlight,
    ModMap,
    ModRelax,
} from "@rian8337/osu-base";
import { readFileSync } from "fs";
import { join } from "path";
import { DroidDifficultyCalculator, DroidPerformanceCalculator } from "../src";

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
