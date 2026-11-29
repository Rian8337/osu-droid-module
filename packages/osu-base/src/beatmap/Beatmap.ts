import { Modes } from "../constants/Modes";
import { MathUtils } from "../math/MathUtils";
import { ModMap } from "../mods/ModMap";
import { ModScoreV2 } from "../mods/ModScoreV2";
import { DroidScoreMultiplierCalculator } from "../scoring/DroidScoreMultiplierCalculator";
import { OsuLegacyScoreMultiplierCalculator } from "../scoring/OsuLegacyScoreMultiplierCalculator";
import { ModUtil } from "../utils/ModUtil";
import { BeatmapConverter } from "./BeatmapConverter";
import { BeatmapProcessor } from "./BeatmapProcessor";
import { DroidPlayableBeatmap } from "./DroidPlayableBeatmap";
import { IBeatmap } from "./IBeatmap";
import { OsuPlayableBeatmap } from "./OsuPlayableBeatmap";
import { Slider } from "./hitobjects/Slider";
import { Spinner } from "./hitobjects/Spinner";
import { BeatmapColor } from "./sections/BeatmapColor";
import { BeatmapControlPoints } from "./sections/BeatmapControlPoints";
import { BeatmapDifficulty } from "./sections/BeatmapDifficulty";
import { BeatmapEditor } from "./sections/BeatmapEditor";
import { BeatmapEvents } from "./sections/BeatmapEvents";
import { BeatmapGeneral } from "./sections/BeatmapGeneral";
import { BeatmapHitObjects } from "./sections/BeatmapHitObjects";
import { BeatmapMetadata } from "./sections/BeatmapMetadata";

/**
 * Represents a beatmap with advanced information.
 */
export class Beatmap implements IBeatmap {
    /**
     * The game mode this `Beatmap` was parsed as.
     */
    mode: Modes = Modes.Osu;

    formatVersion: number;
    readonly general: BeatmapGeneral;
    readonly editor: BeatmapEditor;
    readonly metadata: BeatmapMetadata;
    difficulty: BeatmapDifficulty;
    readonly events: BeatmapEvents;
    readonly controlPoints: BeatmapControlPoints;
    readonly colors: BeatmapColor;
    hitObjects: BeatmapHitObjects;

    constructor(shallowCopy?: Beatmap) {
        if (shallowCopy) {
            this.mode = shallowCopy.mode;
            this.formatVersion = shallowCopy.formatVersion;
            this.general = shallowCopy.general;
            this.editor = shallowCopy.editor;
            this.metadata = shallowCopy.metadata;
            this.difficulty = shallowCopy.difficulty;
            this.events = shallowCopy.events;
            this.controlPoints = shallowCopy.controlPoints;
            this.colors = shallowCopy.colors;
            this.hitObjects = shallowCopy.hitObjects;

            return;
        }

        this.formatVersion = 1;
        this.general = new BeatmapGeneral();
        this.editor = new BeatmapEditor();
        this.metadata = new BeatmapMetadata();
        this.difficulty = new BeatmapDifficulty();
        this.events = new BeatmapEvents();
        this.controlPoints = new BeatmapControlPoints();
        this.colors = new BeatmapColor();
        this.hitObjects = new BeatmapHitObjects();
    }

    /**
     * The maximum combo of the beatmap.
     */
    get maxCombo(): number {
        return (
            this.hitObjects.circles +
            this.hitObjects.sliders +
            this.hitObjects.sliderTicks +
            this.hitObjects.sliderRepeatPoints +
            this.hitObjects.sliderEnds +
            this.hitObjects.spinners
        );
    }

    /**
     * The most common beat length of the beatmap.
     */
    get mostCommonBeatLength(): number {
        // The last playable time in the beatmap - the last timing point extends to this time.
        // Note: This is more accurate and may present different results because osu-stable didn't have the ability to calculate slider durations in this context.
        const lastTime =
            this.hitObjects.objects.at(-1)?.endTime ??
            this.controlPoints.timing.points.at(-1)?.time ??
            0;

        const mostCommon =
            // Construct a set of {beatLength, duration} objects for each individual timing point.
            this.controlPoints.timing.points
                .map((t, i, a) => {
                    if (t.time > lastTime) {
                        return { beatLength: t.msPerBeat, duration: 0 };
                    }

                    // osu-stable forced the first control point to start at 0.
                    const currentTime = i === 0 ? 0 : t.time;
                    const nextTime =
                        i === a.length - 1 ? lastTime : a[i + 1].time;

                    return {
                        beatLength: t.msPerBeat,
                        duration: nextTime - currentTime,
                    };
                })
                .sort((a, b) => b.duration - a.duration)
                .at(0);

        // Get the most common one, or 0 as a suitable default.
        return mostCommon?.beatLength ?? 0;
    }

    getOffsetTime(time: number): number {
        return time + (this.formatVersion < 5 ? 24 : 0);
    }

