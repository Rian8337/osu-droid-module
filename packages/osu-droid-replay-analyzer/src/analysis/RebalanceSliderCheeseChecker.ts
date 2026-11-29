import {
    DroidHitWindow,
    DroidPlayableBeatmap,
    HitResult,
    Interpolation,
    MathUtils,
    ModHardRock,
    ModPrecise,
    Playfield,
    PreciseDroidHitWindow,
    Slider,
    Utils,
    Vector2,
} from "@rian8337/osu-base";
import { IExtendedDroidDifficultyAttributes as IRebalanceExtendedDroidDifficultyAttributes } from "@rian8337/osu-rebalance-difficulty-calculator";
import { MovementType } from "../constants/MovementType";
import { CursorOccurrence } from "../data/CursorOccurrence";
import { CursorOccurrenceGroup } from "../data/CursorOccurrenceGroup";
import { ReplayData } from "../data/ReplayData";

/**
 * Utility to check whether relevant sliders in a beatmap are cheesed for rebalance scores.
 */
export class RebalanceSliderCheeseChecker {
    /**
     * The beatmap that is being analyzed.
     */
    readonly beatmap: DroidPlayableBeatmap;

    /**
     * The data of the replay.
     */
    readonly data: ReplayData;

    /**
     * The difficulty attributes of the beatmap.
     */
    readonly difficultyAttributes: IRebalanceExtendedDroidDifficultyAttributes;

    /**
     * The 50 osu!droid hit window of the analyzed beatmap.
     */
    private readonly hitWindow50: number;

    private readonly isHardRock: boolean;

    /**
     * @param beatmap The beatmap to analyze.
     * @param data The data of the replay.
     * @param difficultyAttributes The difficulty attributes of the beatmap.
     */
    constructor(
        beatmap: DroidPlayableBeatmap,
        data: ReplayData,
        difficultyAttributes: IRebalanceExtendedDroidDifficultyAttributes,
    ) {
        this.beatmap = beatmap;
        this.data = data;
        this.difficultyAttributes = difficultyAttributes;

        this.hitWindow50 = difficultyAttributes.mods.has(ModPrecise)
            ? new PreciseDroidHitWindow(beatmap.difficulty.od).mehWindow
            : new DroidHitWindow(beatmap.difficulty.od).mehWindow;

        this.isHardRock = difficultyAttributes.mods.has(ModHardRock);
    }

    /**
     * Checks if relevant sliders in the given beatmap was cheesed.
     */
    check(): number {
        if (
            this.difficultyAttributes.difficultSliders.length === 0 ||
            this.difficultyAttributes.sliderFactor === 1
        ) {
            return 1;
        }

        const cheesedDifficultyRatings = this.checkSliderCheesing();

        return this.calculateSliderCheesePenalty(cheesedDifficultyRatings);
    }

