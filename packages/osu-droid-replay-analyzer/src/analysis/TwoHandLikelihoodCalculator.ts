import {
    DroidPlayableBeatmap,
    MathUtils,
    Slider,
    Utils,
} from "@rian8337/osu-base";
import { FingerSpeedChecker } from "./FingerSpeedChecker";
import { FlickDetector } from "./FlickDetector";
import { AimingTouch } from "./structures/AimingTouch";

/**
 * How the finger that aims changed between two objects.
 */
enum Transition {
    /**
     * The same touch aimed both objects.
     */
    Drag,

    /**
     * A new touch with the same cursor index aimed the second object.
     */
    SameIndex,

    /**
     * A new touch with a different cursor index aimed the second object, because another aiming finger was down.
     */
    ChangedIndex,

    /**
     * A new touch with a different cursor index aimed the second object, because a finger that does not aim was down.
     */
    ShiftedIndex,
}

/**
 * A movement between two objects that are far apart.
 */
interface Jump {
    /**
     * The index of the second object.
     */
    readonly objectIndex: number;

    /**
     * The start time of the second object.
     */
    readonly time: number;

    /**
     * How the finger that aims changed.
     */
    readonly transition: Transition;

    /**
     * Whether the jump looks like it needed a second finger, or `null` if that cannot be told. It cannot be told for a
     * drag, as the finger was not lifted.
     */
    readonly needsSecondFinger: boolean | null;
}

/**
 * Calculates how likely it is that each object was aimed with a different finger than the object before it.
 *
 * Two fingers of the same hand count the same as two hands.
 */
export class TwoHandLikelihoodCalculator {
    // How this works:
    //
    // Android gives every finger on the screen an index, and a new finger gets the lowest index that is not in use. A
    // player who aims with one finger has to lift it before pressing the next object, which frees its index, so the
    // next touch gets the same index again. When the index does change, something else was holding the old one.
    //
    // This makes a change of index strong evidence of a second finger, with one exception: a finger that merely rests
    // on the screen, or taps on the side, also holds an index.
    //
    // The same index is not evidence of one finger. Two fingers that never touch the screen together also get the same
    // index every time. These jumps are judged by whether one finger could have made the jumps around them: a finger has
    // to travel to the next object, while a second finger can already be waiting there. When the jump is fast but
    // possible, one finger has to hurry, and is seen moving to the next object before it lifts (a flick). On slower
    // jumps, many players who aim with one finger do not flick, so a missing flick says nothing there.
    //
    // A single jump says little, as a finger is sometimes recorded late or lifted early. When there are too few jumps
    // around it to tell, the jump is left unknown. If it is also so slow that a second finger would hardly have helped, it
    // is not worth guessing, and should be left out of the index.
    //
    // All constants below are expected to be tuned.

    /**
     * The highest speed that the beatmap can require for a jump to be easy with one finger, in osu!pixels per
     * millisecond of real time.
     */
    // This is over the whole time between two objects, so it is lower than the limits for how fast a finger travels, which
    // are only over the time that the finger is lifted.
    static readonly maxEasySpeed = 2.5;

    // Relative to the radius of the object. A finger barely has to move between objects that are closer than this, so
    // a second finger gives no advantage.
    private static readonly minJumpDistance = 3;

    /**
     * The least time between two objects for one finger to be able to press both, in milliseconds of real time.
     */
    // This is only for objects that are close together. Jumps are judged by how fast the finger would have to move. A
    // finger that stays down can be dragged at any speed.
    static readonly minPressInterval = 100;

    /**
     * How far in time a jump can be from another one to say something about it, in milliseconds of real time.
     */
    // Without a limit, jumps before a break or a long stream would be evidence for the jumps after it. Aim sections use
    // the same limit.
    static readonly maxSurroundingTime = 2000;

    // The amount of jumps to consider on each side of a jump. A single jump says little by itself.
    private static readonly surroundingJumps = 8;

    // Shares of fewer jumps than this are too unreliable.
    private static readonly minSurroundingJumps = 4;

    // Not 0, as a second aiming finger is still possible.
    private static readonly shiftedIndexLikelihood = 0.1;

    // The shares of jumps that look like they needed a second finger between which the likelihood rises. A few are
    // expected from one finger, as the times of touches are not exact. The likelihood rises gradually so that one more or one less of
    // them around a jump does not flip the result.
    private static readonly minSecondFingerShare = 0.1;
    private static readonly maxSecondFingerShare = 0.3;

