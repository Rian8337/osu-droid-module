import { BeatmapDifficulty } from "../beatmap/sections/BeatmapDifficulty";
import { IModApplicableToDroid } from "./IModApplicableToDroid";
import { Mod } from "./Mod";
import { ModAuto } from "./ModAuto";
import { ModAutopilot } from "./ModAutopilot";
import { ModCustomSpeed } from "./ModCustomSpeed";
import { ModDifficultyAdjust } from "./ModDifficultyAdjust";
import { ModDoubleTime } from "./ModDoubleTime";
import { ModEasy } from "./ModEasy";
import { ModFlashlight } from "./ModFlashlight";
import { ModHalfTime } from "./ModHalfTime";
import { ModHardRock } from "./ModHardRock";
import { ModHidden } from "./ModHidden";
import { ModMap } from "./ModMap";
import { ModNightCore } from "./ModNightCore";
import { ModNoFail } from "./ModNoFail";
import { ModPerfect } from "./ModPerfect";
import { ModPrecise } from "./ModPrecise";
import { ModReallyEasy } from "./ModReallyEasy";
import { ModRelax } from "./ModRelax";
import { ModScoreV2 } from "./ModScoreV2";
import { ModSmallCircle } from "./ModSmallCircle";
import { ModSuddenDeath } from "./ModSuddenDeath";
import { ModTraceable } from "./ModTraceable";
import { pure } from "../utils/pure";

/**
 * A set of utilities to handle legacy mods storage conversion to the new storage format in osu!droid.
 */
export abstract class DroidLegacyModConverter {
    /**
     * All `Mod`s that replays before version 7 can store, by the name of their `GameMod` constant.
     *
     * Those replays store their mods as a Java `EnumSet` of the game's `GameMod` enum.
     */
    static readonly gameModMap: ReadonlyMap<
        string,
        new () => Mod & IModApplicableToDroid
    > = pure(
        () =>
            new Map<string, new () => Mod & IModApplicableToDroid>([
                ["MOD_AUTO", ModAuto],
                ["MOD_AUTOPILOT", ModAutopilot],
                ["MOD_DOUBLETIME", ModDoubleTime],
                ["MOD_EASY", ModEasy],
                ["MOD_FLASHLIGHT", ModFlashlight],
                ["MOD_HALFTIME", ModHalfTime],
                ["MOD_HARDROCK", ModHardRock],
                ["MOD_HIDDEN", ModHidden],
                ["MOD_TRACEABLE", ModTraceable],
                ["MOD_NIGHTCORE", ModNightCore],
                ["MOD_NOFAIL", ModNoFail],
                ["MOD_PERFECT", ModPerfect],
                ["MOD_PRECISE", ModPrecise],
                ["MOD_REALLYEASY", ModReallyEasy],
                ["MOD_RELAX", ModRelax],
                ["MOD_SCOREV2", ModScoreV2],
                ["MOD_SMALLCIRCLE", ModSmallCircle],
                ["MOD_SUDDENDEATH", ModSuddenDeath],
            ]),
    );

    /**
     * All `Mod`s that can be stored in the legacy mods format by their respective encode character.
     */
    static readonly legacyStorableMods: ReadonlyMap<
        string,
        new () => Mod & IModApplicableToDroid
    > = pure(
        () =>
            new Map<string, new () => Mod & IModApplicableToDroid>([
                ["a", ModAuto],
                ["b", ModTraceable],
                ["c", ModNightCore],
                ["d", ModDoubleTime],
                ["e", ModEasy],
                ["f", ModPerfect],
                ["h", ModHidden],
                ["i", ModFlashlight],
                ["l", ModReallyEasy],
                ["m", ModSmallCircle],
                ["n", ModNoFail],
                ["p", ModAutopilot],
                ["r", ModHardRock],
                ["s", ModPrecise],
                ["t", ModHalfTime],
                ["u", ModSuddenDeath],
                ["v", ModScoreV2],
                ["x", ModRelax],
            ]),
    );

