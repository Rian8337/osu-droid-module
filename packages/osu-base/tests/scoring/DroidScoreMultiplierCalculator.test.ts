import { describe, expect, test } from "vitest";
import {
    BeatmapDifficulty,
    DroidScoreMultiplierCalculator,
    Mod,
    ModApproachDifferent,
    ModCustomSpeed,
    ModDifficultyAdjust,
    ModDoubleTime,
    ModEasy,
    ModFlashlight,
    ModFreezeFrame,
    ModHalfTime,
    ModHardRock,
    ModHidden,
    ModNoFail,
    ModPrecise,
    ModRandom,
    ModReallyEasy,
    ModSynesthesia,
    ModTraceable,
    ModWindDown,
    ModWindUp,
} from "../../src";

const calculate = (
    mods: Iterable<Mod>,
    difficulty: BeatmapDifficulty | null = new BeatmapDifficulty(),
) => new DroidScoreMultiplierCalculator(difficulty).calculateFor(mods);

describe("Test osu!droid score multiplier calculation", () => {
    test("Easy multiplier", () => {
        expect(calculate([new ModEasy()])).toBeCloseTo(0.8, 6);
    });

    test("NoFail multiplier", () => {
        expect(calculate([new ModNoFail()])).toBeCloseTo(0.5, 6);
    });

    test("Really Easy multiplier", () => {
        expect(calculate([new ModReallyEasy()])).toBeCloseTo(0.3, 6);
    });

    test("HardRock multiplier", () => {
        expect(calculate([new ModHardRock()])).toBeCloseTo(1.04, 6);
    });

    test("Precise multiplier falls back to 1.06 without an applied difficulty", () => {
        expect(calculate([new ModPrecise()], null)).toBeCloseTo(1.06, 6);
    });

    test("Precise multiplier depends on the applied overall difficulty", () => {
        const difficulty = new BeatmapDifficulty();
        difficulty.od = 5;

        // 1.02 + 0.08 * (5 / 10)^2 = 1.04
        expect(calculate([new ModPrecise()], difficulty)).toBeCloseTo(1.04, 6);
    });

    test("Hidden multiplier with default settings", () => {
        expect(calculate([new ModHidden()])).toBeCloseTo(1.06, 6);
    });

    test("Hidden multiplier with non-default settings", () => {
        const hidden = new ModHidden();
        hidden.onlyFadeApproachCircles.value = true;

        expect(calculate([hidden])).toBeCloseTo(1.03, 6);
    });

    test("Traceable multiplier", () => {
        expect(calculate([new ModTraceable()])).toBeCloseTo(1.03, 6);
    });

    test("Flashlight multiplier with default settings", () => {
        expect(calculate([new ModFlashlight()])).toBeCloseTo(1.2, 6);
    });

    test("Flashlight and Freeze Frame combination multiplier", () => {
        expect(
            calculate([new ModFlashlight(), new ModFreezeFrame()]),
        ).toBeCloseTo(1.1, 6);
    });

    test("Random multiplier", () => {
        expect(calculate([new ModRandom()])).toBeCloseTo(0.7, 6);
    });

    test("Approach Different multiplier", () => {
        expect(calculate([new ModApproachDifferent()])).toBeCloseTo(0.7, 6);
    });

    test("Synesthesia multiplier", () => {
        expect(calculate([new ModSynesthesia()])).toBeCloseTo(0.99, 6);
    });

    test("DoubleTime multiplier", () => {
        // rate 1.5 -> 1 + (1.5 - 1) * 0.46 = 1.23
        expect(calculate([new ModDoubleTime()])).toBeCloseTo(1.23, 6);
    });

    test("HalfTime multiplier", () => {
        // rate 0.75 -> 0.75 * 1.5 - 0.5 = 0.625
        expect(calculate([new ModHalfTime()])).toBeCloseTo(0.625, 6);
    });

    test("HalfTime and CustomSpeed combination is clamped to the lower bound", () => {
        const customSpeed = new ModCustomSpeed(0.5);

        // combined rate = 0.75 * 0.5 = 0.375
        // rateMultiplier(0.375) = 0.375 * 1.5 - 0.5 = 0.0625, clamped to 0.1
        expect(calculate([new ModHalfTime(), customSpeed])).toBeCloseTo(0.1, 6);
    });

    test("Wind Up multiplier", () => {
        // minSpeed = 1, maxSpeed = 1.5
        // rateMultiplier(1) = 1, rateMultiplier(1.5) = 1.23
        // 0.8 * 1 + 0.2 * 1.23 = 1.046
        expect(calculate([new ModWindUp()])).toBeCloseTo(1.046, 6);
    });

    test("Wind Down multiplier", () => {
        // minSpeed = 0.75, maxSpeed = 1
        // rateMultiplier(0.75) = 0.625, rateMultiplier(1) = 1
        // 0.8 * 0.625 + 0.2 * 1 = 0.7
        expect(calculate([new ModWindDown()])).toBeCloseTo(0.7, 6);
    });

    test("Difficulty Adjust multiplier", () => {
        const difficulty = new BeatmapDifficulty();
        difficulty.cs = 4;
        difficulty.od = 5;

        const mod = new ModDifficultyAdjust({ cs: 5, od: 6 });

        // cs diff = 1 -> 1 + 0.0075 * 1^1.5 = 1.0075
        // od diff = 1 -> 1 + 0.005 * 1^1.3 = 1.005
        expect(calculate([mod], difficulty)).toBeCloseTo(1.0075 * 1.005, 6);
    });

    test("Difficulty Adjust multiplier without an applied difficulty", () => {
        expect(
            calculate([new ModDifficultyAdjust({ cs: 5 })], null),
        ).toBeCloseTo(1, 6);
    });
});

