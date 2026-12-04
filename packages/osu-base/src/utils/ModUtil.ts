import { DroidHitWindow } from "../beatmap/DroidHitWindow";
import { OsuHitWindow } from "../beatmap/OsuHitWindow";
import { PreciseDroidHitWindow } from "../beatmap/PreciseDroidHitWindow";
import { HitObject } from "../beatmap/hitobjects/HitObject";
import { BeatmapDifficulty } from "../beatmap/sections/BeatmapDifficulty";
import { Modes } from "../constants/Modes";
import { Mod } from "../mods/Mod";
import { ModAccuracyChallenge } from "../mods/ModAccuracyChallenge";
import { ModAlternate } from "../mods/ModAlternate";
import { ModApproachDifferent } from "../mods/ModApproachDifferent";
import { ModAuto } from "../mods/ModAuto";
import { ModAutopilot } from "../mods/ModAutopilot";
import { ModBarrelRoll } from "../mods/ModBarrelRoll";
import { ModBlinds } from "../mods/ModBlinds";
import { ModBloom } from "../mods/ModBloom";
import { ModBubbles } from "../mods/ModBubbles";
import { ModCinema } from "../mods/ModCinema";
import { ModClassic } from "../mods/ModClassic";
import { ModCustomSpeed } from "../mods/ModCustomSpeed";
import { ModDaycore } from "../mods/ModDaycore";
import { ModDeflate } from "../mods/ModDeflate";
import { ModDepth } from "../mods/ModDepth";
import { ModDifficultyAdjust } from "../mods/ModDifficultyAdjust";
import { ModDoubleTime } from "../mods/ModDoubleTime";
import { ModEasy } from "../mods/ModEasy";
import { ModFlashlight } from "../mods/ModFlashlight";
import { ModFreezeFrame } from "../mods/ModFreezeFrame";
import { ModGrow } from "../mods/ModGrow";
import { ModHalfTime } from "../mods/ModHalfTime";
import { ModHardRock } from "../mods/ModHardRock";
import { ModHidden } from "../mods/ModHidden";
import { ModMagnetised } from "../mods/ModMagnetised";
import { ModMap } from "../mods/ModMap";
import { ModMirror } from "../mods/ModMirror";
import { ModMuted } from "../mods/ModMuted";
import { ModNightCore } from "../mods/ModNightCore";
import { ModNoFail } from "../mods/ModNoFail";
import { ModNoScope } from "../mods/ModNoScope";
import { ModPerfect } from "../mods/ModPerfect";
import { ModPrecise } from "../mods/ModPrecise";
import { ModRandom } from "../mods/ModRandom";
import { ModRateAdjust } from "../mods/ModRateAdjust";
import { ModReallyEasy } from "../mods/ModReallyEasy";
import { ModRelax } from "../mods/ModRelax";
import { ModRepel } from "../mods/ModRepel";
import { ModReplayV6 } from "../mods/ModReplayV6";
import { ModScoreV2 } from "../mods/ModScoreV2";
import { ModSingleTap } from "../mods/ModSingleTap";
import { ModSmallCircle } from "../mods/ModSmallCircle";
import { ModSpinIn } from "../mods/ModSpinIn";
import { ModSpunOut } from "../mods/ModSpunOut";
import { ModStrictTracking } from "../mods/ModStrictTracking";
import { ModSuddenDeath } from "../mods/ModSuddenDeath";
import { ModSynesthesia } from "../mods/ModSynesthesia";
import { ModTargetPractice } from "../mods/ModTargetPractice";
import { ModTouchDevice } from "../mods/ModTouchDevice";
import { ModTraceable } from "../mods/ModTraceable";
import { ModTransform } from "../mods/ModTransform";
import { ModSanitizationResult } from "../mods/ModSanitizationResult";
import { ModValidationError } from "../mods/ModValidationError";
import { ModValidationIssue } from "../mods/ModValidationIssue";
import { ModValidationIssueType } from "../mods/ModValidationIssueType";
import { ModWiggle } from "../mods/ModWiggle";
import { ModWindDown } from "../mods/ModWindDown";
import { ModWindUp } from "../mods/ModWindUp";
import { SerializedMod } from "../mods/SerializedMod";
import { pure } from "./pure";
import {
    describeType,
    isPlainObject,
} from "../mods/settings/ModSettingValidation";

/**
 * Utilities for mods.
 */
