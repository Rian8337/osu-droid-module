/**
 * A reader for the Java Object Serialization Stream Protocol, covering what osu!droid's
 * `Replay.save()` produces: strings, primitives (in block data), plain serializable objects,
 * enums, arrays, classes and back-references. It replaces a general Java deserialization library
 * so the replay loader stays dependency-free and browser-native.
 *
 * Not supported (an explicit error): proxy class descriptors and `Externalizable` classes.
 *
 * References:
 * - The protocol, chapter 6 of the Java Object Serialization Specification:
 *   https://docs.oracle.com/en/java/javase/21/docs/specs/serialization/protocol.html.
 *   Section 6.4.1 has the grammar that the methods below cite (`newObject`, `classDesc`, and so on),
 *   and section 6.4.2 the constants.
 * - Modified UTF-8, the encoding of strings and names:
 *   https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/io/DataInput.html#modified-utf-8.
 * - The writer: `Replay.save()` in osu!droid's `src/ru/nsu/ccfit/zuev/osu/scoring/Replay.java`.
 */

// Section 6.4.2, "Terminal Symbols and Constants".
const TC_NULL = 0x70;
const TC_REFERENCE = 0x71;
const TC_CLASSDESC = 0x72;
const TC_OBJECT = 0x73;
const TC_STRING = 0x74;
const TC_ARRAY = 0x75;
const TC_CLASS = 0x76;
const TC_BLOCKDATA = 0x77;
const TC_ENDBLOCKDATA = 0x78;
const TC_RESET = 0x79;
const TC_BLOCKDATALONG = 0x7a;
const TC_PROXYCLASSDESC = 0x7d;
const TC_LONGSTRING = 0x7c;
const TC_ENUM = 0x7e;

const STREAM_MAGIC = 0xaced;
const STREAM_VERSION = 5;

const SC_EXTERNALIZABLE = 0x04;
const SC_SERIALIZABLE = 0x02;
const SC_WRITE_METHOD = 0x01;

const BASE_WIRE_HANDLE = 0x7e0000;

/**
 * A deserialized value of the object kinds `readObject` can return.
 */
export type JavaValue = string | null | JavaObject | JavaEnum | JavaArray;

/**
 * A deserialized plain object. `fields` holds the values of every serializable class in its
 * hierarchy (primitives as numbers, `bigint` for `long`, booleans, and nested {@link JavaValue}s).
 * A `java.lang.Class` is represented as an object of that class name whose `name` field is the
 * described class' name.
 */
export interface JavaObject {
    readonly className: string;
    readonly fields: ReadonlyMap<string, unknown>;
}

/**
 * A deserialized enum constant.
 */
export interface JavaEnum {
    readonly className: string;
    readonly constant: string;
}

/**
 * A deserialized array. `className` is the array class' name (e.g. `[B`).
 */
export interface JavaArray {
    readonly className: string;
    readonly items: readonly unknown[];
}

interface FieldDesc {
    readonly typeCode: string;
    readonly name: string;
}

interface ClassDesc {
    name: string;
    flags: number;
    fields: FieldDesc[];
    superDesc: ClassDesc | null;
}

/**
 * Reads a Java serialization stream the way `java.io.ObjectInputStream` does: `readObject()`
 * reads one serialized object, while the primitive reads (`readInt()` and friends) and
 * {@link readFully} consume the `TC_BLOCKDATA` / `TC_BLOCKDATALONG` segments the writer's
 * primitive writes were packed into, transparently across segment boundaries.
 *
 * Every failure is a plain `Error` with a descriptive message.
 */
export class JavaObjectInputStream {
    private readonly bytes: Uint8Array;
    private readonly view: DataView;
    private position = 0;

    /**
     * How many bytes of the current block data segment are still unread.
     */
    private blockRemaining = 0;

    /**
     * The handle table, indexed by `wire handle - BASE_WIRE_HANDLE`.
     */
    private handles: unknown[] = [];

    /**
     * @param bytes The decompressed stream, starting at its `0xACED` magic.
     */
    constructor(bytes: Uint8Array) {
        this.bytes = bytes;
        this.view = new DataView(
            bytes.buffer,
            bytes.byteOffset,
            bytes.byteLength,
        );

        if (this.readRawShortUnsigned() !== STREAM_MAGIC) {
            throw new Error(
                "Not a Java serialization stream: bad magic number",
            );
        }

        const version = this.readRawShortUnsigned();

        if (version !== STREAM_VERSION) {
            throw new Error(
                `Unsupported Java serialization stream version ${version.toString()}`,
            );
        }
    }

