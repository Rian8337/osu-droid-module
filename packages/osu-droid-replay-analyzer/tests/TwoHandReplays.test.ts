import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { BeatmapDecoder, Modes } from "@rian8337/osu-base";
import { DroidDifficultyCalculator } from "@rian8337/osu-rebalance-difficulty-calculator";
import { ReplayAnalyzer } from "../src";

interface ManifestEntry {
    readonly scoreId: number;
    readonly beatmapId: number;
    readonly label: string | null;
}

// Replays contain player names, so they are not in the repository. These tests only run where the files exist.
const directory = join(process.cwd(), "tests", "files", "two-hand");
const manifestPath = join(directory, "manifest.json");

const manifest = existsSync(manifestPath)
    ? (JSON.parse(readFileSync(manifestPath, "utf-8")) as ManifestEntry[])
    : [];

const oneHanded = manifest.filter((m) => m.label === "one-hand");

describe.skipIf(oneHanded.length === 0)(
    "Test two-hand check on replays",
    () => {
        const findFile = (folder: string, id: number) =>
            join(
                directory,
                folder,
                readdirSync(join(directory, folder)).find((f) =>
                    f.startsWith(`${id.toString()}.`),
                )!,
            );

        test.each(oneHanded)(
            "Score $scoreId is known to be one-handed",
            async ({ scoreId, beatmapId }) => {
                const map = new BeatmapDecoder().decode(
                    readFileSync(findFile("beatmaps", beatmapId), "utf-8"),
                    Modes.Droid,
                ).result;

                const analyzer = new ReplayAnalyzer({ map });
                analyzer.originalODR = readFileSync(
                    findFile("replays", scoreId),
                );
                await analyzer.analyze();

                const data = analyzer.data!;

                analyzer.difficultyAttributes =
                    new DroidDifficultyCalculator().calculate(
                        map,
                        data.isReplayV3() ? data.convertedMods : undefined,
                    );

                analyzer.checkFor2Hand();

                expect(analyzer.twoHandIndex).toBeLessThan(0.3);
            },
        );
    },
);