export abstract class ModUtil {
    /**
     * All `Mod`s that exists, mapped by their acronym.
     */
    static readonly allMods: ReadonlyMap<string, typeof Mod> = pure(() => {
        const mods = [
            // Janky order to keep the order on what players are used to
            ModAuto,
            ModCinema,
            ModRelax,
            ModAutopilot,
            ModEasy,
            ModNoFail,
            ModHidden,
            ModApproachDifferent,
            ModFreezeFrame,
            ModTraceable,
            ModDoubleTime,
            ModNightCore,
            ModHalfTime,
            ModDaycore,
            ModCustomSpeed,
            ModWindDown,
            ModWindUp,
            ModHardRock,
            ModMirror,
            ModGrow,
            ModDeflate,
            ModMagnetised,
            ModDifficultyAdjust,
            ModBlinds,
            ModFlashlight,
            ModSuddenDeath,
            ModPerfect,
            ModPrecise,
            ModRandom,
            ModReallyEasy,
            ModMuted,
            ModSynesthesia,
            ModReplayV6,
            ModScoreV2,
            ModSmallCircle,
            ModSpunOut,
            ModTouchDevice,
            ModAccuracyChallenge,
            ModAlternate,
            ModSingleTap,
            ModStrictTracking,
            ModClassic,
            ModTargetPractice,
            ModNoScope,
            ModBarrelRoll,
            ModBloom,
            ModBubbles,
            ModDepth,
            ModRepel,
            ModSpinIn,
            ModTransform,
            ModWiggle,
        ];

        const map = new Map<string, typeof Mod>();

        for (const mod of mods) {
            map.set(new mod().acronym, mod);
        }

        return map;
    });

    /**
     * Gets a list of mods from a PC modbits.
     *
     * @param modbits The modbits.
     * @returns The list of mods.
     */
    static pcModbitsToMods(modbits: number): ModMap {
        const map = new ModMap();

        if (modbits === 0) {
            return map;
        }

        for (const modType of this.allMods.values()) {
            const mod = new (modType as new () => Mod)();

            if (mod.isApplicableToOsuStable() && (mod.bitwise & modbits) > 0) {
                map.set(mod);
            }
        }

        return map;
    }

    /**
     * Serializes a list of `Mod`s.
     *
     * @param mods The list of `Mod`s to serialize.
     * @param includeNonUserPlayable Whether to include non-user-playable mods. Defaults to `true`.
     * @returns The serialized list of `Mod`s.
     */
    static serializeMods(
        mods: Iterable<Mod>,
        includeNonUserPlayable = true,
    ): SerializedMod[] {
        const serializedMods: SerializedMod[] = [];

        for (const mod of mods) {
            if (!includeNonUserPlayable && !mod.userPlayable) {
                continue;
            }

            serializedMods.push(mod.serialize());
        }

        return serializedMods;
    }

    /**
     * Validates serialized mods. Unknown setting keys are rejected.
     *
     * @param mods The serialized mods to validate.
     * @yields Each issue that was found.
     */
    static *validateMods(
        mods: unknown,
    ): Generator<ModValidationIssue, void, undefined> {
        if (!Array.isArray(mods)) {
            yield {
                type: ModValidationIssueType.InvalidModList,
                index: -1,
                message: `expected an array of mods, got ${describeType(mods)}`,
            };

            return;
        }

        const seenAcronyms = new Set<string>();

        for (let i = 0; i < mods.length; ++i) {
            const entry: unknown = mods[i];

            if (!isPlainObject(entry)) {
                yield {
                    type: ModValidationIssueType.InvalidModEntry,
                    index: i,
                    message: `expected a mod object, got ${describeType(entry)}`,
                };

                continue;
            }

            const acronym = entry.acronym;

            if (typeof acronym !== "string") {
                yield {
                    type: ModValidationIssueType.InvalidAcronym,
                    index: i,
                    message: `"acronym" must be a string, got ${describeType(acronym)}`,
                };

                continue;
            }

            for (const key of Object.keys(entry)) {
                if (key !== "acronym" && key !== "settings") {
                    yield {
                        type: ModValidationIssueType.UnknownProperty,
                        index: i,
                        acronym,
                        message: `unknown property "${key}"`,
                    };
                }
            }

            const modType = this.allMods.get(acronym) as
                | (new () => Mod)
                | undefined;

            if (!modType) {
                yield {
                    type: ModValidationIssueType.UnknownAcronym,
                    index: i,
                    acronym,
                    message: "unknown acronym",
                };

                continue;
            }

            if (seenAcronyms.has(acronym)) {
                yield {
                    type: ModValidationIssueType.DuplicateAcronym,
                    index: i,
                    acronym,
                    message: "duplicate acronym",
                };

                continue;
            }

            seenAcronyms.add(acronym);

            const settings = entry.settings;

            if (
                settings !== undefined &&
                settings !== null &&
                !isPlainObject(settings)
            ) {
                yield {
                    type: ModValidationIssueType.InvalidSettings,
                    index: i,
                    acronym,
                    message: `"settings" must be an object, got ${describeType(settings)}`,
                };

                continue;
            }

            for (const issue of new modType().validateSettings(
                settings ?? {},
            )) {
                yield { ...issue, index: i };
            }
        }
    }

