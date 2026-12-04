import {
    BeatmapDecoder,
    HitResult,
    Modes,
    ModMap,
    Slider,
} from "@rian8337/osu-base";
import { describe, expect, test } from "vitest";
import {
    type ReplayObjectData,
    ReplayRules,
    ReplayVersions,
    type SliderHeadHitEvaluation,
} from "../../src";

/**
 * Builds a single-span slider starting at 1000 ms. At 140 px/beat and 500 ms/beat a slider's
 * duration in ms is `lengthPx / 0.28`.
 */
const makeSlider = (lengthPx: number): Slider => {
    const text = [
        "osu file format v14",
        "",
        "[General]",
        "Mode: 0",
        "",
        "[Difficulty]",
        "HPDrainRate:5",
        "CircleSize:4",
        "OverallDifficulty:5",
        "ApproachRate:9",
        "SliderMultiplier:1.4",
        "SliderTickRate:1",
        "",
        "[TimingPoints]",
        "0,500,4,2,0,100,1,0",
        "",
        "[HitObjects]",
        `256,192,1000,2,0,L|${(256 + lengthPx).toString()}:192,1,${lengthPx.toString()}`,
    ].join("\n");

    const beatmap = new BeatmapDecoder().decode(
        text,
        Modes.Droid,
        false,
    ).result;
    const slider = beatmap.createDroidPlayableBeatmap(new ModMap()).hitObjects
        .objects[0];

    if (!(slider instanceof Slider)) {
        throw new Error("Expected a slider");
    }

    return slider;
};

const dataWith = (accuracy: number): ReplayObjectData => ({
    accuracy,
    result: HitResult.Great,
    tickset: [true, true],
});

const mehOf = (slider: Slider): number => {
    const window = slider.head.hitWindow;

    if (window === null) {
        throw new Error("Expected a head hit window");
    }

    return window.mehWindow;
};

/** A slider whose duration is well beyond its meh window. */
const longSlider = makeSlider(280);

/** A slider whose duration is shorter than its meh window. */
const shortSlider = makeSlider(14);

const legacy = ReplayRules.createForVersion(1);
const cappedHead = ReplayRules.createForVersion(6);
const current = ReplayRules.createForVersion(8);

describe("Test the fixture sliders", () => {
    test("Have the durations the version tests rely on", () => {
        expect(longSlider.duration).toBeGreaterThan(mehOf(longSlider));
        expect(shortSlider.duration).toBeLessThan(mehOf(shortSlider));
        expect(shortSlider.duration).toBeGreaterThan(0);
    });
});

describe("Test replay rules for a version", () => {
    test.each([
        [1, true, true, true],
        [2, true, true, true],
        [3, true, true, true],
        [4, true, true, true],
        [5, true, true, true],
        [6, true, false, false],
        [7, true, false, false],
        [8, false, false, false],
        [9, false, false, false],
    ])(
        "Version %i: caps late window %s, head may not exist %s, untracked tail awards combo %s",
        (
            version,
            capsHeadLateWindow,
            headMayNotExist,
            untrackedTailAwardsCombo,
        ) => {
            expect(ReplayRules.createForVersion(version).options).toEqual({
                capsHeadLateWindow,
                headMayNotExist,
                untrackedTailAwardsCombo,
            });
        },
    );

    test("Reject versions outside the playable range", () => {
        expect(() => ReplayRules.createForVersion(0)).toThrow(RangeError);
        expect(() => ReplayRules.createForVersion(10)).toThrow(RangeError);
        expect(() => ReplayRules.createForVersion(5.5)).toThrow(RangeError);
        expect(() => ReplayRules.createForVersion(Number.NaN)).toThrow(
            RangeError,
        );
    });

    test("Take the version bounds from ReplayVersions", () => {
        expect(ReplayVersions.oldestPlayable).toBe(1);
        expect(ReplayVersions.latest).toBe(9);

        expect(() =>
            ReplayRules.createForVersion(ReplayVersions.oldestPlayable),
        ).not.toThrow();
        expect(() =>
            ReplayRules.createForVersion(ReplayVersions.latest),
        ).not.toThrow();
    });
});

