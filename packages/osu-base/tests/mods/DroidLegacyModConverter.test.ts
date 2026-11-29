import { expect, test } from "vitest";
import {
    BeatmapDifficulty,
    DroidLegacyModConverter,
    ModCustomSpeed,
    ModDifficultyAdjust,
    ModFlashlight,
    ModHardRock,
    ModHidden,
    ModSmallCircle,
} from "../../src";

test("Test legacy mod conversion", () => {
    const difficulty = new BeatmapDifficulty();
    difficulty.cs = 5;

    expect(DroidLegacyModConverter.convert().size).toBe(0);

    expect(
        DroidLegacyModConverter.convert("r").get(ModHardRock),
    ).toBeInstanceOf(ModHardRock);

    let map = DroidLegacyModConverter.convert("h|x1.25");

    expect(map.size).toBe(2);
    expect(map.get(ModHidden)).toBeInstanceOf(ModHidden);
    expect(map.get(ModCustomSpeed)).toBeInstanceOf(ModCustomSpeed);
    expect(map.get(ModCustomSpeed)?.trackRateMultiplier.value).toBe(1.25);

    map = DroidLegacyModConverter.convert("h|x1.25|CS8");

    expect(map.size).toBe(3);
    expect(map.get(ModHidden)).toBeInstanceOf(ModHidden);
    expect(map.get(ModCustomSpeed)).toBeInstanceOf(ModCustomSpeed);
    expect(map.get(ModCustomSpeed)?.trackRateMultiplier.value).toBe(1.25);
    expect(map.get(ModDifficultyAdjust)).toBeInstanceOf(ModDifficultyAdjust);
    expect(map.get(ModDifficultyAdjust)?.cs.value).toBe(8);

    expect(
        DroidLegacyModConverter.convert("m").get(ModSmallCircle),
    ).toBeInstanceOf(ModSmallCircle);

    expect(
        DroidLegacyModConverter.convert("m", difficulty)
            .get(ModDifficultyAdjust)
            ?.equals(new ModDifficultyAdjust({ cs: difficulty.cs + 4 })),
    ).toBe(true);

    expect(
        DroidLegacyModConverter.convert("|x1.25")
            .get(ModCustomSpeed)
            ?.equals(new ModCustomSpeed(1.25)),
    ).toBe(true);
});

test("Test legacy mod conversion with comma decimal separators", () => {
    // The game wrote extra mod strings in the device's locale, so values can use a comma as the
    // decimal separator.
    const map = DroidLegacyModConverter.convert(
        "hi|x1,25|AR9,5|OD8,5|CS4,5|HP6,5|FLD0,24",
    );

    expect(map.get(ModCustomSpeed)?.trackRateMultiplier.value).toBe(1.25);

    const difficultyAdjust = map.get(ModDifficultyAdjust);

    expect(difficultyAdjust?.ar.value).toBe(9.5);
    expect(difficultyAdjust?.od.value).toBe(8.5);
    expect(difficultyAdjust?.cs.value).toBe(4.5);
    expect(difficultyAdjust?.hp.value).toBe(6.5);

    expect(map.get(ModFlashlight)?.followDelay.value).toBe(0.24);
});