    /**
     * Drops the entries of a serialized mod list that {@link validateMods} rejects, keeping every
     * valid one in its original order.
     *
     * Unlike {@link deserializeMods}, this is not strict and will not throw on the first invalid list.
     * This can be used for mods that come from an untrusted source, such as a client of an older version,
     * when an invalid entry should not prevent the rest from being used.
     *
     * @param mods The serialized mods to sanitize.
     * @returns The valid entries of `mods` and the issues that caused the others to be dropped. If
     * `mods` is not a list at all, the result has no mods.
     */
    static sanitizeMods(mods: unknown): ModSanitizationResult {
        const issues = [...this.validateMods(mods)];

        // An issue about the list as a whole leaves nothing worth keeping.
        if (issues.some((issue) => issue.index < 0)) {
            return { mods: [], issues };
        }

        const rejected = new Set(issues.map((issue) => issue.index));
        const kept = (mods as SerializedMod[]).filter(
            (_, index) => !rejected.has(index),
        );

        // Removing entries cannot introduce an issue (a duplicate is reported on its later entry),
        // but a list that still fails is not worth more than an empty one.
        return {
            mods: this.validateMods(kept).next().done ? kept : [],
            issues,
        };
    }

    /**
     * Asserts that serialized mods are valid.
     *
     * @param mods The serialized mods to validate.
     * @throws {ModValidationError} If there is any issue with `mods`.
     */
    static assertValidMods(mods: unknown): asserts mods is SerializedMod[] {
        const issues = [...this.validateMods(mods)];

        if (issues.length > 0) {
            throw new ModValidationError(issues);
        }
    }

    /**
     * Deserializes a list of `SerializedMod`s.
     *
     * The input is validated before any `Mod` is loaded.
     *
     * @param mods The list of `SerializedMod`s to deserialize. If a string is provided, it will be parsed as JSON.
     * @returns The deserialized list of `Mod`s.
     * @throws {SyntaxError} If `mods` is a string that is not valid JSON.
     * @throws {ModValidationError} If `mods` is not a valid list of serialized mods.
     */
    static deserializeMods(mods: Iterable<SerializedMod> | string): ModMap {
        const raw: unknown =
            typeof mods === "string"
                ? JSON.parse(mods)
                : Array.isArray(mods)
                  ? mods
                  : Array.from(mods);

        this.assertValidMods(raw);

        const map = new ModMap();

        for (const serializedMod of raw) {
            const modType = this.allMods.get(
                serializedMod.acronym,
            ) as new () => Mod;

            const mod = new modType();

            if (serializedMod.settings) {
                mod.copySettings(serializedMod);
            }

            map.set(mod);
        }

        return map;
    }

    /**
     * Gets a list of mods from a PC mod string, such as "HDHR".
     *
     * @param str The string.
     * @returns The list of mods.
     */
    static pcStringToMods(str: string): ModMap {
        const map = new ModMap();

        str = str.toLowerCase();

        while (str) {
            let nchars = 1;

            for (const [acronym, modType] of this.allMods) {
                if (str.startsWith(acronym.toLowerCase())) {
                    map.set(modType as new () => Mod);
                    nchars = acronym.length;
                    break;
                }
            }

            str = str.slice(nchars);
        }

        return map;
    }

    /**
     * Converts a list of mods into its osu!standard string counterpart.
     *
     * @param mods The array of mods to convert.
     * @returns The string representing the mods in osu!standard.
     */
    static modsToOsuString(mods: Iterable<Mod>): string {
        let str = "";

        for (const mod of mods) {
            if (mod instanceof ModDifficultyAdjust) {
                continue;
            }

            str += mod.acronym;
        }

        return str;
    }

