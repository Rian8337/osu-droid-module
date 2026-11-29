import {
    Accuracy,
    Beatmap,
    Circle,
    DroidAPIRequestBuilder,
    DroidPlayableBeatmap,
    HitResult,
    HitWindow,
    HitWindowFactory,
    MathUtils,
    ModMap,
    ModPrecise,
    RequestResponse,
    Slider,
    SliderRepeat,
    SliderTail,
    SliderTick,
    Spinner,
} from "@rian8337/osu-base";
import { IExtendedDroidDifficultyAttributes } from "@rian8337/osu-difficulty-calculator";
import { IExtendedDroidDifficultyAttributes as IRebalanceExtendedDroidDifficultyAttributes } from "@rian8337/osu-rebalance-difficulty-calculator";
import { ReplayData, ReplayDecoder } from "@rian8337/osu-droid-replay";
import { RebalanceSliderCheeseChecker } from "./analysis/RebalanceSliderCheeseChecker";
import { RebalanceThreeFingerChecker } from "./analysis/RebalanceThreeFingerChecker";
import { SliderCheeseChecker } from "./analysis/SliderCheeseChecker";
import { ThreeFingerChecker } from "./analysis/ThreeFingerChecker";
import { TwoHandChecker } from "./analysis/TwoHandChecker";
import {
    SliderHitInformation,
    SliderNestedHitObjectInformation,
} from "./data/SliderHitInformation";

export interface HitErrorInformation {
    negativeAvg: number;
    positiveAvg: number;
    unstableRate: number;
}

/**
 * A replay analyzer that analyzes a replay from osu!droid.
 *
 * Created by reverse engineering the replay parser from the game itself, which can be found {@link https://github.com/osudroid/osu-droid/blob/master/src/ru/nsu/ccfit/zuev/osu/scoring/Replay.java here}.
 *
 * Once analyzed, the result can be accessed via the `data` property.
 */
export class ReplayAnalyzer {
    /**
     * The score ID of the replay.
     */
    scoreID?: number;

    /**
     * The original odr file of the replay.
     */
    originalODR: Buffer | null = null;

    /**
     * The replay's Java object stream, the decompressed content of its odr file.
     *
     * When set, `analyze()` decodes it instead of {@link originalODR}. `analyze()` does not set it.
     */
    fixedODR: Buffer | null = null;

    /**
     * Whether or not the play is considered using >=3 finger abuse.
     */
    is3Finger?: boolean;

    /**
     * Whether or not the play is considered 2-handed.
     */
    is2Hand?: boolean;

    /**
     * The beatmap that is being analyzed. `DroidDifficultyCalculator` or `RebalanceDroidDifficultyCalculator` is required for three finger or two hand analyzing.
     *
     * Replays before version 3 do not record their mods. For those, the mods of a `DroidPlayableBeatmap`, or else
     * of `difficultyAttributes`, are used. Replay version 1 cursor positions need them to undo the Hard Rock flip,
     * so set this before calling `analyze()`.
     */
    get beatmap(): Beatmap | DroidPlayableBeatmap | undefined {
        return this._beatmap;
    }

    set beatmap(value: Beatmap | DroidPlayableBeatmap | undefined) {
        this._beatmap = value;

        // Invalidate a previously built playable beatmap.
        this.playableBeatmap =
            value instanceof DroidPlayableBeatmap ? value : undefined;
    }

    private _beatmap?: Beatmap | DroidPlayableBeatmap;

    /**
     * The difficulty attributes of the beatmap.
     */
    difficultyAttributes?:
        | IExtendedDroidDifficultyAttributes
        | IRebalanceExtendedDroidDifficultyAttributes;

    /**
     * The results of the analyzer. `null` when initialized.
     */
    data: ReplayData | null = null;

    /**
     * Penalty value used to penalize dpp for 2-hand.
     */
    aimPenalty = 1;

    /**
     * Penalty value used to penalize dpp for 3 finger abuse.
     */
    tapPenalty = 1;

    /**
     * Penalty values used to penalize dpp for slider cheesing.
     */
    sliderCheesePenalty = 1;

    /**
     * Whether this replay has been checked against 3 finger usage.
     */
    hasBeenCheckedFor3Finger = false;

    /**
     * Whether this replay has been checked against 2 hand usage.
     */
    hasBeenCheckedFor2Hand = false;

