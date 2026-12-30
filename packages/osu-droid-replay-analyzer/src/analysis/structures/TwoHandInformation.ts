/**
 * Information about the result of a two-hand check.
 */
export interface TwoHandInformation {
    /**
     * How much of the jumps was likely aimed with two hands or two fingers, from 0 (one finger) to 1 (two hands). More
     * difficult jumps count more. Objects that are close together only count when the beatmap has hardly any jumps.
     *
     * Objects whose likelihood is unknown count as aimed with two hands, so this is 1 if nothing could be measured. Jumps
     * that are easy with one finger are left out instead.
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
