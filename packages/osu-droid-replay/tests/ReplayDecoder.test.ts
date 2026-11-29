import {
    BeatmapDecoder,
    HitResult,
    ModCustomSpeed,
    ModDifficultyAdjust,
    ModDoubleTime,
    ModFlashlight,
    ModHardRock,
    ModHidden,
    ModMap,
    ModNightCore,
    ModPrecise,
    ModReplayV6,
} from "@rian8337/osu-base";
import { inflateSync, zipSync } from "fflate";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { MovementType, ReplayData, ReplayDecoder, ReplayV3Data } from "../src";
import {
    JavaObjectOutputStream,
    REPLAY_VERSION_DESC,
} from "./JavaObjectStreamWriter";

const read = (path: string) => new Uint8Array(readFileSync(path));

// Written by `tests/files/java/replays/WriteReplays.java`, so the values below mirror that program.
const decodeVersion = (
    version: number,
    options?: Parameters<ReplayDecoder["decode"]>[1],
) =>
    new ReplayDecoder().decode(
        read(`tests/files/replays/v${version.toString()}.odr`),
        options,
    );

const decodeV3 = (version: number) => {
    const data = decodeVersion(version);

    if (!data.isReplayV3()) {
        throw new Error(
            `v${version.toString()} did not decode as ReplayV3Data`,
        );
    }

    return data;
};

const acronyms = (mods: ModMap) =>
    [...mods.values()].map((mod) => mod.acronym).sort();

const moves = (data: ReplayData) =>
    data.cursorMovement[0].allOccurrences.map((occurrence) => [
        occurrence.time,
        occurrence.id,
        occurrence.position.x,
        occurrence.position.y,
    ]);

const trueBits = (tickset: readonly boolean[]) =>
    tickset.flatMap((bit, i) => (bit ? [i] : []));