    /**
     * Whether any bytes of the stream are left unread.
     */
    get hasRemaining(): boolean {
        return this.blockRemaining > 0 || this.position < this.bytes.length;
    }

    /**
     * Reads the next serialized object.
     */
    readObject(): JavaValue {
        if (this.blockRemaining > 0) {
            throw new Error(
                `Cannot read an object with ${this.blockRemaining.toString()} bytes of block data unread`,
            );
        }

        return this.readValue();
    }

    readInt(): number {
        if (this.blockRemaining >= 4) {
            const value = this.view.getInt32(this.position);
            this.position += 4;
            this.blockRemaining -= 4;

            return value;
        }

        return this.viewOf(4).getInt32(0);
    }

    readLong(): bigint {
        if (this.blockRemaining >= 8) {
            const value = this.view.getBigInt64(this.position);
            this.position += 8;
            this.blockRemaining -= 8;

            return value;
        }

        return this.viewOf(8).getBigInt64(0);
    }

    readShort(): number {
        if (this.blockRemaining >= 2) {
            const value = this.view.getInt16(this.position);
            this.position += 2;
            this.blockRemaining -= 2;

            return value;
        }

        return this.viewOf(2).getInt16(0);
    }

    readByte(): number {
        if (this.blockRemaining >= 1) {
            const value = this.view.getInt8(this.position);
            this.position += 1;
            this.blockRemaining -= 1;

            return value;
        }

        return this.viewOf(1).getInt8(0);
    }

    readFloat(): number {
        if (this.blockRemaining >= 4) {
            const value = this.view.getFloat32(this.position);
            this.position += 4;
            this.blockRemaining -= 4;

            return value;
        }

        return this.viewOf(4).getFloat32(0);
    }

    readBoolean(): boolean {
        return this.readByte() !== 0;
    }

    /**
     * Reads exactly `length` bytes of block data, crossing block boundaries as needed.
     *
     * @param length The number of bytes to read.
     * @returns A fresh array of the bytes read.
     */
    readFully(length: number): Uint8Array {
        const result = new Uint8Array(length);
        let filled = 0;

        while (filled < length) {
            this.ensureBlockData();

            const count = Math.min(this.blockRemaining, length - filled);
            result.set(
                this.bytes.subarray(this.position, this.position + count),
                filled,
            );
            this.position += count;
            this.blockRemaining -= count;
            filled += count;
        }

        return result;
    }

    // Block data

    /**
     * Reads `length` bytes of block data into a `DataView` over a fresh buffer.
     */
    private viewOf(length: number): DataView {
        return new DataView(this.readFully(length).buffer);
    }

    /**
     * Makes sure the current block segment has at least one unread byte, entering the next
     * `TC_BLOCKDATA` / `TC_BLOCKDATALONG` segment if the current one is used up.
     *
     * Grammar: `blockdatashort: TC_BLOCKDATA (unsigned byte)<size> (byte)[size]` and
     * `blockdatalong: TC_BLOCKDATALONG (int)<size> (byte)[size]`. Section 6.2 explains how a
     * writer packs primitive writes into these segments.
     */
    private ensureBlockData(): void {
        while (this.blockRemaining === 0) {
            if (this.position >= this.bytes.length) {
                throw new Error("Unexpected end of stream in block data");
            }

            const tag = this.bytes[this.position];

            if (tag === TC_BLOCKDATA) {
                this.position++;
                this.blockRemaining = this.readRawByteUnsigned();
            } else if (tag === TC_BLOCKDATALONG) {
                this.position++;
                this.blockRemaining = this.readRawInt();

                if (this.blockRemaining < 0) {
                    throw new Error("Negative block data length");
                }
            } else {
                throw new Error(
                    `No more block data: the next element has type code 0x${tag.toString(16)}`,
                );
            }

            if (this.position + this.blockRemaining > this.bytes.length) {
                throw new Error("Unexpected end of stream in block data");
            }
        }
    }

    // Raw reads (outside block data mode)

    private require(length: number): void {
        if (this.position + length > this.bytes.length) {
            throw new Error("Unexpected end of stream");
        }
    }