    /**
     * Converts a legacy mod string to an array of `Mod`s.
     *
     * @param str The mod string to convert.
     * @param difficulty The `BeatmapDifficulty` to use for `IMigratableDroidMod` migrations. When omitted, `IMigratableDroidMod`s will not be migrated.
     * @returns An array of `Mod`s.
     */
    static convert(str?: string, difficulty?: BeatmapDifficulty): ModMap {
        const map = new ModMap();

        if (!str) {
            return map;
        }

        const data = str.split("|");

        for (const c of data[0]) {
            const modType = this.legacyStorableMods.get(c);

            if (!modType) {
                continue;
            }

            const mod = new modType();

            if (mod.isMigratableDroidMod() && difficulty) {
                map.set(mod.migrateDroidMod(difficulty));
            } else {
                map.set(mod);
            }
        }

        if (data.length > 1) {
            this.parseExtraModString(map, data.slice(1));
        }

        return map;
    }

    /**
     * Converts the mods of a replay before version 7 to `Mod`s.
     *
     * Unlike osu!droid, which rejects an unknown `GameMod` constant, this skips it.
     *
     * @param gameMods The names of the replay's `GameMod` constants.
     * @param extraModString The replay's extra mod string, which replays from version 4 store. `null` or omitted when
     * there is none.
     * @returns The `Mod`s.
     */
    static convertGameMods(
        gameMods: Iterable<string>,
        extraModString?: string | null,
    ): ModMap {
        const map = new ModMap();

        for (const gameMod of gameMods) {
            const modType = this.gameModMap.get(gameMod);

            if (modType) {
                map.set(new modType());
            }
        }

        if (extraModString) {
            this.parseExtraModString(map, extraModString.split("|"));
        }

        return map;
    }

    /**
     * Parses the extra strings of a mod string.
     *
     * @param map The current `Mod`s.
     * @param extraStrings The extra strings to parse.
     */
    static parseExtraModString(map: ModMap, extraStrings: string[]) {
        let customCS: number | undefined;
        let customAR: number | undefined;
        let customOD: number | undefined;
        let customHP: number | undefined;

        for (const s of extraStrings) {
            switch (true) {
                // Forced stats
                case s.startsWith("CS"):
                    customCS = this.parseDecimal(s.slice(2));
                    break;

                case s.startsWith("AR"):
                    customAR = this.parseDecimal(s.slice(2));
                    break;

                case s.startsWith("OD"):
                    customOD = this.parseDecimal(s.slice(2));
                    break;

                case s.startsWith("HP"):
                    customHP = this.parseDecimal(s.slice(2));
                    break;

                // FL follow delay
                case s.startsWith("FLD"): {
                    let flashlight = map.get(ModFlashlight);

                    if (!flashlight) {
                        flashlight = new ModFlashlight();

                        map.set(flashlight);
                    }

                    flashlight.followDelay.value = this.parseDecimal(
                        s.slice(3),
                    );

                    break;
                }

                // Speed multiplier
                case s.startsWith("x"): {
                    let customSpeed = map.get(ModCustomSpeed);

                    if (!customSpeed) {
                        customSpeed = new ModCustomSpeed();

                        map.set(customSpeed);
                    }

                    customSpeed.trackRateMultiplier.value = this.parseDecimal(
                        s.slice(1),
                    );

                    break;
                }
            }
        }

        if (
            customCS !== undefined ||
            customAR !== undefined ||
            customOD !== undefined ||
            customHP !== undefined
        ) {
            map.set(
                new ModDifficultyAdjust({
                    cs: customCS,
                    ar: customAR,
                    od: customOD,
                    hp: customHP,
                }),
            );
        }
    }

    /**
     * Parses a decimal number in an extra mod string.
     *
     * The game wrote extra mod strings in the device's locale, so a value can use a comma as the
     * decimal separator (e.g., `x1,25`). `parseFloat` would stop at the comma and read that as 1.
     *
     * @param str The string to parse.
     * @returns The parsed number, or `NaN` if `str` is not a number.
     */
    private static parseDecimal(str: string): number {
        return parseFloat(str.replace(",", "."));
    }
}