describe("Test decoding replays written by the JVM", () => {
    test.each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])("v%i: header", (version) => {
        const data = decodeVersion(version);

        expect(data.replayVersion).toBe(version);
        expect(data.folderName).toBe("12345 Artist - Title");
        expect(data.fileName).toBe("Artist - Title (Mapper) [Diff]");
        expect(data.hash).toBe("0123456789abcdef0123456789abcdef");
        expect(data).toBeInstanceOf(version >= 3 ? ReplayV3Data : ReplayData);
    });

    test.each([3, 4, 5, 6, 7, 8, 9])("v%i: statistics", (version) => {
        const data = decodeV3(version);

        expect(data.time.getTime()).toBe(1700000000000);
        expect(data.hit300k).toBe(10);
        expect(data.hit100k).toBe(3);
        expect(data.accuracy.n300).toBe(20);
        expect(data.accuracy.n100).toBe(4);
        expect(data.accuracy.n50).toBe(5);
        expect(data.accuracy.nmiss).toBe(6);
        expect(data.score).toBe(version >= 9 ? 5000000000 : 123456);
        expect(data.maxCombo).toBe(77);
        expect(data.playerName).toBe("Player");
        expect(data.isFullCombo).toBe(false);
        expect(data.rank).toBe("D");
    });

    test("v3: GameMods, with Nightcore as Nightcore", () => {
        const { convertedMods } = decodeV3(3);

        expect(acronyms(convertedMods)).toEqual(["HD", "NC", "RV6"]);
        expect(convertedMods.get(ModNightCore)?.constructor).toBe(ModNightCore);
    });

    test("v4: GameMods and an extra mod string with comma decimals", () => {
        const { convertedMods } = decodeV3(4);

        expect(convertedMods.has(ModHardRock)).toBe(true);
        expect(
            convertedMods.get(ModCustomSpeed)?.trackRateMultiplier.value,
        ).toBe(1.25);
        expect(convertedMods.get(ModDifficultyAdjust)?.ar.value).toBe(9.5);
        expect(convertedMods.has(ModReplayV6)).toBe(true);
    });

    test("v5: Flashlight follow delay", () => {
        const { convertedMods } = decodeV3(5);

        expect(convertedMods.get(ModFlashlight)?.followDelay.value).toBe(0.24);
        expect(convertedMods.has(ModReplayV6)).toBe(true);
    });

    test("v6: an empty extra mod string", () => {
        const { convertedMods } = decodeV3(6);

        expect(convertedMods.has(ModDoubleTime)).toBe(true);
        expect(convertedMods.has(ModPrecise)).toBe(true);
        expect(convertedMods.has(ModReplayV6)).toBe(true);
        expect(convertedMods.size).toBe(3);
    });

    test("v7 to v9: JSON mods, without Replay V6", () => {
        const v7 = decodeV3(7).convertedMods;

        expect(v7.has(ModHidden)).toBe(true);
        expect(v7.get(ModCustomSpeed)?.trackRateMultiplier.value).toBe(1.25);
        expect(v7.has(ModReplayV6)).toBe(false);

        expect(decodeV3(8).convertedMods.size).toBe(0);
        expect(acronyms(decodeV3(9).convertedMods)).toEqual(["HR"]);
    });

    test.each([2, 3, 4])("v%i: short cursor positions", (version) => {
        const data = decodeVersion(version);

        expect(data.cursorMovement).toHaveLength(2);
        expect(moves(data)).toEqual([
            [100, MovementType.Down, 200, 150],
            [150, MovementType.Move, 300, 250],
            [200, MovementType.Up, -1, -1],
        ]);
        expect(data.cursorMovement[1].allOccurrences).toEqual([]);
    });

    test.each([5, 6, 7, 8, 9])("v%i: float cursor positions", (version) => {
        expect(moves(decodeVersion(version))).toEqual([
            [100, MovementType.Down, 200, 150],
            [150, MovementType.Move, 300.5, 250.25],
            [200, MovementType.Up, -1, -1],
        ]);
    });

    test.each([0, 1])(
        "v%i: screen positions converted to the playfield",
        (version) => {
            const [down, move] = moves(decodeVersion(version));

            // x' = (x - 102) * 512 / 820 and y' = (y - 15) * 384 / 570, the playfield centered on a 1024x600 screen.
            expect(down[2]).toBeCloseTo((98 * 512) / 820);
            expect(down[3]).toBeCloseTo((135 * 384) / 570);
            expect(move[2]).toBeCloseTo((198 * 512) / 820);
            expect(move[3]).toBeCloseTo((235 * 384) / 570);
        },
    );

    test("v1: Hard Rock's flip undone with the given mods", () => {
        const mods = new ModMap();
        mods.set(new ModHardRock());

        const [down] = moves(decodeVersion(1, { mods }));

        expect(down[3]).toBeCloseTo(((600 - 150 - 15) * 384) / 570);
    });

    test.each([1, 2, 3, 9])("v%i: object data", (version) => {
        const objects = decodeVersion(version).hitObjectData;

        expect(objects.map((object) => object.accuracy)).toEqual([-12, 5, 20]);
        expect(objects.map((object) => object.result)).toEqual([
            HitResult.Great,
            HitResult.Good,
            HitResult.Meh,
        ]);
        expect(objects[0].tickset).toEqual([]);
        expect(trueBits(objects[1].tickset)).toEqual([0, 2, 8]);
        expect(objects[1].tickset).toHaveLength(16);
    });

    test("A tickset of more than 127 bytes", () => {
        // The game writes the tickset's length as a byte, so 200 bytes is stored as -56.
        const tickset = decodeVersion(9).hitObjectData[2].tickset;

        expect(tickset).toHaveLength(1600);
        expect(trueBits(tickset)).toEqual([0, 1599]);
    });

    test("v0: no hit results", () => {
        const data = decodeVersion(0);

        expect(data.hitObjectData.map((object) => object.result)).toEqual([
            HitResult.Miss,
            HitResult.Miss,
            HitResult.Miss,
        ]);
        expect(data.accuracy.nmiss).toBe(3);
    });

    test.each([1, 2])(
        "v%i: statistics derived from the hit results",
        (version) => {
            const data = decodeVersion(version);

            expect(data.accuracy.n300).toBe(1);
            expect(data.accuracy.n100).toBe(1);
            expect(data.accuracy.n50).toBe(1);
            expect(data.accuracy.nmiss).toBe(0);
            expect(data.rank).toBe("D");
            expect(data.hit300k).toBe(0);
            expect(data.hit100k).toBe(0);
        },
    );

    test("v2: geki from the given beatmap's combos", () => {
        // The second object starts a new combo, so the first one, a 300, ends a combo of only 300s.
        const beatmap = new BeatmapDecoder().decode(
            [
                "osu file format v14",
                "",
                "[HitObjects]",
                "256,192,1000,5,0",
                "256,192,2000,5,0",
                "256,192,3000,1,0",
            ].join("\n"),
        ).result;

        const data = decodeVersion(2, { beatmap });

        expect(data.hit300k).toBe(1);
        expect(data.hit100k).toBe(0);
    });

    test("v2: a beatmap with fewer objects than the replay", () => {
        // Past the beatmap's last object, every object ends a combo.
        const beatmap = new BeatmapDecoder().decode(
            [
                "osu file format v14",
                "",
                "[HitObjects]",
                "256,192,1000,5,0",
            ].join("\n"),
        ).result;

        const data = decodeVersion(2, { beatmap });

        // The 300 and the 100 each end a combo of their own, and the 50 earns neither.
        expect(data.hit300k).toBe(1);
        expect(data.hit100k).toBe(1);
    });
});

