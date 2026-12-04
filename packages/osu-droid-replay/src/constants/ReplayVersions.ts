/**
 * The versions of osu!droid replays.
 */
export abstract class ReplayVersions {
    /**
     * The oldest replay version that osu!droid plays. Version 0 predates the version marker and
     * stores no result per hit object.
     */
    static readonly oldestPlayable = 1;

    /**
     * The newest replay version that this module reads.
     */
    static readonly latest = 9;
}
