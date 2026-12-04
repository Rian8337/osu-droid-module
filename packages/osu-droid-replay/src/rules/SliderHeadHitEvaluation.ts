/**
 * The result of evaluating whether a slider's head was hit.
 */
export interface SliderHeadHitEvaluation {
    /**
     * Whether the head was judged as hit, including the fallback for replays where a head the
     * player never hit before the slider ended is considered to not exist (and therefore hit).
     */
    readonly wasHit: boolean;

    /**
     * Whether the head was hit within its actual hit window, never the fallback described on
     * {@link wasHit}. Hitsound playback follows {@link wasHit}, as osu!droid plays the head's
     * hitsound for fallback hits too.
     */
    readonly wasHitInWindow: boolean;

    /**
     * Whether the head was judged at all. `false` for a head that may not exist and was not hit
     * before the slider ended (it receives no judgement), and under every version for a head with
     * no hit window.
     */
    readonly wasJudged: boolean;

    /**
     * The time at which the head was judged, in milliseconds. A head judged as a miss is clamped to
     * the end of its late hit window. Falls back to the slider's start time when the head was not
     * judged or has no hit window.
     */
    readonly hitTime: number;
}
