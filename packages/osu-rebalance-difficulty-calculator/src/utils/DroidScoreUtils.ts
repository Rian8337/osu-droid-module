import {
    Beatmap,
    DroidScoreMultiplierCalculator,
    PlayableBeatmap,
    Spinner,
} from "@rian8337/osu-base";

export abstract class DroidScoreUtils {
    /**
     * Calculates the maximum possible spinner bonus for a given beatmap.
     *
     * @param beatmap The `Beatmap` to calculate the maximum spinner bonus for.
     * @param playableBeatmap The `PlayableBeatmap` to calculate the maximum spinner bonus for.
     * Only base `PlayableBeatmap` members are used, so a progressive (as-of-a-point-in-time)
     * beatmap can be passed here too - see `DifficultyCalculator.calculateTimed`.
     * @returns The maximum spinner bonus.
     */
    static calculateMaximumSpinnerBonus(
        beatmap: Beatmap,
        playableBeatmap: PlayableBeatmap,
    ): number {
        const { hitObjects } = playableBeatmap;

        if (hitObjects.spinners === 0) {
            return 0;
        }

        const scoreMultiplier = new DroidScoreMultiplierCalculator(
            beatmap.difficulty,
        ).calculateFor(playableBeatmap.mods.values());
        let bonus = 0;

        // In osu!droid, there is no time-based limit to spinner RPM, since the limit is
        // per *frame* and not per second: each frame adds sin(Δθ) / 4 rotations, which peaks at
        // 0.25 rotations when the cursor moves π/2 rad around the spinner.
        // For the purpose of this calculation, we assume that the frame rate is 120 FPS.
        // For scores that were set in a higher refresh rate, this estimation will underestimate
        // the actual maximum spinner bonus.
        const maximumRotationsPerSecond = 0.25 * 120;

        for (const obj of hitObjects.objects) {
            if (!(obj instanceof Spinner)) {
                continue;
            }

            const secondsDuration = obj.duration / 1000;
            const spinsRequiredBeforeBonus = obj.spinsRequired;

            const totalPossibleSpins =
                secondsDuration * maximumRotationsPerSecond;

            // In osu!droid, spinner bonus points are awarded for each full rotation every nth spin after the required spins.
            // For example, if a spinner requires 5.6 spins before bonus, the first bonus will be awarded at 6 spins instead
            // of 6.6 spins. Likewise, if a spinner requires exactly 6 spins, the 6th spin already awards the first bonus.
            const maximumPossibleBonusSpins = Math.max(
                0,
                Math.floor(totalPossibleSpins) -
                    Math.ceil(spinsRequiredBeforeBonus) +
                    1,
            );

            bonus += maximumPossibleBonusSpins * 1000;
        }

        return Math.floor(Math.fround(bonus * scoreMultiplier));
    }
}