    /**
     * Whether this replay has been checked against slider cheesing.
     */
    hasBeenCheckedForSliderCheesing = false;

    /**
     * The amount of two-handed objects.
     */
    twoHandedNoteCount = 0;

    private playableBeatmap?: DroidPlayableBeatmap;

    constructor(values?: {
        /**
         * The ID of the score.
         */
        scoreID?: number;

        /**
         * The beatmap to analyze.
         */
        map?: Beatmap | DroidPlayableBeatmap;

        /**
         * The difficulty attributes.
         */
        difficultyAttributes?:
            | IExtendedDroidDifficultyAttributes
            | IRebalanceExtendedDroidDifficultyAttributes;
    }) {
        this.scoreID = values?.scoreID;
        this.beatmap = values?.map;
        this.difficultyAttributes = values?.difficultyAttributes;
    }

    /**
     * Analyzes a replay.
     */
    async analyze(): Promise<ReplayAnalyzer> {
        if (!this.originalODR && !this.fixedODR) {
            this.originalODR = await this.downloadReplay();
        }

        const file = this.fixedODR ?? this.originalODR;

        if (!file) {
            return this;
        }

        try {
            this.data = new ReplayDecoder().decode(file, {
                beatmap: this.beatmap,
                mods: this.getUnrecordedMods(),
            });
        } catch {
            // The replay is corrupt, truncated, or of a newer version than the decoder can read.
        }

        return this;
    }

    /**
     * Gets hit error information of the replay.
     *
     * `analyze()` must be called before calling this, and `beatmap` must be defined.
     */
    calculateHitError(): HitErrorInformation | null {
        if (!this.data || !this.beatmap) {
            return null;
        }

        const hitObjectData = this.data.hitObjectData;
        let positiveCount = 0;
        let negativeCount = 0;
        let positiveTotal = 0;
        let negativeTotal = 0;

        const { objects } = this.getPlayableBeatmap().hitObjects;
        const { mehWindow } = this.getBeatmapHitWindow()!;

        const accuracies: number[] = [];

        for (let i = 0; i < hitObjectData.length; ++i) {
            const v = hitObjectData[i];
            const o = objects[i];

            if (o instanceof Spinner || v.result === HitResult.Miss) {
                continue;
            }

            const { accuracy } = v;

            // Do not include slider breaks.
            if (
                o instanceof Slider &&
                !this.isSliderHeadHit(
                    o,
                    accuracy,
                    mehWindow,
                    this.data.replayVersion,
                )
            ) {
                continue;
            }

            accuracies.push(accuracy);

            if (accuracy >= 0) {
                positiveTotal += accuracy;
                ++positiveCount;
            } else {
                negativeTotal += accuracy;
                ++negativeCount;
            }
        }

        return {
            positiveAvg: positiveTotal / positiveCount || 0,
            negativeAvg: negativeTotal / negativeCount || 0,
            unstableRate: MathUtils.calculateStandardDeviation(accuracies) * 10,
        };
    }

    /**
     * Obtains the amount of slider nested objects hit in the replay.
     *
     * This requires `analyze()` to be called first and `beatmap` to be defined.
     *
     * @returns Slider hit information or `null` if the replay has not been analyzed or the beatmap is not defined.
     */
    obtainSliderHitInformation(): SliderHitInformation | null {
        const { data } = this;

        if (!data || !this.beatmap) {
            return null;
        }

        const beatmap = this.getPlayableBeatmap();

        const sliderInformation: SliderHitInformation = {
            head: { obtained: 0, total: beatmap.hitObjects.sliders },
            tick: { obtained: 0, total: 0 },
            repeat: { obtained: 0, total: 0 },
            end: { obtained: 0, total: 0 },
        };

        const hitWindow = this.getBeatmapHitWindow()!;

        for (let i = 0; i < data.hitObjectData.length; ++i) {
            const object = beatmap.hitObjects.objects[i];
            const objectData = data.hitObjectData[i];

            if (!(object instanceof Slider)) {
                continue;
            }

            if (
                this.isSliderHeadHit(
                    object,
                    objectData.accuracy,
                    hitWindow.mehWindow,
                    data.replayVersion,
                )
            ) {
                ++sliderInformation.head.obtained;
            }

            for (let j = 1; j < object.nestedHitObjects.length; ++j) {
                const nested = object.nestedHitObjects[j];
                let tickInformation: SliderNestedHitObjectInformation;

                switch (true) {
                    case nested instanceof SliderTick:
                        tickInformation = sliderInformation.tick;
                        break;

                    case nested instanceof SliderRepeat:
                        tickInformation = sliderInformation.repeat;
                        break;

                    case nested instanceof SliderTail:
                        tickInformation = sliderInformation.end;
                        break;

                    default:
                        continue;
                }

                ++tickInformation.total;

                if (objectData.tickset[j - 1]) {
                    ++tickInformation.obtained;
                }
            }
        }

        return sliderInformation;
    }

