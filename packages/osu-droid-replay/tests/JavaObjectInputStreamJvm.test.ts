import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
    JavaArray,
    JavaEnum,
    JavaObject,
    JavaObjectInputStream,
} from "../src/JavaObjectInputStream";

// These streams were written by a real `java.io.ObjectOutputStream`; see `tests/files/java/WriteStreams.java`.
const open = (name: string) =>
    new JavaObjectInputStream(
        new Uint8Array(readFileSync(`tests/files/java/${name}`)),
    );

describe("Test reading streams written by the JVM", () => {
    test("Primitives around an object", () => {
        const input = open("primitives.bin");

        expect(input.readInt()).toBe(-123456789);
        expect(input.readLong()).toBe(1234567890123456789n);
        expect(input.readShort()).toBe(-12345);
        expect(input.readByte()).toBe(-7);
        expect(input.readFloat()).toBe(1.5);
        expect(input.readBoolean()).toBe(true);
        expect(input.readObject()).toBe("between");
        expect(input.readInt()).toBe(42);
        expect([...input.readFully(5)]).toEqual([1, 2, 3, 4, 5]);
        expect(input.hasRemaining).toBe(false);
    });

    test("Block data longer than a block, with an int split across blocks", () => {
        const input = open("block-data-long.bin");

        expect(input.readByte()).toBe(7);

        for (let i = 0; i < 300; ++i) {
            expect(input.readInt()).toBe(i);
        }

        expect(input.hasRemaining).toBe(false);
    });

    test("Objects with every field type, a superclass, and a writeObject method", () => {
        const input = open("objects.bin");
        const child = input.readObject() as JavaObject;

        expect(child.className).toBe("WriteStreams$Child");
        expect(Object.fromEntries(child.fields)).toEqual({
            parentInt: 11,
            parentName: "parent",
            z: true,
            b: -2,
            c: 0x3a9,
            s: -300,
            i: 70000,
            j: -5000000000n,
            f: 0.25,
            d: 0.1,
            str: "child",
            ints: { className: "[I", items: [1, 2, 3] },
            nothing: null,
        });

        const withWriteObject = input.readObject() as JavaObject;

        expect(withWriteObject.className).toBe("WriteStreams$WithWriteObject");
        expect(withWriteObject.fields.get("x")).toBe(5);

        // The custom data that `writeObject` wrote is skipped.
        expect(input.readObject()).toBe("after");
        expect(input.hasRemaining).toBe(false);
    });

    test("Superclass fields come first", () => {
        const child = open("objects.bin").readObject() as JavaObject;

        expect([...child.fields.keys()].slice(0, 2)).toEqual([
            "parentInt",
            "parentName",
        ]);
    });

    test("Enums and EnumSets", () => {
        const input = open("enums.bin");
        const hidden = input.readObject() as JavaEnum;

        expect(hidden).toEqual({
            className: "WriteStreams$GameMod",
            constant: "MOD_HIDDEN",
        });

        const set = input.readObject() as JavaObject;

        expect(set.className).toBe("java.util.EnumSet$SerializationProxy");
        expect(
            (set.fields.get("elementType") as JavaObject).fields.get("name"),
        ).toBe("WriteStreams$GameMod");
        expect(
            (set.fields.get("elements") as JavaArray).items.map(
                (item) => (item as JavaEnum).constant,
            ),
        ).toEqual(["MOD_AUTO", "MOD_DOUBLETIME"]);

        const empty = input.readObject() as JavaObject;

        expect((empty.fields.get("elements") as JavaArray).items).toEqual([]);

        // Written again, the constant is a back-reference to the same object.
        expect(input.readObject()).toBe(hidden);
        expect(input.hasRemaining).toBe(false);
    });

    test("Back-references and reset", () => {
        const input = open("references.bin");

        expect(input.readObject()).toBe("shared");
        expect(input.readObject()).toBe("shared");

        const parent = input.readObject();

        expect(input.readObject()).toBe(parent);

        // After `reset()`, the JVM writes the string anew instead of a reference.
        expect(input.readObject()).toBe("shared");
        expect(input.hasRemaining).toBe(false);
    });

    test("Modified UTF-8 and long strings", () => {
        const input = open("strings.bin");

        expect(input.readObject()).toBe("\u0000");
        expect(input.readObject()).toBe("héllo wörld");
        expect(input.readObject()).toBe("\u{1f600}");
        expect(input.readObject()).toBe("a".repeat(70000));
        expect(input.hasRemaining).toBe(false);
    });

    test("Arrays and classes", () => {
        const input = open("arrays.bin");

        expect(input.readObject()).toEqual({
            className: "[B",
            items: [-1, 0, 1],
        });
        expect(input.readObject()).toEqual({
            className: "[I",
            items: [10, -20, 30],
        });
        expect(input.readObject()).toEqual({
            className: "[Ljava.lang.String;",
            items: ["a", null, "b"],
        });
        expect(input.readObject()).toEqual({
            className: "[[I",
            items: [
                { className: "[I", items: [1] },
                { className: "[I", items: [2, 3] },
            ],
        });

        const stringClass = input.readObject() as JavaObject;

        expect(stringClass.className).toBe("java.lang.Class");
        expect(stringClass.fields.get("name")).toBe("java.lang.String");
        expect(input.hasRemaining).toBe(false);
    });
});
