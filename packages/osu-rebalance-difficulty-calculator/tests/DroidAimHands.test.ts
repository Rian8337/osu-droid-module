import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, test } from "vitest";
import {
    Beatmap,
    BeatmapDecoder,
    ModMap,
    PlayableBeatmap,
} from "@rian8337/osu-base";
import {
    DroidAim,
    DroidDifficultyCalculator,
    DroidDifficultyHitObject,
    ExtendedDroidDifficultyAttributes,
} from "../src";
import { Skill } from "../src/base/Skill";

class ObjectDifficultyCalculator extends DroidDifficultyCalculator {
    objects: DroidDifficultyHitObject[] = [];

    protected override createDifficultyAttributes(
        beatmap: Beatmap,
        playableBeatmap: PlayableBeatmap,
        skills: Skill[],
        objects: DroidDifficultyHitObject[],
    ): ExtendedDroidDifficultyAttributes {
        this.objects = objects;

        return super.createDifficultyAttributes(
            beatmap,
            playableBeatmap,
            skills,
            objects,
        );
    }
}

const createObjects = (name: string): DroidDifficultyHitObject[] => {
    const calculator = new ObjectDifficultyCalculator();

    calculator.calculate(
        new BeatmapDecoder().decode(
            readFileSync(
                join(process.cwd(), "tests", "files", "beatmaps", name),
                { encoding: "utf-8" },
            ),
        ).result,
    );

    return calculator.objects;
};

describe("One hand is never easier than two hands", () => {
    test.each([
        "YOASOBI - Love Letter (ohm002) [Please accept my overflowing emotions.]",
        "Kenji Ninuma - DISCOPRINCE (peppy) [Normal]",
        "sphere - HIGH POWERED (TV Size) (Azunyan-) [POWER OVERLOAD EXPERT]",
        "Ocelot - KAEDE (Hollow Wings) [EX EX]",
        "m1dlet - Tell Me Why Speedcore Is So Awesome (None1637) [DROID Ultimate PP CS32 x2]",
        "Camellia - crystallized (-ckopoctb-) [Emilia's C9H13NO3]",
    ])("For every object in %s", (name) => {
        const mods = new ModMap();

        for (const withSliders of [true, false]) {
            const [twoHand, oneHand] = [true, false].map((twoHanded) => {
                const aim = new DroidAim(mods, withSliders, twoHanded);

                return (o: DroidDifficultyHitObject) =>
                    // The method is private, so it can only be used with brackets.
                    // oxlint-disable-next-line typescript/dot-notation
                    aim["calculateAdjustedDifficulty"](o);
            });

            const easierObjects = createObjects(`${name}.osu`).filter(
                (o) => oneHand(o) < twoHand(o) * (1 - 1e-9),
            );

            expect(easierObjects.map((o) => o.index)).toEqual([]);
        }
    });
});