describe("Test slider head evaluation with the current rules", () => {
    test("Hit at exactly the meh window (inclusive late bound)", () => {
        const meh = mehOf(longSlider);

        expect(
            current.evaluateSliderHeadHit(longSlider, dataWith(meh)),
        ).toEqual({
            wasHit: true,
            wasHitInWindow: true,
            wasJudged: true,
            hitTime: longSlider.startTime + meh,
        });
    });

    test("Hit at exactly minus the meh window (inclusive early bound)", () => {
        const meh = mehOf(longSlider);
        const head = current.evaluateSliderHeadHit(longSlider, dataWith(-meh));

        expect(head.wasHit).toBe(true);
        expect(head.hitTime).toBe(longSlider.startTime - meh);
    });

    test("Miss one past the meh window and judge it at the recorded accuracy", () => {
        const meh = mehOf(longSlider);
        const head = current.evaluateSliderHeadHit(
            longSlider,
            dataWith(meh + 1),
        );

        expect(head.wasHit).toBe(false);
        expect(head.wasHitInWindow).toBe(false);
        expect(head.wasJudged).toBe(true);
        expect(head.hitTime).toBe(longSlider.startTime + meh + 1);
    });

    test("Judge a miss recorded 13 ms past the meh window at that accuracy", () => {
        // The game records a head that was not hit in time at its meh window plus 13 ms.
        const accuracy = Math.trunc(mehOf(longSlider) + 13);
        const head = current.evaluateSliderHeadHit(
            longSlider,
            dataWith(accuracy),
        );

        expect(head.wasHit).toBe(false);
        expect(head.hitTime).toBe(longSlider.startTime + accuracy);
    });

    test("Judge a miss at the slider's end when it was recorded after it", () => {
        const head = current.evaluateSliderHeadHit(
            longSlider,
            dataWith(longSlider.duration + 500),
        );

        expect(head.wasHit).toBe(false);
        expect(head.wasJudged).toBe(true);
        expect(head.hitTime).toBe(longSlider.endTime);
    });

    test("Judge a miss on a slider shorter than its meh window at the slider's end", () => {
        // The game judges the head when the slider is over, not when the window ends.
        const accuracy = Math.trunc(mehOf(shortSlider) + 13);
        const head = current.evaluateSliderHeadHit(
            shortSlider,
            dataWith(accuracy),
        );

        expect(head.wasHit).toBe(false);
        expect(head.wasJudged).toBe(true);
        expect(head.hitTime).toBe(shortSlider.endTime);
    });

    test("Judge an early miss at its recorded accuracy", () => {
        const accuracy = -mehOf(longSlider) - 5;
        const head = current.evaluateSliderHeadHit(
            longSlider,
            dataWith(accuracy),
        );

        expect(head.wasHit).toBe(false);
        expect(head.hitTime).toBe(longSlider.startTime + accuracy);
    });

    test("Do not cap the late window to a slider shorter than its meh window", () => {
        const meh = mehOf(shortSlider);
        const accuracy = shortSlider.duration + 1;
        const head = current.evaluateSliderHeadHit(
            shortSlider,
            dataWith(accuracy),
        );

        expect(head.wasHit).toBe(true);
        expect(head.wasJudged).toBe(true);
        // A head is never judged after its slider is over.
        expect(head.hitTime).toBe(shortSlider.endTime);
        expect(accuracy).toBeLessThanOrEqual(meh);
    });

    test("Award tail combo only when tracked", () => {
        expect(current.doesTailAwardCombo(true)).toBe(true);
        expect(current.doesTailAwardCombo(false)).toBe(false);
    });

    test("Start nested judgements at the head's hit time", () => {
        const head = current.evaluateSliderHeadHit(longSlider, dataWith(10));

        expect(current.getNestedJudgementStart(longSlider, head)).toBe(
            longSlider.startTime + 10,
        );
    });
});

describe("Test slider head evaluation without a head hit window", () => {
    test("Report an unjudged miss at the slider's start", () => {
        // Only what the rules read of a slider whose head has no hit window.
        const noWindow = {
            startTime: longSlider.startTime,
            head: { hitWindow: null },
        } as unknown as Slider;

        // A slider whose head has no hit window is never judged, in any version.
        for (const rules of [legacy, cappedHead, current]) {
            expect(rules.evaluateSliderHeadHit(noWindow, dataWith(0))).toEqual({
                wasHit: false,
                wasHitInWindow: false,
                wasJudged: false,
                hitTime: longSlider.startTime,
            } satisfies SliderHeadHitEvaluation);
        }
    });
});

