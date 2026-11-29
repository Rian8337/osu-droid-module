import { describe, expect, test } from "vitest";
import {
    BeatmapDifficulty,
    DroidLegacyModConverter,
    ModCustomSpeed,
    ModDifficultyAdjust,
    ModDoubleTime,
    ModFlashlight,
    ModHardRock,
    ModHidden,
    ModNightCore,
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

describe("Test GameMod conversion", () => {
    test("Maps every GameMod the game stores", () => {
        const acronyms = Object.fromEntries(
            [...DroidLegacyModConverter.gameModMap].map(([constant, mod]) => [
                constant,
                new mod().acronym,
            ]),
        );

        expect(acronyms).toEqual({
            MOD_AUTO: "AT",
            MOD_AUTOPILOT: "AP",
            MOD_DOUBLETIME: "DT",
            MOD_EASY: "EZ",
            MOD_FLASHLIGHT: "FL",
            MOD_HALFTIME: "HT",
            MOD_HARDROCK: "HR",
            MOD_HIDDEN: "HD",
            MOD_TRACEABLE: "TC",
            MOD_NIGHTCORE: "NC",
            MOD_NOFAIL: "NF",
            MOD_PERFECT: "PF",
            MOD_PRECISE: "PR",
            MOD_REALLYEASY: "RE",
            MOD_RELAX: "RX",
            MOD_SCOREV2: "V2",
            MOD_SMALLCIRCLE: "SC",
            MOD_SUDDENDEATH: "SD",
        });
    });

    test("Converts a set of GameMods", () => {
        const map = DroidLegacyModConverter.convertGameMods([
            "MOD_HIDDEN",
            "MOD_DOUBLETIME",
            "MOD_HARDROCK",
        ]);

        expect([...map.values()].map((mod) => mod.acronym)).toEqual([
            "HD",
            "DT",
            "HR",
        ]);
    });

    test("Nightcore is Nightcore", () => {
        const mod = DroidLegacyModConverter.convertGameMods([
            "MOD_NIGHTCORE",
        ]).get(ModNightCore);

        expect(mod?.constructor).toBe(ModNightCore);
    });

    test("Skips unknown constants", () => {
        const map = DroidLegacyModConverter.convertGameMods([
            "MOD_HIDDEN",
            "MOD_UNKNOWN",
        ]);

        expect(map.size).toBe(1);
        expect(map.has(ModHidden)).toBe(true);
    });

    test("Applies the extra mod string", () => {
        const map = DroidLegacyModConverter.convertGameMods(
            ["MOD_DOUBLETIME", "MOD_FLASHLIGHT"],
            "x1,25|AR9|FLD0.24",
        );

        expect(map.has(ModDoubleTime)).toBe(true);
        expect(map.get(ModCustomSpeed)?.trackRateMultiplier.value).toBe(1.25);
        expect(map.get(ModDifficultyAdjust)?.ar.value).toBe(9);
        expect(map.get(ModFlashlight)?.followDelay.value).toBe(0.24);
    });

    test("No extra mod string", () => {
        expect(
            DroidLegacyModConverter.convertGameMods(["MOD_HARDROCK"], null)
                .size,
        ).toBe(1);
        expect(DroidLegacyModConverter.convertGameMods([]).size).toBe(0);
    });
});
