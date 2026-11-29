import { describe, expect, test } from "vitest";
import { Mod, ModOldNightCore, ModType, ModUtil } from "../../src";

// From each mod's `type` in osu!droid.
const droidTypes: Record<string, ModType> = {
    AD: ModType.Fun,
    AP: ModType.Automation,
    AT: ModType.Automation,
    CS: ModType.Conversion,
    DA: ModType.Conversion,
    DT: ModType.DifficultyIncrease,
    EZ: ModType.DifficultyReduction,
    FL: ModType.DifficultyIncrease,
    FR: ModType.Fun,
    HD: ModType.DifficultyIncrease,
    HR: ModType.DifficultyIncrease,
    HT: ModType.DifficultyReduction,
    MR: ModType.Conversion,
    MU: ModType.Fun,
    NC: ModType.DifficultyIncrease,
    NF: ModType.DifficultyReduction,
    PF: ModType.DifficultyIncrease,
    PR: ModType.DifficultyIncrease,
    RD: ModType.Conversion,
    RE: ModType.DifficultyReduction,
    RV6: ModType.System,
    RX: ModType.Automation,
    SC: ModType.DifficultyIncrease,
    SD: ModType.DifficultyIncrease,
    SY: ModType.Fun,
    TC: ModType.DifficultyIncrease,
    V2: ModType.Conversion,
    WD: ModType.Fun,
    WU: ModType.Fun,
};

// From each mod's `Type` in osu!lazer. Custom Speed has no osu!lazer counterpart, so it takes its osu!droid type.
const osuTypes: Record<string, ModType> = {
    AC: ModType.DifficultyIncrease,
    AD: ModType.Fun,
    AL: ModType.Conversion,
    AP: ModType.Automation,
    AT: ModType.Automation,
    BL: ModType.DifficultyIncrease,
    BM: ModType.Fun,
    BR: ModType.Fun,
    BU: ModType.Fun,
    CL: ModType.Conversion,
    CN: ModType.Automation,
    CS: ModType.Conversion,
    DA: ModType.Conversion,
    DC: ModType.DifficultyReduction,
    DF: ModType.Fun,
    DP: ModType.Fun,
    DT: ModType.DifficultyIncrease,
    EZ: ModType.DifficultyReduction,
    FL: ModType.DifficultyIncrease,
    FR: ModType.Fun,
    GR: ModType.Fun,
    HD: ModType.DifficultyIncrease,
    HR: ModType.DifficultyIncrease,
    HT: ModType.DifficultyReduction,
    MG: ModType.Fun,
    MR: ModType.Conversion,
    MU: ModType.Fun,
    NC: ModType.DifficultyIncrease,
    NF: ModType.DifficultyReduction,
    NS: ModType.Fun,
    PF: ModType.DifficultyIncrease,
    RD: ModType.Conversion,
    RP: ModType.Fun,
    RX: ModType.Automation,
    SD: ModType.DifficultyIncrease,
    SG: ModType.Conversion,
    SI: ModType.Fun,
    SO: ModType.Automation,
    ST: ModType.DifficultyIncrease,
    SY: ModType.Fun,
    TC: ModType.DifficultyIncrease,
    TD: ModType.System,
    TP: ModType.Conversion,
    TR: ModType.Fun,
    V2: ModType.System,
    WD: ModType.Fun,
    WG: ModType.Fun,
    WU: ModType.Fun,
};

const allMods = [...ModUtil.allMods.values()].map(
    (mod) => new (mod as new () => Mod)(),
);

describe("Test mod types", () => {
    test("osu!droid", () => {
        for (const mod of allMods) {
            if (mod.isApplicableToDroid()) {
                expect(mod.droidType, mod.acronym).toBe(
                    droidTypes[mod.acronym],
                );
            }
        }
    });

    test("osu!standard", () => {
        for (const mod of allMods) {
            if (mod.isApplicableToOsu()) {
                expect(mod.osuType, mod.acronym).toBe(osuTypes[mod.acronym]);
            }
        }
    });

    test("Old Nightcore takes Nightcore's types", () => {
        const mod = new ModOldNightCore();

        expect(mod.droidType).toBe(ModType.DifficultyIncrease);
        expect(mod.osuType).toBe(ModType.DifficultyIncrease);
    });

    test("Types follow the osu!droid mod menu's section order", () => {
        expect(Object.values(ModType)).toEqual([
            ModType.DifficultyReduction,
            ModType.DifficultyIncrease,
            ModType.Automation,
            ModType.Conversion,
            ModType.Fun,
            ModType.System,
        ]);
    });
});
