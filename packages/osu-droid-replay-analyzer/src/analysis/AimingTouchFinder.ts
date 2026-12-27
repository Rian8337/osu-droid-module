import {
    DroidPlayableBeatmap,
    HitResult,
    ModHardRock,
    PlaceableHitObject,
    Slider,
    Spinner,
    Vector2,
} from "@rian8337/osu-base";
import {
    CursorData,
    ReplayData,
    ReplayObjectData,
    ReplayRules,
} from "@rian8337/osu-droid-replay";
import { CursorPositionUtils } from "../utils/CursorPositionUtils";
import { AimingTouch } from "./structures/AimingTouch";

/**
 * A touch that was on an object when the object was hit.
 */
interface CoveringTouch extends AimingTouch {
    /**
     * The distance between the touch and the center of the object, in osu!pixels.
     */
    readonly distance: number;
}

/**
 * Finds the touch that aimed each object in a replay.
 */
export class AimingTouchFinder {
    // The touch that aims an object is not always the touch that hits it. A tap anywhere on the screen hits an object
    // as long as some cursor is on it, so some players keep one finger on the objects and tap on the side with another.
    // Looking at the taps would make those players look two-handed, as the tapping finger has its own cursor. This is
    // why only touches that were on the object are considered, and why there is no fallback to the touch that pressed
    // when there are none.

    /**
     * How long after an object was hit a touch may start to still be considered for it, in milliseconds.
     */
    // The game truncates hit offsets but rounds the times of touches, so the touch that hit an object can appear to
    // start slightly after the hit. In older replays, the touch can be recorded several milliseconds late.
    static readonly lateDownTolerance = 20;

    // Some touches that hit an object are recorded slightly outside of it. This is kept small, as a larger radius would
    // start to include fingers that merely rest near the object.
    private static readonly radiusMultiplier = 1.15;

    private readonly isHardRock: boolean;

    /**
     * @param beatmap The beatmap that was played, with the mods of the replay applied.
     * @param data The data of the replay. It must have data for every object in the beatmap.
     */
    constructor(
        private readonly beatmap: DroidPlayableBeatmap,
        private readonly data: ReplayData,
    ) {
        this.isHardRock = beatmap.mods.has(ModHardRock);
    }

    /**
     * Finds the touch that aimed each object.
     *
     * @returns The touch of each object, in beatmap order. It is `null` for objects that were not hit, spinners, and
     * objects that no touch was on.
     */
    find(): (AimingTouch | null)[] {
        const rules = ReplayRules.createForVersion(this.data.replayVersion);
        let previous: AimingTouch | null = null;

        return this.beatmap.hitObjects.objects.map((object, i) => {
            const hitTime = this.getHitTime(
                object,
                this.data.hitObjectData[i],
                rules,
            );

            previous =
                hitTime === null
                    ? null
                    : // Only look past the hit when needed, as a finger can already be pressing the next object by then.
                      (this.findTouch(object, hitTime, hitTime, previous) ??
                      this.findTouch(
                          object,
                          hitTime,
                          hitTime + AimingTouchFinder.lateDownTolerance,
                          previous,
                      ));

            return previous;
        });
    }

    /**
     * Obtains the time at which an object was hit.
     *
     * @returns The time, or `null` if the object was not hit or cannot be aimed at.
     */
    private getHitTime(
        object: PlaceableHitObject,
        objectData: ReplayObjectData,
        rules: ReplayRules,
    ): number | null {
        if (object instanceof Spinner || objectData.result === HitResult.Miss) {
            return null;
        }

        if (object instanceof Slider) {
            const head = rules.evaluateSliderHeadHit(object, objectData);

            return head.wasHitInWindow ? head.hitTime : null;
        }

        return object.startTime + objectData.accuracy;
    }

    /**
     * Finds the touch that was on an object, among touches that started no later than a given time.
     */
    private findTouch(
        object: PlaceableHitObject,
        hitTime: number,
        latestStartTime: number,
        previous: AimingTouch | null,
    ): AimingTouch | null {
        const position = object.stackedPosition;
        const maxDistance = object.radius * AimingTouchFinder.radiusMultiplier;

        const touches: CoveringTouch[] = [];
        // When the object was pressed: the start of the latest touch, no matter where on the screen it was.
        let pressTime = Number.NEGATIVE_INFINITY;

        for (const [
            cursorIndex,
            cursor,
        ] of this.data.cursorMovement.entries()) {
            // A cursor can only make one touch at a time, so its latest touch is the only one that can be on the object.
            const groupIndex = cursor.lastGroupIndexAt(latestStartTime);

            if (groupIndex < 0) {
                continue;
            }

            const group = cursor.occurrenceGroups[groupIndex];
            pressTime = Math.max(pressTime, group.startTime);

            // A touch without an up event was held until the end of the replay. Its end time cannot be used here, as that
            // is the time of its last movement, which makes a finger that is held still look released.
            if (group.up && group.up.time < hitTime) {
                continue;
            }

            const distance = this.getPosition(
                cursor,
                Math.max(hitTime, group.startTime),
            )?.getDistance(position);

            if (distance !== undefined && distance <= maxDistance) {
                touches.push({ cursorIndex, group, distance });
            }
        }

        touches.sort((a, b) => a.distance - b.distance);

        // When several touches are on the object, choose the one that is least likely to make one finger look like two.
        const touch =
            // The finger that aimed the previous object is still here, so no other finger was needed to get here.
            touches.find((t) => t.group === previous?.group) ??
            // A touch that was here before the press was waiting for it.
            // The press itself was then only a tap on top of it.
            touches.find((t) => t.group.startTime < pressTime) ??
            touches.at(0);

        return touch
            ? { cursorIndex: touch.cursorIndex, group: touch.group }
            : null;
    }

    private getPosition(cursor: CursorData, time: number): Vector2 | null {
        const position = cursor.nonUpPositionAt(time);

        return (
            position &&
            CursorPositionUtils.toPlayfield(position, this.isHardRock)
        );
    }
}
