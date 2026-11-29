import {
    Accuracy,
    DroidLegacyModConverter,
    DroidScoreRankCalculator,
    HitResult,
    IBeatmap,
    ModHardRock,
    ModMap,
    ModReplayV6,
    ModUtil,
    Playfield,
    SerializedMod,
} from "@rian8337/osu-base";
import { inflateSync } from "fflate";
import { MovementType } from "./constants/MovementType";
import { CursorData } from "./data/CursorData";
import { ReplayData } from "./data/ReplayData";
import { ReplayInformation } from "./data/ReplayInformation";
import { ReplayObjectData } from "./data/ReplayObjectData";
import { ReplayV3Data } from "./data/ReplayV3Data";
import {
    JavaArray,
    JavaEnum,
    JavaObject,
    JavaObjectInputStream,
    JavaValue,
} from "./JavaObjectInputStream";

/**
 * Options for {@link ReplayDecoder.decode}.
 *
 * Replays before version 3 record neither their mods nor their hit statistics. These options fill that in, and are
 * not used for later replays.
 */
export interface ReplayDecoderOptions {
    /**
     * The beatmap that the replay was played on.
     *
     * Its combos determine the 300k (geki) and 100k (katu) counts of replays before version 3. Without it, both are 0.
     */
    readonly beatmap?: IBeatmap;

    /**
     * The mods that the replay was played with.
     *
     * Replays before version 2 record cursor positions on the screen, which Hard Rock flips. Without the mods, the
     * positions are converted as if Hard Rock was not used.
     */
    readonly mods?: ModMap;
}

/**
 * The newest replay version that this decoder can read.
 */
const latestVersion = 9;

const replayVersionClass = "ru.nsu.ccfit.zuev.osu.scoring.Replay$ReplayVersion";
const enumSetProxyClass = "java.util.EnumSet$SerializationProxy";

/**
 * Decodes osu!droid replays (`.odr`), as osu!droid's `Replay.load()` reads them.
 *
 * A replay is a zip whose first entry holds a Java object stream (see {@link JavaObjectInputStream}). Its format has
 * changed with each replay version:
 *
 * - Version 0 has no version object, cursor positions on the screen, and no hit results.
 * - Version 1 adds the version object and hit results.
 * - Version 2 records cursor positions on the playfield.
 * - Version 3 adds the score's statistics and its mods, as an `EnumSet` of the game's `GameMod` enum.
 * - Version 4 adds an extra mod string after the mods.
 * - Version 5 records cursor positions as floats instead of shorts.
 * - Version 6 no longer stores the score's accuracy and whether it is a full combo.
 * - Version 7 stores the mods as JSON.
 * - Version 8 stores the total score instead of the score with the mods' legacy multiplier applied.
 * - Version 9 stores the score as a long.
 */
export class ReplayDecoder {
    /**
     * Decodes a replay.
     *
     * @param data The replay file (a zip), or the Java object stream inside it.
     * @param options Information that replays before version 3 do not record.
     * @returns The replay. From version 3, a {@link ReplayV3Data}.
     * @throws {Error} If the data is not a replay, is truncated, or is of a newer version than this decoder reads.
     */
    decode(data: Uint8Array, options?: ReplayDecoderOptions): ReplayData {
        const stream = new JavaObjectInputStream(this.extractStream(data));

        let version = 0;
        let folderName: string;
        const first = stream.readObject();

        if (this.isReplayVersion(first)) {
            version = this.readInt(first, "version");

            // A newer version's format may differ from here on.
            if (version > latestVersion) {
                throw new Error(
                    `Unsupported replay version ${version.toString()}`,
                );
            }

            folderName = this.readString(stream);
        } else if (typeof first === "string") {
            // Version 0 has no version object, and starts with the beatmapset's name.
            folderName = first;
        } else {
            throw new Error("The replay does not start with its version");
        }

        const information: ReplayInformation = {
            replayVersion: version,
            folderName,
            fileName: this.readString(stream),
            hash: this.readString(stream),
            time: new Date(0),
            hit300k: 0,
            hit100k: 0,
            score: 0,
            maxCombo: 0,
            accuracy: new Accuracy({ n300: 0, n100: 0, n50: 0, nmiss: 0 }),
            isFullCombo: false,
            playerName: "",
            rank: "D",
            convertedMods: new ModMap(),
            cursorMovement: [],
            hitObjectData: [],
        };

        if (version >= 3) {
            this.readStatistics(stream, information);
        }

        if (version <= 6) {
            information.convertedMods.set(ModReplayV6);
        }

        const isHardRock = options?.mods?.has(ModHardRock) ?? false;

        for (let i = this.readCount(stream); i > 0; --i) {
            information.cursorMovement.push(
                this.readCursor(stream, version, isHardRock),
            );
        }

        for (let i = this.readCount(stream); i > 0; --i) {
            information.hitObjectData.push(
                this.readObjectData(stream, version),
            );
        }

        if (version < 3) {
            this.deriveStatistics(information, options?.beatmap);
        }

        return version >= 3
            ? new ReplayV3Data(information)
            : new ReplayData(information);
    }