    /**
     * Calculates the osu!droid maximum score of the beatmap without taking spinner bonus into account.
     *
     * @param mods The modifications to calculate for. Defaults to No Mod.
     */
    maxDroidScore(mods?: ModMap): number {
        const scoreMultiplier = mods
            ? new DroidScoreMultiplierCalculator(this.difficulty).calculateFor(
                  mods.values(),
              )
            : 1;

        if (mods?.has(ModScoreV2)) {
            return Math.round(1e6 * scoreMultiplier);
        }

        const difficultyMultiplier =
            1 +
            this.difficulty.od / 10 +
            this.difficulty.hp / 10 +
            (this.difficulty.cs - 3) / 4;

        let combo = 0;
        let score = 0;

        // Spinners need non-rate adjusted to calculate required spins.
        const nonRateAdjustedDifficulty = new BeatmapDifficulty(
            this.difficulty,
        );

        if (mods) {
            ModUtil.applyModsToBeatmapDifficulty(
                nonRateAdjustedDifficulty,
                Modes.Droid,
                mods,
            );
        }

        for (const object of this.hitObjects.objects) {
            if (object instanceof Slider) {
                const { ticks } = object;

                // Apply slider head.
                score += 30;
                ++combo;

                // Apply slider repeats.
                score += 30 * object.repeatCount;
                combo += object.repeatCount;

                // Apply slider ticks.
                score += 10 * ticks;
                combo += ticks;

                // Apply slider end.
                score += Math.floor(
                    300 + (300 * combo * difficultyMultiplier) / 25,
                );
                ++combo;
            } else if (object instanceof Spinner) {
                // For each required rotations, a spinner tick (100 score) is awarded, but does not contribute to combo.
                const minRps = 2 + (2 * nonRateAdjustedDifficulty.od) / 10;

                const requiredRotations = Math.trunc(
                    (minRps * object.duration) / 1000,
                );

                for (let i = 0; i < requiredRotations; ++i) {
                    score += 100;
                }
            }

            score += Math.floor(
                300 + (300 * combo * difficultyMultiplier) / 25,
            );
            ++combo;
        }

        return Math.round(score * scoreMultiplier);
    }

    /**
     * Calculates the osu!standard maximum score of the beatmap without taking spinner bonus into account.
     *
     * @param mods The modifications to calculate for. Defaults to No Mod.
     */
    maxOsuScore(mods?: ModMap): number {
        const accumulatedDiffPoints =
            this.difficulty.cs + this.difficulty.hp + this.difficulty.od;

        let difficultyMultiplier = 2;

        const scoreMultiplier = mods
            ? new OsuLegacyScoreMultiplierCalculator().calculateFor(
                  mods.values(),
              )
            : 1;

        if (mods?.has(ModScoreV2)) {
            return 1e6 * scoreMultiplier;
        }

        switch (true) {
            case accumulatedDiffPoints <= 5:
                difficultyMultiplier = 2;
                break;
            case accumulatedDiffPoints <= 12:
                difficultyMultiplier = 3;
                break;
            case accumulatedDiffPoints <= 17:
                difficultyMultiplier = 4;
                break;
            case accumulatedDiffPoints <= 24:
                difficultyMultiplier = 5;
                break;
            case accumulatedDiffPoints >= 25:
                difficultyMultiplier = 6;
                break;
        }

        let combo = 0;
        let score = 0;

        // Spinners need non-rate adjusted to calculate required spins.
        const nonRateAdjustedDifficulty = new BeatmapDifficulty(
            this.difficulty,
        );

        if (mods) {
            ModUtil.applyModsToBeatmapDifficulty(
                nonRateAdjustedDifficulty,
                Modes.Osu,
                mods,
            );
        }

        for (const object of this.hitObjects.objects) {
            if (object instanceof Slider) {
                const { ticks } = object;

                // Apply slider head.
                score += 30;
                ++combo;

                // Apply slider repeats.
                score += 30 * object.repeatCount;
                combo += object.repeatCount;

                // Apply slider ticks.
                score += 10 * ticks;
                combo += ticks;

                // Apply slider end.
                score += 30;
            } else if (object instanceof Spinner) {
                // For each required rotations, a spinner tick (100 score) is awarded, but does not contribute to combo.
                const minRps = BeatmapDifficulty.difficultyRange(
                    nonRateAdjustedDifficulty.od,
                    90,
                    150,
                    225,
                );

                const requiredRotations = Math.trunc(
                    (minRps * object.duration) / 1000,
                );

                for (let i = 0; i < requiredRotations; ++i) {
                    score += 100;
                }
            }

            score += Math.floor(
                300 +
                    (300 * combo * difficultyMultiplier * scoreMultiplier) / 25,
            );
            ++combo;
        }

        return score;
    }