    /**
     * Converts a list of `Mod`s into an ordered string based on {@link allMods}.
     *
     * @param mods The list of `Mod`s to convert.
     * @param includeNonUserPlayable Whether to include non-user-playable mods. Defaults to `true`.
     * @returns The string representing the `Mod`s in ordered form.
     */
    static modsToOrderedString(
        mods: Mod[] | ModMap,
        includeNonUserPlayable = true,
    ): string {
        const strs: string[] = [];

        for (const modType of this.allMods.values()) {
            const mod =
                mods instanceof ModMap
                    ? mods.get(modType as new () => Mod)
                    : mods.find((m) => m instanceof modType);

            if (mod && (includeNonUserPlayable || mod.userPlayable)) {
                strs.push(mod.toString());
                continue;
            }
        }

        return strs.join();
    }

    /**
     * Removes speed-changing mods from an array of mods.
     *
     * @param mods The array of mods.
     * @returns A new array with speed changing mods filtered out.
     */
    static removeSpeedChangingMods<T extends Mod>(mods: T[]): T[] {
        return mods.filter((m) => !(m instanceof ModRateAdjust));
    }

    /**
     * Applies the selected `Mod`s to a `BeatmapDifficulty`.
     *
     * @param difficulty The `BeatmapDifficulty` to apply the `Mod`s to.
     * @param mode The game mode to apply the `Mod`s for.
     * @param mods The selected `Mod`s. Defaults to No Mod.
     * @param withRateChange Whether to apply rate changes. Defaults to `false`.
     */
    static applyModsToBeatmapDifficulty(
        difficulty: BeatmapDifficulty,
        mode: Modes,
        mods?: ModMap,
        withRateChange = false,
    ) {
        if (mods !== undefined) {
            const adjustmentMods = new ModMap();

            for (const mod of mods.values()) {
                if (mod.facilitatesAdjustment()) {
                    adjustmentMods.set(mod);
                }
            }

            for (const mod of mods.values()) {
                if (mod.isApplicableToDifficulty()) {
                    mod.applyToDifficulty(mode, difficulty, adjustmentMods);
                }
            }
        }

        let rate = 1;

        if (mods !== undefined) {
            for (const mod of mods.values()) {
                if (mod.isApplicableToDifficultyWithMods()) {
                    mod.applyToDifficultyWithMods(mode, difficulty, mods);
                }

                if (mod.isApplicableToTrackRate()) {
                    rate = mod.applyToRate(0, rate);
                }
            }
        }

        if (!withRateChange) {
            return;
        }

        // Apply rate adjustments
        const preempt =
            BeatmapDifficulty.difficultyRange(
                difficulty.ar,
                HitObject.preemptMax,
                HitObject.preemptMid,
                HitObject.preemptMin,
            ) / rate;
        difficulty.ar = BeatmapDifficulty.inverseDifficultyRange(
            preempt,
            HitObject.preemptMax,
            HitObject.preemptMid,
            HitObject.preemptMin,
        );

        switch (mode) {
            case Modes.Droid:
                if (mods?.has(ModPrecise)) {
                    const hitWindow = new PreciseDroidHitWindow(difficulty.od);

                    difficulty.od = PreciseDroidHitWindow.greatWindowToOD(
                        hitWindow.greatWindow / rate,
                    );
                } else {
                    const hitWindow = new DroidHitWindow(difficulty.od);

                    difficulty.od = DroidHitWindow.greatWindowToOD(
                        hitWindow.greatWindow / rate,
                    );
                }

                break;

            case Modes.Osu: {
                const greatWindow =
                    new OsuHitWindow(difficulty.od).greatWindow / rate;

                difficulty.od = (79.5 - greatWindow) / 6;

                break;
            }
        }
    }

    /**
     * Calculates the playback rate for the track with the selected `Mod`s at the given time.
     *
     * @param mods The list of selected `Mod`s.
     * @param time The time at which the playback rate is queried, in milliseconds. Defaults to 0.
     * @returns The rate with `Mod`s.
     */
    static calculateRateWithMods(mods: Iterable<Mod>, time = 0): number {
        let rate = 1;

        for (const mod of mods) {
            if (mod.isApplicableToTrackRate()) {
                rate = mod.applyToRate(time, rate);
            }
        }

        return rate;
    }
}
