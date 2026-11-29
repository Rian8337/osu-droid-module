import { unzipSync } from "fflate";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
    JavaObjectInputStream,
    type JavaArray,
    type JavaEnum,
    type JavaObject,
} from "../src/JavaObjectInputStream";
import {
    JavaObjectOutputStream,
    REPLAY_VERSION_DESC,
    SC_SERIALIZABLE,
    SC_WRITE_METHOD,
    enumClassDesc,
    type ClassDescSpec,
} from "./JavaObjectStreamWriter";

const GAME_MOD = enumClassDesc("ru.nsu.ccfit.zuev.osu.game.mods.GameMod");

describe("JavaObjectInputStream", () => {
    describe("header", () => {
        test("throws on a bad magic number", () => {
            expect(
                () =>
                    new JavaObjectInputStream(Uint8Array.of(0x50, 0x4b, 0, 5)),
            ).toThrow(/magic/i);
        });

        test("throws on an unsupported stream version", () => {
            expect(
                () =>
                    new JavaObjectInputStream(Uint8Array.of(0xac, 0xed, 0, 4)),
            ).toThrow(/version/i);
        });

        test("throws on a truncated header", () => {
            expect(
                () => new JavaObjectInputStream(Uint8Array.of(0xac, 0xed)),
            ).toThrow();
        });
    });

    describe("primitives and strings", () => {
        test("round-trips interleaved objects and primitives", () => {
            const out = new JavaObjectOutputStream();
            out.writeString("first");
            out.writeLong(0x0123456789abcdefn);
            out.writeInt(-42);
            out.writeFloat(1.5);
            out.writeBoolean(true);
            out.writeBoolean(false);
            out.writeShort(-1234);
            out.writeByte(-7);
            out.writeString("second");
            out.writeInt(7);
            out.writeNull();

            const input = new JavaObjectInputStream(out.toBytes());

            expect(input.readObject()).toBe("first");
            expect(input.readLong()).toBe(0x0123456789abcdefn);
            expect(input.readInt()).toBe(-42);
            expect(input.readFloat()).toBe(1.5);
            expect(input.readBoolean()).toBe(true);
            expect(input.readBoolean()).toBe(false);
            expect(input.readShort()).toBe(-1234);
            expect(input.readByte()).toBe(-7);
            expect(input.readObject()).toBe("second");
            expect(input.readInt()).toBe(7);
            expect(input.readObject()).toBeNull();
        });

        test("reads readFully bytes", () => {
            const out = new JavaObjectOutputStream();
            out.writeByte(3);
            out.write(Uint8Array.of(1, 2, 255));

            const input = new JavaObjectInputStream(out.toBytes());

            expect(input.readByte()).toBe(3);
            expect([...input.readFully(3)]).toEqual([1, 2, 255]);
        });

        test("decodes modified UTF-8", () => {
            const values = [
                "plain",
                "nul\u0000char",
                "café テスト",
                "🎵 note",
                "",
            ];

            const out = new JavaObjectOutputStream();
            for (const value of values) {
                out.writeString(value);
            }

            const input = new JavaObjectInputStream(out.toBytes());

            for (const value of values) {
                expect(input.readObject()).toBe(value);
            }
        });

        test("encodes surrogate pairs as two 3-byte sequences like the JVM", () => {
            const out = new JavaObjectOutputStream();
            out.writeString("🎵");

            const bytes = out.toBytes();

            // magic(4) + TC_STRING + length(2), then 6 bytes of CESU-8.
            expect([...bytes.slice(4)]).toEqual([
                0x74, 0x00, 0x06, 0xed, 0xa0, 0xbc, 0xed, 0xbe, 0xb5,
            ]);
        });

        test("reads a TC_LONGSTRING", () => {
            const long = "x".repeat(70_000);
            const out = new JavaObjectOutputStream();
            out.writeString(long);
            out.writeString("after");

            const input = new JavaObjectInputStream(out.toBytes());

            expect(input.readObject()).toBe(long);
            expect(input.readObject()).toBe("after");
        });
    });

    describe("block data", () => {
        test("consumes a run longer than 255 bytes (TC_BLOCKDATALONG)", () => {
            const payload = Uint8Array.from({ length: 700 }, (_, i) => i % 251);
            const out = new JavaObjectOutputStream();
            out.writeInt(123);
            out.write(payload);
            out.writeString("tail");

            const bytes = out.toBytes();

            // The 704 byte run is a single TC_BLOCKDATALONG (0x7a).
            expect(bytes[4]).toBe(0x7a);

            const input = new JavaObjectInputStream(bytes);

            expect(input.readInt()).toBe(123);
            expect([...input.readFully(700)]).toEqual([...payload]);
            expect(input.readObject()).toBe("tail");
        });

        test("reads a primitive and readFully that span a block boundary", () => {
            // 1022 bytes fill all but two bytes of the first 1024 byte block, so the int and the
            // byte run both straddle into the second block.
            const out = new JavaObjectOutputStream();
            out.write(new Uint8Array(1022));
            out.writeInt(0x11223344);
            out.write(Uint8Array.from({ length: 2000 }, (_, i) => i & 0xff));
            out.writeLong(-9n);
            out.writeString("end");

            const input = new JavaObjectInputStream(out.toBytes());

            input.readFully(1022);
            expect(input.readInt()).toBe(0x11223344);
            expect([...input.readFully(2000)]).toEqual(
                Array.from({ length: 2000 }, (_, i) => i & 0xff),
            );
            expect(input.readLong()).toBe(-9n);
            expect(input.readObject()).toBe("end");
        });

        test("reads a primitive whose bytes are split across a short block header", () => {
            // Hand-built stream: an int split 1+3 over two TC_BLOCKDATA segments.
            const bytes = Uint8Array.of(
                0xac,
                0xed,
                0,
                5,
                0x77,
                1,
                0x12,
                0x77,
                3,
                0x34,
                0x56,
                0x78,
            );
            const input = new JavaObjectInputStream(bytes);

            expect(input.readInt()).toBe(0x12345678);
        });

        test("throws when reading a primitive with no block data left", () => {
            const out = new JavaObjectOutputStream();
            out.writeInt(1);
            out.writeString("object next");

            const input = new JavaObjectInputStream(out.toBytes());
            input.readInt();

            expect(() => input.readInt()).toThrow();
        });

        test("throws when the stream ends in the middle of a primitive", () => {
            const out = new JavaObjectOutputStream();
            out.writeInt(1);

            const input = new JavaObjectInputStream(out.toBytes());

            expect(() => input.readLong()).toThrow();
        });

        test("throws when readObject is called with unread block data", () => {
            const out = new JavaObjectOutputStream();
            out.writeInt(1);
            out.writeInt(2);
            out.writeString("s");

            const input = new JavaObjectInputStream(out.toBytes());
            input.readInt();

            expect(() => input.readObject()).toThrow(/block data/i);
        });
    });

    describe("objects", () => {
        test("reads an object with an int version field", () => {
            const out = new JavaObjectOutputStream();
            out.writeObject(REPLAY_VERSION_DESC, { version: 9 });
            out.writeString("after");
            out.writeLong(5n);

            const input = new JavaObjectInputStream(out.toBytes());
            const object = input.readObject() as JavaObject;

            expect(object.className).toBe(
                "ru.nsu.ccfit.zuev.osu.scoring.Replay$ReplayVersion",
            );
            expect(object.fields.get("version")).toBe(9);
            expect(input.readObject()).toBe("after");
            expect(input.readLong()).toBe(5n);
        });

        test("resolves a repeated class descriptor", () => {
            const out = new JavaObjectOutputStream();
            out.writeObject(REPLAY_VERSION_DESC, { version: 4 });
            out.writeObject(REPLAY_VERSION_DESC, { version: 8 });

            const input = new JavaObjectInputStream(out.toBytes());

            expect(
                (input.readObject() as JavaObject).fields.get("version"),
            ).toBe(4);
            expect(
                (input.readObject() as JavaObject).fields.get("version"),
            ).toBe(8);
        });

        test("reads every primitive field type and object fields", () => {
            const desc: ClassDescSpec = {
                name: "test.Everything",
                suid: 1n,
                flags: SC_SERIALIZABLE,
                fields: [
                    { name: "b", typeCode: "B" },
                    { name: "s", typeCode: "S" },
                    { name: "i", typeCode: "I" },
                    { name: "j", typeCode: "J" },
                    { name: "f", typeCode: "F" },
                    { name: "z", typeCode: "Z" },
                    {
                        name: "name",
                        typeCode: "L",
                        className: "Ljava/lang/String;",
                    },
                    {
                        name: "other",
                        typeCode: "L",
                        className: "Ljava/lang/String;",
                    },
                ],
            };

            const out = new JavaObjectOutputStream();
            out.writeObject(desc, {
                b: -3,
                s: 300,
                i: 100000,
                j: -1n,
                f: 0.25,
                z: true,
                name: "hello",
                other: null,
            });

            const object = new JavaObjectInputStream(
                out.toBytes(),
            ).readObject() as JavaObject;

            expect(Object.fromEntries(object.fields)).toEqual({
                b: -3,
                s: 300,
                i: 100000,
                j: -1n,
                f: 0.25,
                z: true,
                name: "hello",
                other: null,
            });
        });

        test("reads super class fields first and merges them", () => {
            const base: ClassDescSpec = {
                name: "test.Base",
                suid: 1n,
                flags: SC_SERIALIZABLE,
                fields: [{ name: "a", typeCode: "I" }],
            };
            const derived: ClassDescSpec = {
                name: "test.Derived",
                suid: 2n,
                flags: SC_SERIALIZABLE,
                fields: [{ name: "b", typeCode: "I" }],
                superClass: base,
            };

            const out = new JavaObjectOutputStream();
            out.writeObject(derived, { b: 2 }, { a: 1 });
            out.writeString("end");

            const input = new JavaObjectInputStream(out.toBytes());
            const object = input.readObject() as JavaObject;

            expect(object.className).toBe("test.Derived");
            expect(object.fields.get("a")).toBe(1);
            expect(object.fields.get("b")).toBe(2);
            expect(input.readObject()).toBe("end");
        });

        test("skips the custom data of a class with SC_WRITE_METHOD", () => {
            const desc: ClassDescSpec = {
                name: "test.Custom",
                suid: 1n,
                flags: SC_SERIALIZABLE | SC_WRITE_METHOD,
                fields: [{ name: "n", typeCode: "I" }],
                customData: (out) => {
                    out.writeInt(99);
                    out.writeString("annotation");
                    out.writeLong(7n);
                },
            };

            const out = new JavaObjectOutputStream();
            out.writeObject(desc, { n: 5 });
            out.writeString("after");

            const input = new JavaObjectInputStream(out.toBytes());
            const object = input.readObject() as JavaObject;

            expect(object.fields.get("n")).toBe(5);
            expect(input.readObject()).toBe("after");
        });

        test("rejects an externalizable class", () => {
            const desc: ClassDescSpec = {
                name: "test.External",
                suid: 1n,
                flags: 0x04,
            };

            const out = new JavaObjectOutputStream();
            out.writeObject(desc, {});

            expect(() =>
                new JavaObjectInputStream(out.toBytes()).readObject(),
            ).toThrow(/externalizable/i);
        });

        test("rejects a proxy class descriptor", () => {
            const bytes = Uint8Array.of(
                0xac,
                0xed,
                0,
                5,
                0x73,
                0x7d,
                0,
                0,
                0,
                0,
            );

            expect(() => new JavaObjectInputStream(bytes).readObject()).toThrow(
                /proxy/i,
            );
        });
    });

    describe("enums", () => {
        test("reads an enum constant", () => {
            const out = new JavaObjectOutputStream();
            out.writeEnum(GAME_MOD, "MOD_HIDDEN");
            out.writeEnum(GAME_MOD, "MOD_HARDROCK");

            const input = new JavaObjectInputStream(out.toBytes());
            const first = input.readObject() as JavaEnum;
            const second = input.readObject() as JavaEnum;

            expect(first).toEqual({
                className: "ru.nsu.ccfit.zuev.osu.game.mods.GameMod",
                constant: "MOD_HIDDEN",
            });
            expect(second.constant).toBe("MOD_HARDROCK");
        });

        test("reads an EnumSet serialization proxy", () => {
            const out = new JavaObjectOutputStream();
            out.writeEnumSet(GAME_MOD, ["MOD_HIDDEN", "MOD_DOUBLETIME"]);
            out.writeString("extra");

            const input = new JavaObjectInputStream(out.toBytes());
            const proxy = input.readObject() as JavaObject;

            expect(proxy.className).toBe(
                "java.util.EnumSet$SerializationProxy",
            );

            const elements = proxy.fields.get("elements") as JavaArray;

            expect(elements.items.map((e) => (e as JavaEnum).constant)).toEqual(
                ["MOD_HIDDEN", "MOD_DOUBLETIME"],
            );

            const elementType = proxy.fields.get("elementType") as JavaObject;

            expect(elementType.className).toBe("java.lang.Class");
            expect(elementType.fields.get("name")).toBe(
                "ru.nsu.ccfit.zuev.osu.game.mods.GameMod",
            );
            expect(input.readObject()).toBe("extra");
        });

        test("reads an empty EnumSet", () => {
            const out = new JavaObjectOutputStream();
            out.writeEnumSet(GAME_MOD, []);

            const proxy = new JavaObjectInputStream(
                out.toBytes(),
            ).readObject() as JavaObject;

            expect((proxy.fields.get("elements") as JavaArray).items).toEqual(
                [],
            );
        });
    });

    describe("references and reset", () => {
        test("resolves a back-reference to an earlier string", () => {
            const out = new JavaObjectOutputStream();
            out.writeString("shared");
            out.writeString("other");
            out.writeString("shared");

            const bytes = out.toBytes();

            // The third string is a TC_REFERENCE (0x71) to the first handle, 0x7e0000.
            expect([...bytes.slice(-5)]).toEqual([
                0x71, 0x00, 0x7e, 0x00, 0x00,
            ]);

            const input = new JavaObjectInputStream(bytes);

            expect(input.readObject()).toBe("shared");
            expect(input.readObject()).toBe("other");
            expect(input.readObject()).toBe("shared");
        });

        test("resolves a reference to an object", () => {
            // TC_OBJECT first, then a TC_REFERENCE to the object's own handle: the string
            // handles of the descriptor's type names come first, so find it by order.
            const out = new JavaObjectOutputStream();
            out.writeObject(REPLAY_VERSION_DESC, { version: 3 });

            const bytes = out.toBytes();
            const withReference = new Uint8Array(bytes.length + 5);
            withReference.set(bytes);
            // class desc is handle 0, object is handle 1.
            withReference.set([0x71, 0x00, 0x7e, 0x00, 0x01], bytes.length);

            const input = new JavaObjectInputStream(withReference);
            const first = input.readObject();
            const second = input.readObject();

            expect(second).toBe(first);
        });

        test("resets handles on TC_RESET", () => {
            const out = new JavaObjectOutputStream();
            out.writeString("a");
            out.writeReset();
            out.writeString("b");
            // After the reset "a" is no longer a back-reference.
            out.writeString("a");
            out.writeString("b");

            const input = new JavaObjectInputStream(out.toBytes());

            expect(input.readObject()).toBe("a");
            expect(input.readObject()).toBe("b");
            expect(input.readObject()).toBe("a");
            expect(input.readObject()).toBe("b");
        });

        test("throws on a reference to an unknown handle", () => {
            const bytes = Uint8Array.of(0xac, 0xed, 0, 5, 0x71, 0, 0x7e, 0, 9);

            expect(() => new JavaObjectInputStream(bytes).readObject()).toThrow(
                /handle/i,
            );
        });
    });

    describe("malformed input", () => {
        test("throws on an unknown type code", () => {
            const bytes = Uint8Array.of(0xac, 0xed, 0, 5, 0x42);

            expect(() => new JavaObjectInputStream(bytes).readObject()).toThrow(
                /type code/i,
            );
        });

        test("throws on a truncated string", () => {
            const bytes = Uint8Array.of(0xac, 0xed, 0, 5, 0x74, 0, 9, 0x61);

            expect(() =>
                new JavaObjectInputStream(bytes).readObject(),
            ).toThrow();
        });

        test("throws on invalid modified UTF-8", () => {
            const bytes = Uint8Array.of(0xac, 0xed, 0, 5, 0x74, 0, 1, 0xff);

            expect(() => new JavaObjectInputStream(bytes).readObject()).toThrow(
                /utf/i,
            );
        });

        test("throws when reading past the end", () => {
            const input = new JavaObjectInputStream(
                Uint8Array.of(0xac, 0xed, 0, 5),
            );

            expect(() => input.readObject()).toThrow();
        });
    });

    describe("the analyzer fixture", () => {
        test("reads the analyzer fixture without throwing", () => {
            const archive = new Uint8Array(
                readFileSync("tests/files/replay-v9.odr"),
            );
            const entries = unzipSync(archive);
            const first = entries[Object.keys(entries)[0]];
            const input = new JavaObjectInputStream(first);

            const versionObject = input.readObject() as JavaObject;

            expect(versionObject.className).toBe(
                "ru.nsu.ccfit.zuev.osu.scoring.Replay$ReplayVersion",
            );

            const version = versionObject.fields.get("version") as number;

            expect(version).toBe(9);

            // Version 9's header, in `Replay.load()` order.
            expect(input.readObject()).toBe(
                "467220 TrySail - High Free Spirits (Speed Up Ver.)",
            );
            expect(input.readObject()).toBe(
                "TrySail - High Free Spirits (Speed Up Ver.) (Settia) [Fleet]",
            );
            expect(input.readObject()).toBe("392c938865000fbb92cb62260164fb6e");

            expect(input.readLong()).toBeGreaterThan(0n); // time
            for (let i = 0; i < 6; i++) {
                expect(input.readInt()).toBeGreaterThanOrEqual(0); // hit counts
            }
            expect(input.readLong()).toBeGreaterThan(0n); // score
            expect(input.readInt()).toBeGreaterThan(0); // max combo
            expect(input.readObject()).toBe("Rian8337");
            expect(input.readObject()).toBe('[{"acronym":"PR"}]');

            const cursorCount = input.readInt();

            expect(cursorCount).toBeGreaterThan(0);
        });
    });
});