    private readRawByteUnsigned(): number {
        this.require(1);

        return this.bytes[this.position++];
    }

    private readRawShortUnsigned(): number {
        this.require(2);
        const value = this.view.getUint16(this.position);
        this.position += 2;

        return value;
    }

    private readRawInt(): number {
        this.require(4);
        const value = this.view.getInt32(this.position);
        this.position += 4;

        return value;
    }

    private peekTag(): number {
        this.require(1);

        return this.bytes[this.position];
    }

    // Strings

    /**
     * Decodes `length` bytes of modified UTF-8: one to three bytes per UTF-16 code unit, with
     * `U+0000` as two bytes and supplementary characters as two three-byte surrogates.
     */
    private readUtf(length: number): string {
        this.require(length);

        const end = this.position + length;
        const units: number[] = [];
        let result = "";
        let i = this.position;

        const continuation = (index: number): number => {
            if (index >= end || (this.bytes[index] & 0xc0) !== 0x80) {
                throw new Error("Malformed modified UTF-8 string");
            }

            return this.bytes[index] & 0x3f;
        };

        while (i < end) {
            const c = this.bytes[i];

            switch (c >> 4) {
                case 0:
                case 1:
                case 2:
                case 3:
                case 4:
                case 5:
                case 6:
                case 7:
                    units.push(c);
                    i++;
                    break;
                case 12:
                case 13:
                    units.push(((c & 0x1f) << 6) | continuation(i + 1));
                    i += 2;
                    break;
                case 14:
                    units.push(
                        ((c & 0x0f) << 12) |
                            (continuation(i + 1) << 6) |
                            continuation(i + 2),
                    );
                    i += 3;
                    break;
                default:
                    throw new Error("Malformed modified UTF-8 string");
            }

            if (units.length >= 4096) {
                result += String.fromCharCode(...units);
                units.length = 0;
            }
        }

        this.position = end;

        return result + String.fromCharCode(...units);
    }

    private readUtfString(): string {
        return this.readUtf(this.readRawShortUnsigned());
    }

    /**
     * Grammar: `newString: TC_LONGSTRING newHandle (long-utf)`, a modified UTF-8 string with a
     * `long` length.
     */
    private readLongString(): string {
        this.require(8);
        const length = this.view.getBigUint64(this.position);
        this.position += 8;

        if (length > BigInt(this.bytes.length)) {
            throw new Error("Unexpected end of stream");
        }

        return this.readUtf(Number(length));
    }

    // Handles

    private assignHandle(value: unknown): number {
        this.handles.push(value);

        return this.handles.length - 1;
    }

    private readReference(): unknown {
        const wireHandle = this.readRawInt();
        const index = wireHandle - BASE_WIRE_HANDLE;

        if (index < 0 || index >= this.handles.length) {
            throw new Error(
                `Invalid object handle 0x${wireHandle.toString(16)}`,
            );
        }

        return this.handles[index];
    }

    // Objects

    /**
     * Reads one serialized value, i.e. `ObjectInputStream.readObject0`.
     *
     * Grammar: `object`, one of `newObject`, `newClass`, `newArray`, `newString`, `newEnum`,
     * `newClassDesc`, `prevObject` (`TC_REFERENCE`), `nullReference`, `exception` or `TC_RESET`.
     * A reset discards every handle and is followed by the actual value. A class descriptor or an
     * exception in place of a value is rejected, as `Replay.save()` writes neither.
     */
    private readValue(): JavaValue {
        let tag = this.peekTag();

        while (tag === TC_RESET) {
            this.position++;
            this.handles = [];
            tag = this.peekTag();
        }

        this.position++;

        switch (tag) {
            case TC_NULL:
                return null;
            case TC_REFERENCE: {
                const value = this.readReference();

                if (isClassDesc(value)) {
                    throw new Error(
                        "Unexpected reference to a class descriptor",
                    );
                }

                return value as JavaValue;
            }
            case TC_STRING: {
                const value = this.readUtfString();
                this.assignHandle(value);

                return value;
            }
            case TC_LONGSTRING: {
                const value = this.readLongString();
                this.assignHandle(value);

                return value;
            }
            case TC_OBJECT:
                return this.readPlainObject();
            case TC_ENUM:
                return this.readEnum();
            case TC_ARRAY:
                return this.readArray();
            case TC_CLASS:
                return this.readClass();
            default:
                throw new Error(
                    `Invalid type code 0x${tag.toString(16)} at offset ${(this.position - 1).toString()}`,
                );
        }
    }

