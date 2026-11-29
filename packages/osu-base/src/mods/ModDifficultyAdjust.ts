import { HitObject } from "../beatmap/hitobjects/HitObject";
import { Slider } from "../beatmap/hitobjects/Slider";
import { BeatmapDifficulty } from "../beatmap/sections/BeatmapDifficulty";
import { Modes } from "../constants/Modes";
import { IModApplicableToDifficultyWithMods } from "./IModApplicableToDifficultyWithMods";
import { IModApplicableToDroid } from "./IModApplicableToDroid";
import { IModApplicableToHitObjectWithMods } from "./IModApplicableToHitObjectWithMods";
import { IModApplicableToOsu } from "./IModApplicableToOsu";
import { Mod } from "./Mod";
import { ModEasy } from "./ModEasy";
import { ModHardRock } from "./ModHardRock";
import { ModMap } from "./ModMap";
import { ModReallyEasy } from "./ModReallyEasy";
import { ModReplayV6 } from "./ModReplayV6";
import { ModSmallCircle } from "./ModSmallCircle";
import { DifficultyAdjustModSetting } from "./settings/DifficultyAdjustModSetting";
import { ModType } from "./ModType";

/**
 * Represents the Difficulty Adjust mod.
 */
export class ModDifficultyAdjust
    extends Mod
    implements
        IModApplicableToDroid,
        IModApplicableToOsu,
        IModApplicableToDifficultyWithMods,
        IModApplicableToHitObjectWithMods
{
    override readonly acronym = "DA";
    override readonly name = "Difficulty Adjust";

    readonly droidType = ModType.Conversion;
    readonly osuType = ModType.Conversion;

    readonly droidRanked = false;

    readonly osuRanked = false;
    readonly isOsuRelevant = true;

    /**
     * The circle size to enforce.
     */
    readonly cs = new DifficultyAdjustModSetting(
        "Circle size",
        "cs",
        "The circle size to enforce.",
        0,
        15,
        0.1,
        1,
    );

    /**
     * The maximum approach rate that can be enforced in osu!standard.
     *
     * The {@link ar} setting itself allows up to 12.5 to match osu!droid, whose serialized format this
     * `Mod` follows, so the osu!standard limit is applied when the `Mod` is applied instead.
     */
    static readonly osuMaxApproachRate = 11;

    /**
     * The approach rate to enforce.
     *
     * Values above {@link ModDifficultyAdjust.osuMaxApproachRate} only take effect in osu!droid.
     */
    readonly ar = new DifficultyAdjustModSetting(
        "Approach rate",
        "ar",
        "The approach rate to enforce.",
        0,
        12.5,
        0.1,
        1,
    );

    /**
     * The overall difficulty to enforce.
     */
    readonly od = new DifficultyAdjustModSetting(
        "Overall difficulty",
        "od",
        "The overall difficulty to enforce.",
        0,
        11,
        0.1,
        1,
    );

    /**
     * The health drain rate to enforce.
     */
    readonly hp = new DifficultyAdjustModSetting(
        "Health drain",
        "hp",
        "The health drain to enforce.",
        0,
        11,
        0.1,
        1,
    );

    private get isRelevant(): boolean {
        return (
            this.cs.value !== null ||
            this.ar.value !== null ||
            this.od.value !== null ||
            this.hp.value !== null
        );
    }

    constructor(values?: {
        cs?: number;
        ar?: number;
        od?: number;
        hp?: number;
    }) {
        super();

        this.cs.value = this.cs.defaultValue = values?.cs ?? null;
        this.ar.value = this.ar.defaultValue = values?.ar ?? null;
        this.od.value = this.od.defaultValue = values?.od ?? null;
        this.hp.value = this.hp.defaultValue = values?.hp ?? null;
    }

    get isDroidRelevant(): boolean {
        return this.isRelevant;
    }

    applyToDifficultyWithMods(
        mode: Modes,
        difficulty: BeatmapDifficulty,
        mods: ModMap,
    ): void {
        const ar =
            this.ar.value !== null && mode === Modes.Osu
                ? Math.min(
                      this.ar.value,
                      ModDifficultyAdjust.osuMaxApproachRate,
                  )
                : this.ar.value;

        difficulty.cs = this.cs.value ?? difficulty.cs;
        difficulty.ar = ar ?? difficulty.ar;
        difficulty.od = this.od.value ?? difficulty.od;
        difficulty.hp = this.hp.value ?? difficulty.hp;

        // Special case for force AR in replay version 6 and older, where the AR value is kept constant with
        // respect to game time. This makes the player perceive the AR as is under all speed multipliers.
        if (ar !== null && mods.has(ModReplayV6)) {
            const preempt = BeatmapDifficulty.difficultyRange(
                ar,
                HitObject.preemptMax,
                HitObject.preemptMid,
                HitObject.preemptMin,
            );

            const trackRate = this.calculateTrackRate(mods.values());

            difficulty.ar = BeatmapDifficulty.inverseDifficultyRange(
                preempt * trackRate,
                HitObject.preemptMax,
                HitObject.preemptMid,
                HitObject.preemptMin,
            );
        }
    }

    applyToHitObjectWithMods(
        _: Modes,
        hitObject: HitObject,
        mods: ModMap,
    ): void {
        // Special case for force AR in replay version 6 and older, where the AR value is kept constant with
        // respect to game time. This makes the player perceive the fade in animation as is under all speed
        // multipliers.
        if (this.ar.value === null || !mods.has(ModReplayV6)) {
            return;
        }

        this.applyFadeAdjustment(hitObject, mods);

        if (hitObject instanceof Slider) {
            for (const nested of hitObject.nestedHitObjects) {
                this.applyFadeAdjustment(nested, mods);
            }
        }
    }

    override isCompatibleWith(other: Mod): boolean {
        if (this.cs.value !== null && other instanceof ModSmallCircle) {
            return false;
        }

        if (
            this.cs.value !== null &&
            this.ar.value !== null &&
            this.od.value !== null &&
            this.hp.value !== null
        ) {
            return !(
                other instanceof ModEasy ||
                other instanceof ModHardRock ||
                other instanceof ModReallyEasy
            );
        }

        return super.isCompatibleWith(other);
    }

    private applyFadeAdjustment(hitObject: HitObject, mods: ModMap) {
        // IMPORTANT: These do not use `ModUtil.calculateRateWithMods` to avoid circular dependency.
        const initialTrackRate = this.calculateTrackRate(mods.values());

        const currentTrackRate = this.calculateTrackRate(
            mods.values(),
            hitObject.startTime,
        );

        // Cancel the rate that was initially applied to timePreempt (via applyToDifficulty above and
        // HitObject.applyDefaults) and apply the current one.
        hitObject.timePreempt *= currentTrackRate / initialTrackRate;
        hitObject.timeFadeIn *= currentTrackRate;
    }

    private calculateTrackRate(mods: Iterable<Mod>, time = 0): number {
        // IMPORTANT: This does not use `ModUtil.calculateRateWithMods` to avoid circular dependency.
        let rate = 1;

        for (const mod of mods) {
            if (mod.isApplicableToTrackRate()) {
                rate = mod.applyToRate(time, rate);
            }
        }

        return rate;
    }

    override toString(): string {
        if (!this.isRelevant) {
            return super.toString();
        }

        const settings: string[] = [];

        if (this.cs.value !== null) {
            settings.push(`CS${this.cs.toDisplayString()}`);
        }

        if (this.ar.value !== null) {
            settings.push(`AR${this.ar.toDisplayString()}`);
        }

        if (this.od.value !== null) {
            settings.push(`OD${this.od.toDisplayString()}`);
        }

        if (this.hp.value !== null) {
            settings.push(`HP${this.hp.toDisplayString()}`);
        }

        return `${super.toString()} (${settings.join(", ")})`;
    }
}