    // The touches that aimed an object, grouped by cursor index and sorted by time.
    private readonly aimingTouches: AimingTouch[][] = [];

    private readonly fingerSpeedChecker: FingerSpeedChecker;
    private readonly flickDetector: FlickDetector;

    /**
     * @param beatmap The beatmap that was played, with the mods of the replay applied.
     * @param touches The touch that aimed each object, or `null` if there is none.
     */
    constructor(
        private readonly beatmap: DroidPlayableBeatmap,
        private readonly touches: readonly (AimingTouch | null)[],
    ) {
        this.fingerSpeedChecker = new FingerSpeedChecker(beatmap);
        this.flickDetector = new FlickDetector(beatmap);

        for (const touch of touches) {
            if (!touch) {
                continue;
            }

            const cursorTouches = (this.aimingTouches[touch.cursorIndex] ??=
                []);

            if (cursorTouches.at(-1)?.group !== touch.group) {
                cursorTouches.push(touch);
            }
        }
    }

    /**
     * Calculates the likelihoods.
     *
     * @returns The likelihood of each object from 0 to 1, or `null` if it is unknown.
     */
    calculate(): (number | null)[] {
        const { objects } = this.beatmap.hitObjects;
        const likelihoods = new Array<number | null>(objects.length).fill(null);
        const jumps: Jump[] = [];

        for (let i = 1; i < objects.length; ++i) {
            const previousTouch = this.touches[i - 1];
            const currentTouch = this.touches[i];

            if (!previousTouch || !currentTouch) {
                continue;
            }

            if (!this.isJump(i)) {
                // A finger that is lifted needs time to press again, even when the objects are close together.
                const canPressAgain =
                    previousTouch.group === currentTouch.group ||
                    this.getRealTime(
                        objects[i].startTime - objects[i - 1].endTime,
                    ) >= TwoHandLikelihoodCalculator.minPressInterval;

                likelihoods[i] = canPressAgain ? 0 : null;
                continue;
            }

            const transition = this.getTransition(previousTouch, currentTouch);

            jumps.push({
                objectIndex: i,
                time: objects[i].startTime,
                transition,
                needsSecondFinger:
                    transition === Transition.Drag
                        ? null
                        : // Two aiming fingers were seen, no matter how fast they were.
                          transition === Transition.ChangedIndex ||
                          this.needsSecondFinger(
                              i,
                              previousTouch,
                              currentTouch,
                          ),
            });
        }

        for (const [i, jump] of jumps.entries()) {
            likelihoods[jump.objectIndex] = this.calculateLikelihood(jumps, i);
        }

        return likelihoods;
    }

    private getRealTime(duration: number): number {
        return duration / this.beatmap.speedMultiplier;
    }

    /**
     * Determines whether an object is so far from the object before it that a second finger gives an advantage.
     *
     * @param index The index of the object.
     */
    isJump(index: number): boolean {
        if (index === 0) {
            return false;
        }

        const { objects } = this.beatmap.hitObjects;
        const current = objects[index];
        const previous = objects[index - 1];

        return (
            previous.stackedEndPosition.getDistance(current.stackedPosition) >
            TwoHandLikelihoodCalculator.minJumpDistance * current.radius
        );
    }

    /**
     * Determines whether an object of unknown likelihood is a jump that is easy with one finger, and that does not look like
     * it needed a second one. Such a jump says nothing about how the player aims.
     *
     * @param index The index of the object.
     */
    isTooEasyToMatter(index: number): boolean {
        if (!this.isJump(index)) {
            return false;
        }

        const previousTouch = this.touches[index - 1];
        const currentTouch = this.touches[index];

        // Without a touch, there is nothing that speaks against a second finger.
        if (!previousTouch || !currentTouch) {
            return false;
        }

        const { objects } = this.beatmap.hitObjects;
        const previous = objects[index - 1];
        const current = objects[index];

        const distance = previous.stackedEndPosition.getDistance(
            current.stackedPosition,
        );
        const duration = this.getRealTime(current.startTime - previous.endTime);

        return (
            distance <= TwoHandLikelihoodCalculator.maxEasySpeed * duration &&
            this.needsSecondFinger(index, previousTouch, currentTouch) === false
        );
    }

