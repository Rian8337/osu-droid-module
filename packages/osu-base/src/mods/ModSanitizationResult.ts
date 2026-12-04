import { ModValidationIssue } from "./ModValidationIssue";
import { SerializedMod } from "./SerializedMod";

/**
 * The result of sanitizing serialized mods.
 */
export interface ModSanitizationResult {
    /**
     * The entries of the input that are valid, in their original order. Always deserializable.
     */
    readonly mods: SerializedMod[];

    /**
     * The issues that were found in the input, each of which caused an entry to be dropped (or, for
     * an issue about the input as a whole, all of them).
     */
    readonly issues: ModValidationIssue[];
}