// The game computes these multipliers with `Float` mod settings, so each expected value below was
// computed with 32-bit float rounding applied where the game's Kotlin code has a `Float`. They differ
// from the plain double result in about the eighth digit, which is what these tests pin down.
describe("Test osu!droid score multiplier float arithmetic", () => {
    test("A single custom speed is rounded to a float", () => {
        // max(0.1, f(0.9) * 1.5 - 0.5), where f(0.9) = 0.8999999761581421
        expect(calculate([new ModCustomSpeed(0.9)])).toBeCloseTo(
            0.8499999642372131,
            12,
        );
    });

    test("Combined rates are multiplied and rounded as floats", () => {
        // rate = f(f(1.5) * f(1.1)) = 1.6500000953674316
        // 1 + f(rate - 1) * 0.46
        expect(
            calculate([new ModDoubleTime(), new ModCustomSpeed(1.1)]),
        ).toBeCloseTo(1.2990000438690186, 12);
    });

    test("Difficulty Adjust differences are rounded to floats", () => {
        const difficulty = new BeatmapDifficulty();
        difficulty.cs = 4.3;
        difficulty.od = 5.1;

        // cs diff = f(f(5.7) - f(4.3)) = 1.3999996185302734
        // od diff = f(f(6.4) - f(5.1)) = 1.3000001907348633
        expect(
            calculate(
                [new ModDifficultyAdjust({ cs: 5.7, od: 6.4 })],
                difficulty,
            ),
        ).toBeCloseTo(1.0195434146089928, 12);
    });

    test("Difficulty Adjust negative differences are rounded to floats", () => {
        const difficulty = new BeatmapDifficulty();
        difficulty.cs = 4.3;

        // cs diff = f(f(3.3) - f(4.3)) = -1.000000238418579
        expect(
            calculate([new ModDifficultyAdjust({ cs: 3.3 })], difficulty),
        ).toBeCloseTo(0.7550812815670406, 12);
    });

    test("Flashlight size is rounded to a float", () => {
        const flashlight = new ModFlashlight();
        flashlight.sizeMultiplier.value = 1.3;

        // 1.2 - 0.2 * f(f(1.3) - 1)
        expect(calculate([flashlight])).toBeCloseTo(1.140000009536743, 12);

        flashlight.comboBasedSize.value = false;

        expect(calculate([flashlight])).toBeCloseTo(1.0280000019073485, 12);
    });

    test("Precise uses the applied overall difficulty rounded to a float", () => {
        const difficulty = new BeatmapDifficulty();
        difficulty.od = 7.3;

        // 1.02 + 0.08 * (f(7.3) / 10)^2
        expect(calculate([new ModPrecise()], difficulty)).toBeCloseTo(
            1.0626320022277833,
            12,
        );
    });
});