    /**
     * Simulates a hit window for the replay.
     *
     * This does not account for required spins in a spinner.
     *
     * Requires `analyze()` to be called first and `beatmap` to be defined.
     *
     * @param hitWindow The hit window to simulate.
     * @returns The accuracy of the replay based on the hit window, or `null` if the replay has not been analyzed or the beatmap is not defined.
     */
    simulateHitWindow(hitWindow: HitWindow): Accuracy | null {
        const { data, beatmap } = this;

        if (!data || !beatmap) {
            return null;
        }

        const accuracy = new Accuracy({ n300: 0, n100: 0, n50: 0, nmiss: 0 });

        for (let i = 0; i < data.hitObjectData.length; ++i) {
            const object = beatmap.hitObjects.objects[i];
            const objectData = data.hitObjectData[i];
            const hitAccuracy = Math.abs(objectData.accuracy);

            let { result } = objectData;

            if (object instanceof Circle) {
                if (hitAccuracy <= hitWindow.greatWindow) {
                    result = HitResult.Great;
                } else if (hitAccuracy <= hitWindow.okWindow) {
                    result = HitResult.Good;
                } else if (hitAccuracy <= hitWindow.mehWindow) {
                    result = HitResult.Meh;
                } else {
                    result = HitResult.Miss;
                }
            } else if (object instanceof Slider) {
                if (
                    hitAccuracy <=
                    Math.min(hitWindow.mehWindow, object.duration)
                ) {
                    let ticksObtained = 1;

                    for (let j = 1; j < object.nestedHitObjects.length; ++j) {
                        if (objectData.tickset[j - 1]) {
                            ++ticksObtained;
                        }
                    }

                    if (ticksObtained === object.nestedHitObjects.length) {
                        result = HitResult.Great;
                    } else if (
                        ticksObtained >=
                        Math.trunc(object.nestedHitObjects.length / 2)
                    ) {
                        result = HitResult.Good;
                    } else if (ticksObtained > 0) {
                        result = HitResult.Meh;
                    } else {
                        result = HitResult.Miss;
                    }
                } else {
                    result = HitResult.Miss;
                }
            }

            switch (result) {
                case HitResult.Miss:
                    ++accuracy.nmiss;
                    break;

                case HitResult.Meh:
                    ++accuracy.n50;
                    break;

                case HitResult.Good:
                    ++accuracy.n100;
                    break;

                case HitResult.Great:
                    ++accuracy.n300;
                    break;
            }
        }

        return accuracy;
    }

    /**
     * Checks if a play is using 3 fingers.
     *
     * Requires `analyze()` to be called first and `map` and `difficultyAttributes` to be defined.
     */
    checkFor3Finger(): void {
        if (!this.beatmap || !this.data || !this.difficultyAttributes) {
            return;
        }

        this.playableBeatmap ??= this.constructPlayableBeatmap();

        const threeFingerChecker =
            this.difficultyAttributes.mode === "rebalance"
                ? new RebalanceThreeFingerChecker(
                      this.playableBeatmap,
                      this.data,
                      this.difficultyAttributes,
                  )
                : new ThreeFingerChecker(
                      this.playableBeatmap,
                      this.data,
                      this.difficultyAttributes,
                  );

        const result = threeFingerChecker.check();

        this.is3Finger = result.is3Finger;
        this.tapPenalty = result.penalty;
        this.hasBeenCheckedFor3Finger = true;
    }

    /**
     * Checks if a play is using 2 hands.
     *
     * Requires `analyze()` to be called first as well as `beatmap` and `difficultyAttributes` to be defined.
     */
    checkFor2Hand(): void {
        if (!this.beatmap || !this.difficultyAttributes || !this.data) {
            return;
        }

        this.playableBeatmap ??= this.constructPlayableBeatmap();

        const twoHandChecker = new TwoHandChecker(
            this.playableBeatmap,
            this.difficultyAttributes,
            this.data,
        );
        const result = twoHandChecker.check();

        this.is2Hand = result.is2Hand;
        this.twoHandedNoteCount = result.twoHandedNoteCount;
        this.hasBeenCheckedFor2Hand = true;
    }