describe("Test slider head evaluation with a capped late window", () => {
    test("Cap the late window to the slider's duration", () => {
        const accuracy = shortSlider.duration + 1;
        const head = cappedHead.evaluateSliderHeadHit(
            shortSlider,
            dataWith(accuracy),
        );

        expect(head.wasHit).toBe(false);
        expect(head.wasHitInWindow).toBe(false);
        expect(head.wasJudged).toBe(true);
        expect(head.hitTime).toBe(shortSlider.startTime + shortSlider.duration);
    });

    test("Judge a miss on a long slider at its recorded accuracy", () => {
        const accuracy = Math.trunc(mehOf(longSlider) + 13);
        const head = cappedHead.evaluateSliderHeadHit(
            longSlider,
            dataWith(accuracy),
        );

        expect(head.wasHit).toBe(false);
        expect(head.hitTime).toBe(longSlider.startTime + accuracy);
    });

    test("Still hit at exactly the slider's duration", () => {
        const head = cappedHead.evaluateSliderHeadHit(
            shortSlider,
            dataWith(shortSlider.duration),
        );

        expect(head.wasHit).toBe(true);
        expect(head.hitTime).toBe(shortSlider.endTime);
    });

    test("Behave like the current rules when the meh window fits inside the slider", () => {
        const meh = mehOf(longSlider);

        for (const accuracy of [-meh, 0, meh, meh + 1]) {
            expect(
                cappedHead.evaluateSliderHeadHit(
                    longSlider,
                    dataWith(accuracy),
                ),
            ).toEqual(
                current.evaluateSliderHeadHit(longSlider, dataWith(accuracy)),
            );
        }
    });

    test("Award tail combo only when tracked", () => {
        expect(cappedHead.doesTailAwardCombo(true)).toBe(true);
        expect(cappedHead.doesTailAwardCombo(false)).toBe(false);
    });
});

describe("Test slider head evaluation when the head may not exist", () => {
    test("Fall back to a hit when the head was hit by the slider's end, inside the window", () => {
        const accuracy = shortSlider.duration;

        expect(
            legacy.evaluateSliderHeadHit(shortSlider, dataWith(accuracy)),
        ).toEqual({
            wasHit: true,
            wasHitInWindow: true,
            wasJudged: true,
            hitTime: shortSlider.startTime + accuracy,
        });
    });

    test("Flag the fallback hit as outside the window when it was hit too early", () => {
        const accuracy = -mehOf(shortSlider) - 5;
        const head = legacy.evaluateSliderHeadHit(
            shortSlider,
            dataWith(accuracy),
        );

        expect(head.wasHit).toBe(true);
        expect(head.wasJudged).toBe(true);
        expect(head.wasHitInWindow).toBe(false);
        expect(head.hitTime).toBe(shortSlider.startTime + accuracy);
    });

    test("Leave the head unjudged when it was not hit by the slider's end", () => {
        expect(
            legacy.evaluateSliderHeadHit(
                shortSlider,
                dataWith(shortSlider.duration + 1),
            ),
        ).toEqual({
            wasHit: false,
            wasHitInWindow: false,
            wasJudged: false,
            hitTime: shortSlider.startTime,
        });
    });

    test("Behave like the capped rules when the meh window fits inside the slider", () => {
        const meh = mehOf(longSlider);

        for (const accuracy of [-meh, 0, meh, meh + 1, 10000]) {
            expect(
                legacy.evaluateSliderHeadHit(longSlider, dataWith(accuracy)),
            ).toEqual(
                cappedHead.evaluateSliderHeadHit(
                    longSlider,
                    dataWith(accuracy),
                ),
            );
        }
    });

    test("Award tail combo even when untracked", () => {
        expect(legacy.doesTailAwardCombo(false)).toBe(true);
        expect(legacy.doesTailAwardCombo(true)).toBe(true);
    });

    test("Start nested judgements at the slider's end for an unjudged head", () => {
        const head = legacy.evaluateSliderHeadHit(
            shortSlider,
            dataWith(shortSlider.duration + 1),
        );

        expect(legacy.getNestedJudgementStart(shortSlider, head)).toBe(
            shortSlider.endTime,
        );
    });

    test("Start nested judgements at the hit time for a judged head", () => {
        const head = legacy.evaluateSliderHeadHit(shortSlider, dataWith(5));

        expect(legacy.getNestedJudgementStart(shortSlider, head)).toBe(
            shortSlider.startTime + 5,
        );
    });
});