    /**
     * Grammar: `classDesc: newClassDesc | nullReference | (ClassDesc)prevObject`.
     */
    private readClassDesc(): ClassDesc | null {
        const tag = this.readRawByteUnsigned();

        switch (tag) {
            case TC_NULL:
                return null;
            case TC_REFERENCE: {
                const value = this.readReference();

                if (!isClassDesc(value)) {
                    throw new Error(
                        "Reference does not point to a class descriptor",
                    );
                }

                return value;
            }
            case TC_CLASSDESC:
                return this.readNonProxyClassDesc();
            case TC_PROXYCLASSDESC:
                throw new Error(
                    "Unsupported: proxy class descriptors (TC_PROXYCLASSDESC)",
                );
            default:
                throw new Error(
                    `Expected a class descriptor but found type code 0x${tag.toString(16)}`,
                );
        }
    }

    /**
     * Grammar: `newClassDesc: TC_CLASSDESC className serialVersionUID newHandle classDescInfo`,
     * where `classDescInfo: classDescFlags fields classAnnotation superClassDesc` and each field is
     * `primitiveDesc: prim_typecode fieldName` or `objectDesc: obj_typecode fieldName className1`.
     */
    private readNonProxyClassDesc(): ClassDesc {
        // The descriptor's handle precedes the handles of its field type strings.
        const desc: ClassDesc = {
            name: "",
            flags: 0,
            fields: [],
            superDesc: null,
        };
        this.assignHandle(desc);

        desc.name = this.readUtfString();

        this.require(8);
        this.position += 8; // serialVersionUID

        desc.flags = this.readRawByteUnsigned();
        const fieldCount = this.readRawShortUnsigned();

        for (let i = 0; i < fieldCount; i++) {
            const typeCode = String.fromCharCode(this.readRawByteUnsigned());
            const fieldName = this.readUtfString();

            if (!"BCDFIJSZ[L".includes(typeCode)) {
                throw new Error(`Invalid field type code '${typeCode}'`);
            }

            if (typeCode === "L" || typeCode === "[") {
                // The field's type name, a (possibly back-referenced) string.
                this.readTypeString();
            }

            desc.fields.push({ typeCode, name: fieldName });
        }

        this.skipCustomData(); // classAnnotation
        desc.superDesc = this.readClassDesc();

        return desc;
    }

    private readTypeString(): string {
        const tag = this.readRawByteUnsigned();

        switch (tag) {
            case TC_STRING: {
                const value = this.readUtfString();
                this.assignHandle(value);

                return value;
            }
            case TC_LONGSTRING: {
                const value = this.readLongString();
                this.assignHandle(value);

                return value;
            }
            case TC_REFERENCE: {
                const value = this.readReference();

                if (typeof value !== "string") {
                    throw new Error("Reference does not point to a string");
                }

                return value;
            }
            default:
                throw new Error(
                    `Expected a type string but found type code 0x${tag.toString(16)}`,
                );
        }
    }

    /**
     * Consumes everything up to and including the next `TC_ENDBLOCKDATA`: block data segments
     * and objects, as in a class annotation or a `writeObject` method's output.
     *
     * Grammar: `classAnnotation` and `objectAnnotation`, both `endBlockData | contents
     * endBlockData`.
     */
    private skipCustomData(): void {
        for (;;) {
            const tag = this.peekTag();

            if (tag === TC_BLOCKDATA) {
                this.position++;
                this.skip(this.readRawByteUnsigned());
            } else if (tag === TC_BLOCKDATALONG) {
                this.position++;
                const length = this.readRawInt();

                if (length < 0) {
                    throw new Error("Negative block data length");
                }

                this.skip(length);
            } else if (tag === TC_ENDBLOCKDATA) {
                this.position++;

                return;
            } else {
                this.readValue();
            }
        }
    }

    private skip(length: number): void {
        this.require(length);
        this.position += length;
    }