    /**
     * Checks if a play has cheesed sliders.
     *
     * Requires `analyze()` to be called first and `map` and `difficultyAttributes` to be defined.
     */
    checkForSliderCheesing(): void {
        if (!this.beatmap || !this.data || !this.difficultyAttributes) {
            return;
        }

        this.playableBeatmap ??= this.constructPlayableBeatmap();

        const sliderCheeseChecker =
            this.difficultyAttributes.mode === "rebalance"
                ? new RebalanceSliderCheeseChecker(
                      this.playableBeatmap,
                      this.data,
                      this.difficultyAttributes,
                  )
                : new SliderCheeseChecker(
                      this.playableBeatmap,
                      this.data,
                      this.difficultyAttributes,
                  );

        this.sliderCheesePenalty = sliderCheeseChecker.check();
        this.hasBeenCheckedForSliderCheesing = true;
    }

    /**
     * Downloads the given score ID's replay.
     */
    private async downloadReplay(): Promise<Buffer | null> {
        if (this.scoreID === undefined) {
            return null;
        }

        const apiRequestBuilder = new DroidAPIRequestBuilder()
            .setRequireAPIkey(false)
            .setEndpoint("upload")
            .addParameter("", `${this.scoreID.toString()}.odr`);

        let result: RequestResponse;

        try {
            result = await apiRequestBuilder.sendRequest();
        } catch (e) {
            console.error(
                `Error retrieving replay for score ID ${this.scoreID.toString()}: ${(e as Error).message}`,
            );

            return null;
        }

        if (result.statusCode !== 200) {
            console.error(
                `Error retrieving replay for score ID ${this.scoreID.toString()}: ${result.describeFailure()}`,
            );

            return null;
        }

        return result.data;
    }

    private constructPlayableBeatmap(): DroidPlayableBeatmap {
        if (this.beatmap instanceof DroidPlayableBeatmap) {
            return this.beatmap;
        }

        if (!this.beatmap || !this.data) {
            throw new Error("Beatmap and replay data must be defined.");
        }

        const mods = this.data.isReplayV3()
            ? this.data.convertedMods
            : this.difficultyAttributes?.mods;

        return this.beatmap.createDroidPlayableBeatmap(mods);
    }

    /**
     * Gets the mods of a replay that does not record them (replay version 1 and 2), if they are known.
     */
    private getUnrecordedMods(): ModMap | undefined {
        return this.beatmap instanceof DroidPlayableBeatmap
            ? this.beatmap.mods
            : this.difficultyAttributes?.mods;
    }

    private getPlayableBeatmap(): DroidPlayableBeatmap {
        this.playableBeatmap ??= this.constructPlayableBeatmap();

        return this.playableBeatmap;
    }

    private getBeatmapHitWindow() {
        if (!this.data || !this.beatmap) {
            return null;
        }

        const { difficulty, mods } = this.getPlayableBeatmap();

        return HitWindowFactory.createDroid(
            difficulty.od,
            mods.has(ModPrecise),
        );
    }

    /**
     * Determines whether the game counts a slider's head as hit at a hit offset.
     *
     * @param slider The slider.
     * @param accuracy The hit offset of the slider's head, in milliseconds.
     * @param mehWindow The meh hit window, in milliseconds.
     * @param replayVersion The version of the replay the hit offset comes from.
     */
    private isSliderHeadHit(
        slider: Slider,
        accuracy: number,
        mehWindow: number,
        replayVersion: number,
    ): boolean {
        // Before replay version 8, the slider head's hit window is capped to the duration of the slider.
        const lateHitThreshold =
            replayVersion < 8
                ? Math.min(mehWindow, slider.duration)
                : mehWindow;

        // Before replay version 6, when the meh window is longer than the slider, the slider head counts as hit
        // whenever it is hit before the slider ends, however early.
        if (replayVersion < 6 && mehWindow > slider.duration) {
            return accuracy <= lateHitThreshold;
        }

        return -mehWindow <= accuracy && accuracy <= lateHitThreshold;
    }
}