    /**
     * Determines whether a jump looks like it needed a second finger, by how the first finger moved.
     *
     * @param index The index of the object that was jumped to.
     * @param previous The touch that aimed the object before it.
     * @param current The touch that aimed the object.
     * @returns Whether a second finger was needed, or `null` if that cannot be told.
     */
    private needsSecondFinger(
        index: number,
        previous: AimingTouch,
        current: AimingTouch,
    ): boolean | null {
        const isTooFast = this.fingerSpeedChecker.isTooFast(previous, current);

        if (isTooFast !== false) {
            return isTooFast;
        }

        const { objects } = this.beatmap.hitObjects;
        const previousObject = objects[index - 1];

        // A finger follows a slider until its end, and does not leave it in the same way as a circle,
        // so a missing flick says nothing there.
        const isFlickExpected =
            !(previousObject instanceof Slider) &&
            this.fingerSpeedChecker.isFast(previous, current) === true;

        return (
            isFlickExpected &&
            !this.flickDetector.isFlick(
                previousObject,
                objects[index],
                previous,
            )
        );
    }

    private getTransition(
        previous: AimingTouch,
        current: AimingTouch,
    ): Transition {
        if (previous.group === current.group) {
            return Transition.Drag;
        }

        if (previous.cursorIndex === current.cursorIndex) {
            return Transition.SameIndex;
        }

        // Touches that overlap always have different indices, but different indices do not mean that the touches overlapped.
        // When a resting finger lifts, the finger that aims gets a lower index on its next press.
        //
        // One finger cannot make two touches at once, so an overlap proves that there are two. The check below misses this
        // when the second finger takes the index that a resting finger left while the first finger is still down.
        if (this.areOverlapping(previous, current)) {
            return Transition.ChangedIndex;
        }

        // The touch with the higher index only got it because every lower index was in use when it started.
        // If a finger that aims was using one of them, there are two aiming fingers.
        // Otherwise, it was a resting or tapping finger.
        const higher =
            previous.cursorIndex > current.cursorIndex ? previous : current;

        return this.wasLowerIndexAiming(higher)
            ? Transition.ChangedIndex
            : Transition.ShiftedIndex;
    }

    /**
     * Determines whether two touches were on the screen at the same time.
     */
    private areOverlapping(a: AimingTouch, b: AimingTouch): boolean {
        // A touch without an up event was held until the end of the replay.
        const aEnd = a.group.up?.time ?? Number.POSITIVE_INFINITY;
        const bEnd = b.group.up?.time ?? Number.POSITIVE_INFINITY;

        return a.group.startTime < bEnd && b.group.startTime < aEnd;
    }

    /**
     * Determines whether a touch that aims objects held a lower index when a touch started.
     */
    private wasLowerIndexAiming(touch: AimingTouch): boolean {
        const { startTime } = touch.group;

        return this.aimingTouches
            .slice(0, touch.cursorIndex)
            .some((touches) => {
                const { index, found } = Utils.binarySearch(
                    touches,
                    (t) => t.group.startTime - startTime,
                );

                const up = touches.at(found ? index : index - 1)?.group.up;
                const hasStarted = found || index > 0;

                // A touch without an up event was held until the end of the replay.
                return hasStarted && (!up || up.time >= startTime);
            });
    }

    private calculateLikelihood(
        jumps: readonly Jump[],
        index: number,
    ): number | null {
        const {
            maxSurroundingTime,
            maxSecondFingerShare,
            minSecondFingerShare,
            minSurroundingJumps,
            shiftedIndexLikelihood,
            surroundingJumps,
        } = TwoHandLikelihoodCalculator;

        const jump = jumps[index];

        switch (jump.transition) {
            case Transition.Drag:
                return 0;

            case Transition.ChangedIndex:
                return 1;
        }

        // A finger that is dragged to the next object says nothing about how fast it is above the screen.
        const lifted = jumps
            .slice(
                Math.max(0, index - surroundingJumps),
                index + surroundingJumps + 1,
            )
            .filter(
                (j) =>
                    j.needsSecondFinger !== null &&
                    this.getRealTime(Math.abs(j.time - jump.time)) <=
                        maxSurroundingTime,
            );

        if (lifted.length < minSurroundingJumps) {
            return null;
        }

        const secondFingerShare =
            lifted.filter((j) => j.needsSecondFinger).length / lifted.length;

        return Math.max(
            jump.transition === Transition.ShiftedIndex
                ? shiftedIndexLikelihood
                : 0,
            MathUtils.smoothstep(
                secondFingerShare,
                minSecondFingerShare,
                maxSecondFingerShare,
            ),
        );
    }
}
