/**
 * Information about the result of a two-hand check.
 */
export interface TwoHandInformation {
    /**
     * How much of the aim was likely done with two hands or two fingers, from 0 (one finger) to 1 (two hands). More
     * difficult objects count more.
     *
     * This is also 1 if it could not be measured.
     */
    readonly twoHandIndex: number;

    /**
     * For each object, the likelihood from 0 to 1 that it was aimed with a different finger than the object before it,
     * or `null` if it is unknown.
     *
     * This is empty if the replay could not be checked.
     */
    readonly likelihoods: readonly (number | null)[];
}