    /**
     * Gets the Java object stream of a replay, that is the first entry of its zip, or the data itself if it already is a
     * stream.
     *
     * Like the game's `ZipInputStream`, this reads the entry's local header, so the zip's central directory is not
     * needed.
     */
    private extractStream(data: Uint8Array): Uint8Array {
        // The stream's magic number, 0xACED.
        if (data[0] === 0xac && data[1] === 0xed) {
            return data;
        }

        const view = new DataView(
            data.buffer,
            data.byteOffset,
            data.byteLength,
        );

        if (data.length < 30 || view.getUint32(0, true) !== 0x04034b50) {
            throw new Error(
                "Not a replay: neither a zip nor a Java object stream",
            );
        }

        const method = view.getUint16(8, true);
        const compressedSize = view.getUint32(18, true);
        const nameLength = view.getUint16(26, true);
        const extraLength = view.getUint16(28, true);
        const body = data.subarray(30 + nameLength + extraLength);

        switch (method) {
            case 0:
                // Stored. The game deflates its replays, so this is only for completeness.
                return body.subarray(0, compressedSize);

            case 8:
                // Deflated. The game writes the entry's size after its data, so the deflate stream marks its own end.
                return inflateSync(body);

            default:
                throw new Error(
                    `Unsupported zip compression method ${method.toString()}`,
                );
        }
    }

    /**
     * Reads the statistics and mods that replays from version 3 store.
     */
    private readStatistics(
        stream: JavaObjectInputStream,
        information: ReplayInformation,
    ) {
        const version = information.replayVersion;
        const { accuracy } = information;

        information.time = new Date(Number(stream.readLong()));
        information.hit300k = stream.readInt();
        accuracy.n300 = stream.readInt();
        information.hit100k = stream.readInt();
        accuracy.n100 = stream.readInt();
        accuracy.n50 = stream.readInt();
        accuracy.nmiss = stream.readInt();
        information.score =
            version >= 9 ? Number(stream.readLong()) : stream.readInt();
        information.maxCombo = stream.readInt();

        if (version < 6) {
            // The score's accuracy and whether it is a full combo, which the game no longer reads.
            stream.readFloat();
            stream.readBoolean();
        }

        information.isFullCombo = accuracy.value === 1;
        information.playerName = this.readString(stream);

        if (version >= 7) {
            information.convertedMods = ModUtil.deserializeMods(
                JSON.parse(this.readString(stream)) as SerializedMod[],
            );
        } else {
            const gameMods = this.readGameMods(stream.readObject());
            const extraModString =
                version >= 4 ? this.readNullableString(stream) : null;

            information.convertedMods = DroidLegacyModConverter.convertGameMods(
                gameMods,
                extraModString,
            );
        }

        information.rank = DroidScoreRankCalculator.calculate(
            accuracy,
            information.convertedMods,
        );
    }

    /**
     * Reads the names of the constants in a serialized `EnumSet<GameMod>`.
     *
     * Java serializes an `EnumSet` through `EnumSet$SerializationProxy`, whose `elements` field is an array of the
     * set's constants.
     */
    private readGameMods(value: JavaValue): string[] {
        if (!this.isObject(value) || value.className !== enumSetProxyClass) {
            throw new Error("The replay's mods are not an EnumSet");
        }

        const elements = value.fields.get("elements");

        if (!this.isArray(elements)) {
            throw new Error("The replay's mods have no elements");
        }

        return elements.items.map((item) => {
            if (!this.isEnum(item)) {
                throw new Error("The replay's mods hold a non-enum value");
            }

            return item.constant;
        });
    }

    /**
     * Reads one cursor's movements, as the game's `MoveArray.readFrom` does.
     */
    private readCursor(
        stream: JavaObjectInputStream,
        version: number,
        isHardRock: boolean,
    ): CursorData {
        const size = this.readCount(stream);
        const time: number[] = [];
        const x: number[] = [];
        const y: number[] = [];
        const id: MovementType[] = [];

        for (let i = 0; i < size; ++i) {
            // The movement type is in the lowest 2 bits, the time in the rest.
            const packed = stream.readInt();
            const type = (packed & 3) as MovementType;

            time.push(packed >> 2);
            id.push(type);

            if (type === MovementType.Up) {
                x.push(-1);
                y.push(-1);

                continue;
            }

            let positionX: number;
            let positionY: number;

            if (version >= 5) {
                positionX = stream.readFloat();
                positionY = stream.readFloat();
            } else {
                positionX = stream.readShort();
                positionY = stream.readShort();
            }

            if (version <= 1) {
                [positionX, positionY] = this.screenToPlayfieldPosition(
                    positionX,
                    positionY,
                    isHardRock,
                );
            }

            x.push(positionX);
            y.push(positionY);
        }

        return new CursorData({ size, time, x, y, id });
    }