describe("Test decoding real replays", () => {
    test.each([
        {
            version: 7,
            folderName: "286383 HoneyWorks - Ima Suki ni Naru. ver.Capi",
            hash: "5df97d209746b1a168664abe79ed7178",
            time: 1764381874602,
            score: 22632974,
            maxCombo: 1260,
            counts: [830, 23, 0, 0, 166, 4],
            rank: "SH",
            mods: ["DT", "HD", "PR"],
            moves: 5292,
            objects: 853,
            firstObjects: [
                [-1, 4, 8],
                [-23, 4, 8],
                [-21, 4, 8],
            ],
        },
        {
            version: 8,
            folderName: "2104327 Apollo - Brazil",
            hash: "fd0d219628cc1625e9a7897748c4e0ac",
            time: 1781568699831,
            score: 807641,
            maxCombo: 255,
            counts: [180, 0, 0, 2, 42, 0],
            rank: "A",
            mods: [],
            moves: 926,
            objects: 182,
            firstObjects: [
                [3, 4, 8],
                [-6, 4, 8],
                [-1, 4, 8],
            ],
        },
        {
            version: 9,
            folderName: "467220 TrySail - High Free Spirits (Speed Up Ver.)",
            hash: "392c938865000fbb92cb62260164fb6e",
            time: 1790860764871,
            score: 26585808,
            maxCombo: 1481,
            counts: [1141, 36, 2, 0, 331, 13],
            rank: "S",
            mods: ["PR"],
            moves: 8047,
            objects: 1179,
            firstObjects: [
                [-10, 4, 0],
                [-8, 4, 0],
                [-14, 4, 0],
            ],
        },
    ])("v$version", (expected) => {
        // The expected values were cross-checked against a separate parser built on a Java deserialization library.
        const data = new ReplayDecoder().decode(
            read(`tests/files/replay-v${expected.version.toString()}.odr`),
        );

        if (!data.isReplayV3()) {
            throw new Error("Expected ReplayV3Data");
        }

        expect(data.replayVersion).toBe(expected.version);
        expect(data.folderName).toBe(expected.folderName);
        expect(data.hash).toBe(expected.hash);
        expect(data.time.getTime()).toBe(expected.time);
        expect(data.playerName).toBe("Rian8337");
        expect(data.score).toBe(expected.score);
        expect(data.maxCombo).toBe(expected.maxCombo);
        expect([
            data.accuracy.n300,
            data.accuracy.n100,
            data.accuracy.n50,
            data.accuracy.nmiss,
            data.hit300k,
            data.hit100k,
        ]).toEqual(expected.counts);
        expect(data.rank).toBe(expected.rank);
        expect(acronyms(data.convertedMods)).toEqual(expected.mods);
        expect(data.cursorMovement).toHaveLength(10);
        expect(
            data.cursorMovement.reduce(
                (total, cursor) => total + cursor.totalOccurrences,
                0,
            ),
        ).toBe(expected.moves);
        expect(data.hitObjectData).toHaveLength(expected.objects);
        expect(
            data.hitObjectData
                .slice(0, 3)
                .map((object) => [
                    object.accuracy,
                    object.result,
                    object.tickset.length,
                ]),
        ).toEqual(expected.firstObjects);
    });
});

describe("Test decoder input", () => {
    test("An already decompressed stream", () => {
        const zip = read("tests/files/replay-v9.odr");

        // The `data` entry's deflated bytes start after the 30-byte local header and the 4-byte name.
        const stream = inflateSync(zip.subarray(34));

        const fromZip = new ReplayDecoder().decode(zip);
        const fromStream = new ReplayDecoder().decode(stream);

        expect(fromStream.hash).toBe(fromZip.hash);
        expect(fromStream.hitObjectData).toEqual(fromZip.hitObjectData);
    });

    test("The first zip entry, whatever its name", () => {
        const stream = inflateSync(
            read("tests/files/replay-v9.odr").subarray(34),
        );
        const zip = zipSync({ notData: stream });

        expect(new ReplayDecoder().decode(zip).replayVersion).toBe(9);
    });

    test("Rejects a newer replay version", () => {
        const out = new JavaObjectOutputStream();
        out.writeObject(REPLAY_VERSION_DESC, { version: 10 });

        expect(() => new ReplayDecoder().decode(out.toBytes())).toThrow(
            "Unsupported replay version 10",
        );
    });

    test("Rejects data that is not a replay", () => {
        expect(() =>
            new ReplayDecoder().decode(
                new TextEncoder().encode("not a replay"),
            ),
        ).toThrow();
        expect(() => new ReplayDecoder().decode(new Uint8Array())).toThrow();
    });

    test("Rejects a truncated replay", () => {
        const zip = read("tests/files/replay-v9.odr");

        expect(() =>
            new ReplayDecoder().decode(zip.subarray(0, zip.length / 2)),
        ).toThrow();
    });
});
