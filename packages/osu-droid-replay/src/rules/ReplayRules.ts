import { type Slider } from "@rian8337/osu-base";
import { ReplayVersions } from "../constants/ReplayVersions";
import { type ReplayObjectData } from "../data/ReplayObjectData";
import { type SliderHeadHitEvaluation } from "./SliderHeadHitEvaluation";

/**
 * The gameplay rules that differ between replay versions, each as its own switch.
 */
export interface ReplayRulesOptions {
    /**
     * Whether the slider head's late hit window is capped at the slider's duration
     * (`GameplaySlider.getLateHitThreshold`).
     */
    readonly capsHeadLateWindow: boolean;

    /**
     * Whether a head whose 50 hit window is longer than the slider is considered to not exist when
     * it was not hit before the slider ended (`GameplaySlider.onSliderHeadHit`).
     */
    readonly headMayNotExist: boolean;

    /**
     * Whether the slider end awards combo even when it is not tracked (`GameplaySlider`:
     * `isTracking || replayVersion < 6`).
     */
    readonly untrackedTailAwardsCombo: boolean;
}

/**
 * The gameplay rules of an osu!droid replay version. Rules that differ between versions are applied
 * here, so that callers hold the rules of the replay they read and never see a version number.
 *
 * Source: osu!droid's `GameplaySlider.java`.
 */
export class ReplayRules {
    /**
     * Creates the rules of a replay version.
     *
     * @param replayVersion The replay version, from {@link ReplayVersions.oldestPlayable} to
     * {@link ReplayVersions.latest}.
     * @returns The rules of the replay version.
     * @throws A `RangeError` if the version is not an integer in that range.
     */
    static createForVersion(replayVersion: number): ReplayRules {
        if (
            !Number.isInteger(replayVersion) ||
            replayVersion < ReplayVersions.oldestPlayable ||
            replayVersion > ReplayVersions.latest
        ) {
            throw new RangeError(
                `Unsupported replay version ${replayVersion.toString()} (supported: ${ReplayVersions.oldestPlayable.toString()}-${ReplayVersions.latest.toString()})`,
            );
        }

        return new ReplayRules({
            // The late window is capped in replays up to version 7.
            capsHeadLateWindow: replayVersion <= 7,
            headMayNotExist: replayVersion < 6,
            untrackedTailAwardsCombo: replayVersion < 6,
        });
    }

    constructor(
        /**
         * The switches these rules apply.
         */
        readonly options: ReplayRulesOptions,
    ) {}

    /**
     * Determines whether (and when) a slider's head was hit, the way `GameplaySlider.onSliderHeadHit`
     * does. Both bounds of the hit window are inclusive.
     *
     * @param slider The slider whose head to evaluate.
     * @param data The replay data of the slider.
     * @returns The evaluation of the slider's head.
     */
    evaluateSliderHeadHit(
        slider: Slider,
        data: ReplayObjectData,
    ): SliderHeadHitEvaluation {
        const { hitWindow } = slider.head;

        if (hitWindow === null) {
            return {
                wasHit: false,
                wasHitInWindow: false,
                wasJudged: false,
                hitTime: slider.startTime,
            };
        }

        const { mehWindow } = hitWindow;
        const lateHitThreshold = this.options.capsHeadLateWindow
            ? Math.min(mehWindow, slider.duration)
            : mehWindow;

        const wasHitInWindow =
            -mehWindow <= data.accuracy && data.accuracy <= lateHitThreshold;

        if (!this.options.headMayNotExist || mehWindow <= slider.duration) {
            return {
                wasHit: wasHitInWindow,
                wasHitInWindow,
                wasJudged: true,
                // A head that was not hit in time is judged when the game's replay reaches its
                // recorded accuracy, or when the slider is over if that comes first.
                hitTime:
                    slider.startTime + Math.min(data.accuracy, slider.duration),
            };
        }

        // The 50 window outlasts the slider: the head counts as hit (and judged) when it was hit by
        // the slider's end, and otherwise is considered to not exist.
        if (data.accuracy <= slider.duration) {
            return {
                wasHit: true,
                wasHitInWindow,
                wasJudged: true,
                hitTime: slider.startTime + data.accuracy,
            };
        }

        return {
            wasHit: false,
            wasHitInWindow,
            wasJudged: false,
            hitTime: slider.startTime,
        };
    }

    /**
     * Whether the slider end awards combo.
     *
     * @param tailTracked Whether the slider end was tracked.
     * @returns Whether the slider end awards combo.
     */
    doesTailAwardCombo(tailTracked: boolean): boolean {
        return tailTracked || this.options.untrackedTailAwardsCombo;
    }

    /**
     * The time from which the slider's nested parts after the head are judged: the head's hit time,
     * or the slider's end time when the head was never judged.
     *
     * @param slider The slider.
     * @param head The evaluation of the slider's head.
     * @returns The time, in milliseconds.
     */
    getNestedJudgementStart(
        slider: Slider,
        head: SliderHeadHitEvaluation,
    ): number {
        return head.wasJudged ? head.hitTime : slider.endTime;
    }
}
