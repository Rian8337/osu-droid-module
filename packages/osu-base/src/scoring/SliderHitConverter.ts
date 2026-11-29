/**
 * The amount of each slider part in a beatmap.
 */
export interface SliderObjectCounts {
    /**
     * The amount of sliders, which is also the amount of slider heads and slider ends.
     */
    readonly sliders: number;

    /**
     * The amount of slider ticks.
     */
    readonly ticks: number;

    /**
     * The amount of slider repeats.
     */
    readonly repeats: number;
}

/**
 * The amount of each slider part that a score hit.
 */
export interface SliderHitCounts {
    /**
     * The amount of slider heads hit.
     */
    readonly heads: number;

    /**
     * The amount of slider ticks hit.
     */
    readonly ticks: number;

    /**
     * The amount of slider repeats hit.
     */
    readonly repeats: number;

    /**
     * The amount of slider ends hit.
     */
    readonly ends: number;
}

/**
 * The slider parts that a score missed, as performance calculators take them.
 */
export interface SliderMisses {
    /**
     * The amount of slider heads, ticks, and repeats missed.
     */
    readonly sliderTicksMissed: number;

    /**
     * The amount of slider ends missed.
     */
    readonly sliderEndsDropped: number;
}

/**
 * Converts the slider parts that a score hit, as the game records them, to the slider parts that it missed.
 */
export abstract class SliderHitConverter {
    /**
     * Converts the slider parts that a score hit to the slider parts that it missed.
     *
     * @param totals The amount of each slider part in the beatmap.
     * @param hits The amount of each slider part that the score hit.
     * @returns The slider parts that the score missed.
     * @throws {RangeError} If more of a slider part was hit than the beatmap has.
     */
    static toMisses(
        totals: SliderObjectCounts,
        hits: SliderHitCounts,
    ): SliderMisses {
        this.checkHits("slider heads", hits.heads, totals.sliders);
        this.checkHits("slider ticks", hits.ticks, totals.ticks);
        this.checkHits("slider repeats", hits.repeats, totals.repeats);
        this.checkHits("slider ends", hits.ends, totals.sliders);

        return {
            sliderTicksMissed:
                totals.sliders -
                hits.heads +
                (totals.ticks - hits.ticks) +
                (totals.repeats - hits.repeats),
            sliderEndsDropped: totals.sliders - hits.ends,
        };
    }

    private static checkHits(part: string, hits: number, total: number) {
        if (hits > total) {
            throw new RangeError(
                `${hits.toString()} ${part} were hit, but the beatmap has ${total.toString()}`,
            );
        }
    }
}
