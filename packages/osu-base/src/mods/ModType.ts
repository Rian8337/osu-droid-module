/**
 * The type of a {@link Mod}, which groups it with similar mods.
 *
 * Members are declared in the order that osu!droid's mod menu shows them, so `Object.values(ModType)` lists them
 * in that order.
 */
export enum ModType {
    /**
     * Makes gameplay easier.
     */
    DifficultyReduction = "difficultyReduction",

    /**
     * Makes gameplay harder.
     */
    DifficultyIncrease = "difficultyIncrease",

    /**
     * Plays the beatmap, or a part of it, for the player.
     */
    Automation = "automation",

    /**
     * Changes how the beatmap or the game behaves.
     */
    Conversion = "conversion",

    /**
     * Changes gameplay for fun.
     */
    Fun = "fun",

    /**
     * Used by the game internally, and not selected by players.
     */
    System = "system",
}