    /**
     * Constructs a `DroidPlayableBeatmap` from this `Beatmap`.
     *
     * The returned `DroidPlayableBeatmap` is in a playable state - all `HitObject` and `BeatmapDifficulty`
     * `Mod`s have been applied, and `HitObject`s have been fully constructed.
     *
     * @param mods The `Mod`s to apply to the `Beatmap`. Defaults to No Mod.
     * @return The constructed `DroidPlayableBeatmap`.
     */
    createDroidPlayableBeatmap(
        mods: ModMap = new ModMap(),
    ): DroidPlayableBeatmap {
        return new DroidPlayableBeatmap(
            this.createPlayableBeatmap(mods, Modes.Droid),
            mods,
        );
    }

    /**
     * Constructs a `OsuPlayableBeatmap` from this `Beatmap`.
     *
     * The returned `OsuPlayableBeatmap` is in a playable state - all `HitObject` and `BeatmapDifficulty`
     * `Mod`s have been applied, and `HitObject`s have been fully constructed.
     *
     * @param mods The `Mod`s to apply to the `Beatmap`. Defaults to No Mod.
     * @return The constructed `OsuPlayableBeatmap`.
     */
    createOsuPlayableBeatmap(mods: ModMap = new ModMap()): OsuPlayableBeatmap {
        return new OsuPlayableBeatmap(
            this.createPlayableBeatmap(mods, Modes.Osu),
            mods,
        );
    }

    private createPlayableBeatmap(mods: ModMap, mode: Modes): Beatmap {
        if (this.mode === mode && mods.size === 0) {
            // Beatmap is already in a playable state.
            return this;
        }

        // Convert
        const converted = new BeatmapConverter(this).convert();

        const adjustmentMods = new ModMap();
        const applicableMods = new ModMap();

        for (const mod of mods.values()) {
            switch (mode) {
                case Modes.Droid:
                    if (mod.isApplicableToDroid()) {
                        applicableMods.set(mod);
                    }
                    break;

                case Modes.Osu:
                    if (mod.isApplicableToOsu()) {
                        applicableMods.set(mod);
                    }
                    break;
            }

            if (mod.facilitatesAdjustment()) {
                adjustmentMods.set(mod);
            }
        }

        // Apply difficulty mods
        applicableMods.forEach((mod) => {
            if (mod.isApplicableToDifficulty()) {
                mod.applyToDifficulty(
                    mode,
                    converted.difficulty,
                    adjustmentMods,
                );
            }
        });

        applicableMods.forEach((mod) => {
            if (mod.isApplicableToDifficultyWithMods()) {
                mod.applyToDifficultyWithMods(
                    mode,
                    converted.difficulty,
                    applicableMods,
                );
            }
        });

        const processor = new BeatmapProcessor(converted);

        processor.preProcess(mode);

        // Compute default values for hit objects, including creating nested hit objects in-case they're needed.
        converted.hitObjects.objects.forEach((hitObject) => {
            hitObject.applyDefaults(
                converted.controlPoints,
                converted.difficulty,
                mode,
            );
        });

        applicableMods.forEach((mod) => {
            if (mod.isApplicableToHitObject()) {
                for (const hitObject of converted.hitObjects.objects) {
                    mod.applyToHitObject(mode, hitObject, adjustmentMods);
                }
            }
        });

        applicableMods.forEach((mod) => {
            if (mod.isApplicableToHitObjectWithMods()) {
                for (const hitObject of converted.hitObjects.objects) {
                    mod.applyToHitObjectWithMods(
                        mode,
                        hitObject,
                        applicableMods,
                    );
                }
            }
        });

        processor.postProcess();

        applicableMods.forEach((mod) => {
            if (mod.isApplicableToBeatmap()) {
                mod.applyToBeatmap(converted);
            }
        });

        return converted;
    }

    /**
     * Returns a string representative of the class.
     */
    toString(): string {
        let res = this.metadata.artist + " - " + this.metadata.title + " [";
        if (this.metadata.titleUnicode || this.metadata.artistUnicode) {
            res +=
                "(" +
                this.metadata.artistUnicode +
                " - " +
                this.metadata.titleUnicode +
                ")";
        }
        res +=
            this.metadata.version +
            "] mapped by " +
            this.metadata.creator +
            "\n" +
            "\n" +
            "AR" +
            MathUtils.round(this.difficulty.ar, 2).toString() +
            " " +
            "OD" +
            MathUtils.round(this.difficulty.od, 2).toString() +
            " " +
            "CS" +
            MathUtils.round(this.difficulty.cs, 2).toString() +
            " " +
            "HP" +
            MathUtils.round(this.difficulty.hp, 2).toString() +
            "\n" +
            this.hitObjects.circles.toString() +
            " circles, " +
            this.hitObjects.sliders.toString() +
            " sliders, " +
            this.hitObjects.spinners.toString() +
            " spinners" +
            "\n" +
            this.maxCombo.toString() +
            " max combo";
        return res;
    }
}