    /**
     * Checks for sliders that were cheesed.
     */
    private checkSliderCheesing(): number[] {
        const { objects } = this.beatmap.hitObjects;
        const cheesedDifficultyRatings: number[] = [];

        // Current loop indices are stored for efficiency.
        const cursorLoopIndices = Utils.initializeArray(
            this.data.cursorMovement.length,
            0,
        );
        const acceptableRadius = objects[0].radius * 2;

        // Sort difficult sliders by index so that cursor loop indices work properly.
        for (const difficultSlider of this.difficultyAttributes.difficultSliders
            .slice()
            .sort((a, b) => a.index - b.index)) {
            if (difficultSlider.index >= this.data.hitObjectData.length) {
                continue;
            }

            const object = objects[difficultSlider.index] as Slider;
            const objectData = this.data.hitObjectData[difficultSlider.index];

            // If a miss or slider break occurs, we disregard the check for that slider.
            if (objectData.result === HitResult.Miss) {
                continue;
            }

            let lateHitThreshold = this.hitWindow50;

            // Before replay version 8, the slider head's hit window is capped to the duration of the slider.
            if (this.data.replayVersion < 8) {
                lateHitThreshold = Math.min(lateHitThreshold, object.duration);
            }

            if (
                objectData.accuracy < -this.hitWindow50 ||
                objectData.accuracy > lateHitThreshold
            ) {
                continue;
            }

            const objectStartPosition = object.stackedPosition;

            // These time boundaries should consider the delta time between the previous and next
            // object as well as their hit accuracy. However, they are somewhat complicated to
            // compute and the accuracy gain is small. As such, let's settle with 50 hit window.
            const minTimeLimit = object.startTime - this.hitWindow50;
            const maxTimeLimit = object.startTime + this.hitWindow50;

            // Get the closest tap distance across all cursors.
            const closestDistances: number[] = [];
            const closestGroupIndices: number[] = [];

            for (let i = 0; i < this.data.cursorMovement.length; ++i) {
                const cursorGroups =
                    this.data.cursorMovement[i].occurrenceGroups;
                let closestDistance = Number.POSITIVE_INFINITY;
                let closestIndex = cursorGroups.length;

                for (
                    let j = cursorLoopIndices[i];
                    j < cursorGroups.length;
                    j = ++cursorLoopIndices[i]
                ) {
                    const group = cursorGroups[j];

                    if (group.endTime < minTimeLimit) {
                        continue;
                    }

                    if (group.startTime > maxTimeLimit) {
                        break;
                    }

                    if (group.startTime >= minTimeLimit) {
                        const position = this.getCursorPosition(group.down);

                        const distance =
                            position.getDistance(objectStartPosition);

                        if (closestDistance > distance) {
                            closestDistance = distance;
                            closestIndex = j;
                        }

                        if (closestDistance <= acceptableRadius / 2) {
                            break;
                        }
                    }

                    // Normally, we check if there are cursor presses within the group's active time.
                    // However, some funky workarounds are used throughout the game for replays, so
                    // for the time being we only check for cursor distances across the group.
                    const { allOccurrences } = group;

                    for (let k = 1; k < allOccurrences.length; ++k) {
                        const cursor = allOccurrences[k];
                        const prevCursor = allOccurrences[k - 1];

                        let distance = Number.POSITIVE_INFINITY;

                        const currentPosition = this.getCursorPosition(cursor);
                        const prevPosition = this.getCursorPosition(prevCursor);

                        switch (cursor.id) {
                            case MovementType.Up:
                                distance =
                                    prevPosition.getDistance(
                                        objectStartPosition,
                                    );
                                break;
                            case MovementType.Move:
                                for (
                                    let mSecPassed = Math.max(
                                        prevCursor.time,
                                        minTimeLimit,
                                    );
                                    mSecPassed <=
                                    Math.min(cursor.time, maxTimeLimit);
                                    ++mSecPassed
                                ) {
                                    const t =
                                        (mSecPassed - prevCursor.time) /
                                        (cursor.time - prevCursor.time);

                                    const cursorPosition = Interpolation.lerp(
                                        prevPosition,
                                        currentPosition,
                                        t,
                                    );

                                    distance =
                                        cursorPosition.getDistance(
                                            objectStartPosition,
                                        );

                                    if (closestDistance > distance) {
                                        closestDistance = distance;
                                        closestIndex = j;
                                    }

                                    if (
                                        closestDistance <=
                                        acceptableRadius / 2
                                    ) {
                                        break;
                                    }
                                }
                        }

                        if (closestDistance > distance) {
                            closestDistance = distance;
                            closestIndex = j;
                        }

                        if (closestDistance <= acceptableRadius / 2) {
                            break;
                        }
                    }
                }

                closestDistances.push(closestDistance);
                closestGroupIndices.push(closestIndex);

                if (cursorLoopIndices[i] > 0) {
                    // Decrement the index. The previous group may also have a role on the next slider.
                    --cursorLoopIndices[i];
                }
            }

            const cursorIndex = closestDistances.indexOf(
                Math.min(...closestDistances),
            );
            const closestDistance = closestDistances[cursorIndex];

            if (closestDistance > acceptableRadius / 2) {
                cheesedDifficultyRatings.push(difficultSlider.difficultyRating);
                continue;
            }

            const group =
                this.data.cursorMovement[cursorIndex].occurrenceGroups[
                    closestGroupIndices[cursorIndex]
                ];

            let isCheesed = false;
            // Track cursor movement to see if it lands on every tick.
            let occurrenceLoopIndex = 1;
            const { allOccurrences } = group;

            // Since replay version 6, nested objects that were passed when the head is hit late are judged at the
            // time of the hit rather than at their own time.
            const headHitTime = object.startTime + objectData.accuracy;
            const judgesPassedNestedObjectsOnHeadHit =
                this.data.replayVersion >= 6;

            let headHitBallPosition: Vector2 | null = null;
            let headHitCursorPosition: Vector2 | null = null;

            for (let i = 1; i < object.nestedHitObjects.length; ++i) {
                if (isCheesed) {
                    break;
                }

                const tickWasHit = objectData.tickset[i - 1];
                if (!tickWasHit) {
                    continue;
                }

                const nestedObject = object.nestedHitObjects[i];
                const nestedPosition = nestedObject.stackedPosition;

                if (
                    judgesPassedNestedObjectsOnHeadHit &&
                    nestedObject.startTime <= headHitTime
                ) {
                    // These nested objects are hit only when the cursor is within the follow area of the ball at the
                    // time of the hit, and every one of them is within the follow area of the ball.
                    headHitBallPosition ??= object.stackedPosition.add(
                        object.curvePositionAt(
                            MathUtils.clamp(
                                (headHitTime - object.startTime) /
                                    object.duration,
                                0,
                                1,
                            ),
                        ),
                    );

                    headHitCursorPosition ??= this.getCursorPositionAt(
                        group,
                        headHitTime,
                    );

                    isCheesed =
                        headHitCursorPosition.getDistance(headHitBallPosition) >
                            acceptableRadius ||
                        nestedPosition.getDistance(headHitBallPosition) >
                            acceptableRadius;

                    continue;
                }

                while (
                    occurrenceLoopIndex < allOccurrences.length &&
                    allOccurrences[occurrenceLoopIndex].time <
                        nestedObject.startTime
                ) {
                    ++occurrenceLoopIndex;
                }

                if (occurrenceLoopIndex === allOccurrences.length) {
                    continue;
                }

                const cursor = allOccurrences[occurrenceLoopIndex];
                const prevCursor = allOccurrences[occurrenceLoopIndex - 1];

                const currentPosition = this.getCursorPosition(cursor);
                const prevPosition = this.getCursorPosition(prevCursor);

                switch (cursor.id) {
                    case MovementType.Move: {
                        // Interpolate cursor position during nested object time.
                        const t =
                            (nestedObject.startTime - prevCursor.time) /
                            (cursor.time - prevCursor.time);

                        const cursorPosition = Interpolation.lerp(
                            prevPosition,
                            currentPosition,
                            t,
                        );

                        const distance =
                            cursorPosition.getDistance(nestedPosition);

                        isCheesed = distance > acceptableRadius;
                        break;
                    }
                    case MovementType.Up:
                        isCheesed =
                            prevPosition.getDistance(nestedPosition) >
                            acceptableRadius;
                }
            }

            if (isCheesed) {
                cheesedDifficultyRatings.push(difficultSlider.difficultyRating);
            }
        }

        return cheesedDifficultyRatings;
    }