    /**
     * Grammar: `newObject: TC_OBJECT classDesc newHandle classdata[]`, with one `classdata` per
     * serializable class, "with the highest superclass first" (section 6.2). A class without
     * `SC_WRITE_METHOD` contributes `nowrclass` (its field values, in descriptor order), and one
     * with it `wrclass objectAnnotation`, where `wrclass: nowrclass`.
     */
    private readPlainObject(): JavaObject {
        const desc = this.readClassDesc();

        if (desc === null) {
            throw new Error("An object has no class descriptor");
        }

        const fields = new Map<string, unknown>();
        const object: JavaObject = { className: desc.name, fields };
        this.assignHandle(object);

        // Field data of the hierarchy goes super class first.
        const hierarchy: ClassDesc[] = [];

        for (let c: ClassDesc | null = desc; c !== null; c = c.superDesc) {
            hierarchy.push(c);
        }

        for (let i = hierarchy.length - 1; i >= 0; i--) {
            const classDesc = hierarchy[i];

            if ((classDesc.flags & SC_EXTERNALIZABLE) !== 0) {
                throw new Error(
                    `Unsupported: externalizable class ${classDesc.name}`,
                );
            }

            if ((classDesc.flags & SC_SERIALIZABLE) === 0) {
                continue;
            }

            for (const field of classDesc.fields) {
                fields.set(field.name, this.readFieldValue(field.typeCode));
            }

            if ((classDesc.flags & SC_WRITE_METHOD) !== 0) {
                this.skipCustomData();
            }
        }

        return object;
    }

    private readFieldValue(typeCode: string): unknown {
        if (typeCode === "L" || typeCode === "[") {
            return this.readValue();
        }

        return this.readRawPrimitive(typeCode);
    }

    private readRawPrimitive(typeCode: string): unknown {
        switch (typeCode) {
            case "B": {
                this.require(1);

                return this.view.getInt8(this.position++);
            }
            case "C":
                return this.readRawShortUnsigned();
            case "S": {
                this.require(2);
                const value = this.view.getInt16(this.position);
                this.position += 2;

                return value;
            }
            case "I":
                return this.readRawInt();
            case "J": {
                this.require(8);
                const value = this.view.getBigInt64(this.position);
                this.position += 8;

                return value;
            }
            case "F": {
                this.require(4);
                const value = this.view.getFloat32(this.position);
                this.position += 4;

                return value;
            }
            case "D": {
                this.require(8);
                const value = this.view.getFloat64(this.position);
                this.position += 8;

                return value;
            }
            case "Z":
                return this.readRawByteUnsigned() !== 0;
            default:
                throw new Error(`Invalid primitive type code '${typeCode}'`);
        }
    }

    /**
     * Grammar: `newEnum: TC_ENUM classDesc newHandle enumConstantName`, where the constant's
     * name is an `object` (a string).
     */
    private readEnum(): JavaEnum {
        const desc = this.readClassDesc();

        if (desc === null) {
            throw new Error("An enum constant has no class descriptor");
        }

        // The enum's handle precedes its name string's.
        const handle = this.assignHandle(undefined);
        const constant = this.readValue();

        if (typeof constant !== "string") {
            throw new Error("An enum constant's name is not a string");
        }

        const value: JavaEnum = { className: desc.name, constant };
        this.handles[handle] = value;

        return value;
    }

    /**
     * Grammar: `newArray: TC_ARRAY classDesc newHandle (int)<size> values[size]`.
     */
    private readArray(): JavaArray {
        const desc = this.readClassDesc();

        if (desc === null || !desc.name.startsWith("[")) {
            throw new Error("An array has no array class descriptor");
        }

        const items: unknown[] = [];
        const array: JavaArray = { className: desc.name, items };
        this.assignHandle(array);

        const length = this.readRawInt();

        if (length < 0) {
            throw new Error("Negative array length");
        }

        const elementType = desc.name[1];
        const isObject = elementType === "L" || elementType === "[";

        for (let i = 0; i < length; i++) {
            items.push(
                isObject
                    ? this.readValue()
                    : this.readRawPrimitive(elementType),
            );
        }

        return array;
    }

    /**
     * Grammar: `newClass: TC_CLASS classDesc newHandle`.
     */
    private readClass(): JavaObject {
        const desc = this.readClassDesc();

        if (desc === null) {
            throw new Error("A class has no class descriptor");
        }

        const value: JavaObject = {
            className: "java.lang.Class",
            fields: new Map([["name", desc.name]]),
        };
        this.assignHandle(value);

        return value;
    }
}

function isClassDesc(value: unknown): value is ClassDesc {
    return (
        typeof value === "object" &&
        value !== null &&
        "superDesc" in value &&
        "flags" in value
    );
}