    /**
     * Converts a cursor position recorded on the screen, as replays before version 2 do, to the playfield.
     *
     * Those replays record positions on a 1024x600 screen with an 820x570 playfield centered in it, as the player
     * touched them. Under Hard Rock, that is the flipped playfield, so the flip is undone to match later replay
     * versions.
     */
    private screenToPlayfieldPosition(
        x: number,
        y: number,
        isHardRock: boolean,
    ): [number, number] {
        const screenWidth = 1024;
        const screenHeight = 600;
        const playfieldWidth = 820;
        const playfieldHeight = 570;

        if (isHardRock) {
            y = screenHeight - y;
        }

        return [
            ((x - (screenWidth - playfieldWidth) / 2) * Playfield.baseSize.x) /
                playfieldWidth,
            ((y - (screenHeight - playfieldHeight) / 2) *
                Playfield.baseSize.y) /
                playfieldHeight,
        ];
    }

    /**
     * Reads one hit object's data.
     */
    private readObjectData(
        stream: JavaObjectInputStream,
        version: number,
    ): ReplayObjectData {
        const accuracy = stream.readShort();

        // The game writes the low byte of the tickset's length and reads it back as a signed byte, so it cannot read
        // ticksets of 128 to 255 bytes (sliders with more than 1016 nested objects). Reading it as unsigned can.
        const length = stream.readByte() & 0xff;
        const tickset: boolean[] = [];

        if (length > 0) {
            const bytes = stream.readFully(length);

            // The bytes are stored most significant first.
            for (let i = 0; i < length * 8; ++i) {
                tickset.push(
                    (bytes[length - Math.trunc(i / 8) - 1] & (1 << (i % 8))) !==
                        0,
                );
            }
        }

        const result =
            version >= 1 ? (stream.readByte() as HitResult) : HitResult.Miss;

        return { accuracy, tickset, result };
    }

    /**
     * Derives the hit statistics that replays before version 3 do not record from their hit results.
     */
    private deriveStatistics(
        information: ReplayInformation,
        beatmap: IBeatmap | undefined,
    ) {
        const objects = beatmap?.hitObjects.objects;
        const { accuracy } = information;

        // A combo that ends with only 300s earns a 300k (geki), one with only 300s and 100s a 100k (katu).
        let grantsGekiOrKatu = true;

        for (let i = 0; i < information.hitObjectData.length; ++i) {
            // Past the beatmap's last object, as with the wrong beatmap, every object ends a combo.
            const isComboEnd = objects
                ? i + 1 >= objects.length || objects[i + 1].isNewCombo
                : false;

            switch (information.hitObjectData[i].result) {
                case HitResult.Miss:
                    ++accuracy.nmiss;
                    grantsGekiOrKatu = false;
                    break;

                case HitResult.Meh:
                    ++accuracy.n50;
                    grantsGekiOrKatu = false;
                    break;

                case HitResult.Good:
                    ++accuracy.n100;

                    if (grantsGekiOrKatu && isComboEnd) {
                        ++information.hit100k;
                    }

                    break;

                case HitResult.Great:
                    ++accuracy.n300;

                    if (grantsGekiOrKatu && isComboEnd) {
                        ++information.hit300k;
                    }

                    break;
            }

            if (isComboEnd) {
                grantsGekiOrKatu = true;
            }
        }

        information.rank = DroidScoreRankCalculator.calculate(
            accuracy,
            information.convertedMods,
        );
    }

    private isObject(value: JavaValue): value is JavaObject {
        return typeof value === "object" && value !== null && "fields" in value;
    }

    private isArray(value: unknown): value is JavaArray {
        return (
            typeof value === "object" &&
            value !== null &&
            "items" in value &&
            Array.isArray(value.items)
        );
    }

    private isEnum(value: unknown): value is JavaEnum {
        return (
            typeof value === "object" &&
            value !== null &&
            "constant" in value &&
            typeof value.constant === "string"
        );
    }

    private isReplayVersion(value: JavaValue): value is JavaObject {
        return this.isObject(value) && value.className === replayVersionClass;
    }

    private readInt(object: JavaObject, field: string): number {
        const value = object.fields.get(field);

        if (typeof value !== "number") {
            throw new Error(`The replay's ${field} is not a number`);
        }

        return value;
    }

    private readString(stream: JavaObjectInputStream): string {
        const value = stream.readObject();

        if (typeof value !== "string") {
            throw new Error("Expected a string in the replay");
        }

        return value;
    }

    private readNullableString(stream: JavaObjectInputStream): string | null {
        const value = stream.readObject();

        if (value !== null && typeof value !== "string") {
            throw new Error("Expected a string in the replay");
        }

        return value;
    }

    private readCount(stream: JavaObjectInputStream): number {
        const count = stream.readInt();

        if (count < 0) {
            throw new Error("The replay has a negative count");
        }

        return count;
    }
}