    /**
     * Calculates the slider cheese penalty.
     */
    private calculateSliderCheesePenalty(
        cheesedDifficultyRatings: number[],
    ): number {
        const summedDifficultyRating = Math.min(
            1,
            cheesedDifficultyRatings.reduce((a, v) => a + v, 0),
        );

        return Math.max(
            this.difficultyAttributes.sliderFactor,
            Math.pow(
                1 -
                    summedDifficultyRating *
                        this.difficultyAttributes.sliderFactor,
                2,
            ),
        );
    }

    /**
     * Obtains the position of a cursor occurrence group at a given time.
     *
     * @param group The cursor occurrence group.
     * @param time The time.
     * @returns The position of the cursor at the given time, clamped to the group's active time.
     */
    private getCursorPositionAt(
        group: CursorOccurrenceGroup,
        time: number,
    ): Vector2 {
        const { allOccurrences } = group;

        if (time <= allOccurrences[0].time) {
            return this.getCursorPosition(allOccurrences[0]);
        }

        for (let i = 1; i < allOccurrences.length; ++i) {
            const cursor = allOccurrences[i];

            if (cursor.time < time) {
                continue;
            }

            const prevCursor = allOccurrences[i - 1];
            const prevPosition = this.getCursorPosition(prevCursor);

            if (cursor.id === MovementType.Up) {
                return prevPosition;
            }

            return Interpolation.lerp(
                prevPosition,
                this.getCursorPosition(cursor),
                Interpolation.reverseLerp(
                    time,
                    prevCursor.time,
                    cursor.time,
                ),
            );
        }

        // The group has ended before the given time. Up occurrences do not carry a position.
        const lastCursor = allOccurrences.at(-1)!;

        return this.getCursorPosition(
            lastCursor.id === MovementType.Up && allOccurrences.length > 1
                ? allOccurrences[allOccurrences.length - 2]
                : lastCursor,
        );
    }

    private getCursorPosition(cursor: CursorOccurrence) {
        if (this.isHardRock) {
            return new Vector2(
                cursor.position.x,
                Playfield.baseSize.y - cursor.position.y,
            );
        }

        return cursor.position;
    }
}
