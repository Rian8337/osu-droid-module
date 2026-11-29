/**
 * A small `ObjectOutputStream` look-alike for tests. It emits byte-exact Java Object Serialization
 * Stream Protocol output for the subset game's `Replay.save()` uses (strings, primitives in
 * block data, plain serializable objects, enums and `EnumSet` serialization proxies), including
 * handle assignment and `TC_REFERENCE` for repeated class descriptors and strings.
 *
 * One deliberate simplification: the JVM looks handles up by object identity, this writer by
 * string value, so two equal strings always share a handle (the same as writing one `String`
 * instance twice, which is what the replay writer does with interned type strings).
 */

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
const TC_LONGSTRING = 0x7c;
const TC_ENUM = 0x7e;

const BASE_WIRE_HANDLE = 0x7e0000;

/** `ObjectOutputStream.BlockDataOutputStream.MAX_BLOCK_SIZE`. */
const MAX_BLOCK_SIZE = 1024;

/** Class descriptor flags. */
export const SC_WRITE_METHOD = 0x01;
export const SC_SERIALIZABLE = 0x02;
export const SC_ENUM = 0x10;

/**
 * A serialized field's descriptor. Object fields (`L` and `[`) carry the JVM signature of their
 * type in `className` (e.g. `Ljava/lang/String;`).
 */
export interface FieldSpec {
    readonly name: string;
    readonly typeCode: string;
    readonly className?: string;
}

/**
 * A class descriptor to serialize. Handles are tracked by the spec's identity, so reuse the same
 * object wherever the JVM would reuse the same class.
 */
export interface ClassDescSpec {
    readonly name: string;
    readonly suid?: bigint;
    readonly flags: number;
    readonly fields?: readonly FieldSpec[];
    readonly superClass?: ClassDescSpec;

    /**
     * Writes the class' `writeObject` data (block data and objects) after its fields. Only
     * emitted when `flags` has {@link SC_WRITE_METHOD}.
     */
    readonly customData?: (out: JavaObjectOutputStream) => void;
}

/** A value of a serialized field. Object fields take a string, `null` or a writer callback. */
export type FieldValue =
    | number
    | bigint
    | boolean
    | string
    | null
    | ((out: JavaObjectOutputStream) => void);

/** `java.lang.Enum`'s descriptor, the super class of every enum class descriptor. */
export const JAVA_LANG_ENUM: ClassDescSpec = {
    name: "java.lang.Enum",
    suid: 0n,
    flags: SC_SERIALIZABLE | SC_ENUM,
};

/**
 * Creates the descriptor of an enum class.
 *
 * @param name The class name.
 */
export function enumClassDesc(name: string): ClassDescSpec {
    return {
        name,
        suid: 0n,
        flags: SC_SERIALIZABLE | SC_ENUM,
        superClass: JAVA_LANG_ENUM,
    };
}

/** `Replay.ReplayVersion`'s descriptor. */
export const REPLAY_VERSION_DESC: ClassDescSpec = {
    name: "ru.nsu.ccfit.zuev.osu.scoring.Replay$ReplayVersion",
    suid: 4643121693566795335n,
    flags: SC_SERIALIZABLE,
    fields: [{ name: "version", typeCode: "I" }],
};

const ENUM_SET_PROXY_DESC: ClassDescSpec = {
    name: "java.util.EnumSet$SerializationProxy",
    suid: 362491234563181265n,
    flags: SC_SERIALIZABLE,
    fields: [
        { name: "elementType", typeCode: "L", className: "Ljava/lang/Class;" },
        { name: "elements", typeCode: "[", className: "[Ljava/lang/Enum;" },
    ],
};

const ENUM_ARRAY_DESC: ClassDescSpec = {
    name: "[Ljava.lang.Enum;",
    suid: 0x1b5e3eb1d8cdce61n,
    flags: SC_SERIALIZABLE,
};

/**
 * Writes the Java serialization stream protocol, `ObjectOutputStream`-style: primitives are
 * buffered as block data and flushed (as `TC_BLOCKDATA` or `TC_BLOCKDATALONG`, up to 1024 bytes
 * each) whenever an object is written or the stream is finished.
 */
export class JavaObjectOutputStream {
    private readonly out: number[] = [];
    private block: number[] = [];
    private nextHandle = 0;
    private readonly classHandles = new Map<ClassDescSpec, number>();
    private readonly stringHandles = new Map<string, number>();

    constructor() {
        this.out.push(0xac, 0xed, 0x00, 0x05);
    }

    /** Writes a `writeInt`. */
    writeInt(value: number): void {
        this.putPrimitive(4, (view) => {
            view.setInt32(0, value);
        });
    }

    /** Writes a `writeLong`. */
    writeLong(value: bigint): void {
        this.putPrimitive(8, (view) => {
            view.setBigInt64(0, value);
        });
    }

    /** Writes a `writeShort`. */
    writeShort(value: number): void {
        this.putPrimitive(2, (view) => {
            view.setInt16(0, value);
        });
    }

    /** Writes a `writeByte`. */
    writeByte(value: number): void {
        this.putPrimitive(1, (view) => {
            view.setInt8(0, value);
        });
    }

    /** Writes a `writeFloat`. */
    writeFloat(value: number): void {
        this.putPrimitive(4, (view) => {
            view.setFloat32(0, value);
        });
    }

    /** Writes a `writeBoolean`. */
    writeBoolean(value: boolean): void {
        this.writeByte(value ? 1 : 0);
    }

    /** Writes a `write(byte[])`. */
    write(bytes: Uint8Array): void {
        for (const byte of bytes) {
            this.pushBlockByte(byte);
        }
    }

    /** Writes `writeObject(null)`. */
    writeNull(): void {
        this.beginObject();
        this.out.push(TC_NULL);
    }

    /** Writes `writeObject(string)`. */
    writeString(value: string): void {
        this.beginObject();
        this.putString(value);
    }

    /** Writes `reset()`: emits `TC_RESET` and forgets every handle. */
    writeReset(): void {
        this.beginObject();
        this.out.push(TC_RESET);
        this.nextHandle = 0;
        this.classHandles.clear();
        this.stringHandles.clear();
    }

    /**
     * Writes `writeObject(obj)` for a plain serializable object.
     *
     * @param desc The object's class (its super classes' fields are taken from `superValues`).
     * @param values The values of `desc`'s fields, by name.
     * @param superValues The values of each super class' fields, nearest super class first.
     */
    writeObject(
        desc: ClassDescSpec,
        values: Readonly<Record<string, FieldValue>>,
        ...superValues: Readonly<Record<string, FieldValue>>[]
    ): void {
        this.beginObject();
        this.out.push(TC_OBJECT);
        this.putClassDesc(desc);
        this.nextHandle++;

        // Field data goes super class first.
        const chain: ClassDescSpec[] = [];
        for (let c: ClassDescSpec | undefined = desc; c; c = c.superClass) {
            chain.push(c);
        }

        const allValues = [values, ...superValues];
        for (let i = chain.length - 1; i >= 0; i--) {
            this.putFieldData(chain[i], allValues[i] ?? {});
        }
    }

    /**
     * Writes `writeObject(enumConstant)`.
     *
     * @param desc The enum class' descriptor.
     * @param constant The constant's name.
     */
    writeEnum(desc: ClassDescSpec, constant: string): void {
        this.beginObject();
        this.putEnum(desc, constant);
    }

    /**
     * Writes `writeObject(enumSet)`: an `EnumSet` goes through its
     * `java.util.EnumSet$SerializationProxy` (`writeReplace`).
     *
     * @param desc The element enum class' descriptor.
     * @param constants The names of the set's constants.
     */
    writeEnumSet(desc: ClassDescSpec, constants: readonly string[]): void {
        this.writeObject(ENUM_SET_PROXY_DESC, {
            elementType: () => {
                this.putClass(desc);
            },
            elements: () => {
                this.putEnumArray(desc, constants);
            },
        });
    }

    /** Flushes buffered block data and returns the finished stream. */
    toBytes(): Uint8Array {
        this.flushBlock();
        return Uint8Array.from(this.out);
    }

    private putPrimitive(size: number, write: (view: DataView) => void): void {
        const view = new DataView(new ArrayBuffer(size));
        write(view);

        for (let i = 0; i < size; i++) {
            this.pushBlockByte(view.getUint8(i));
        }
    }

    private pushBlockByte(byte: number): void {
        this.block.push(byte);

        if (this.block.length === MAX_BLOCK_SIZE) {
            this.flushBlock();
        }
    }

    private flushBlock(): void {
        const length = this.block.length;

        if (length === 0) {
            return;
        }

        if (length <= 0xff) {
            this.out.push(TC_BLOCKDATA, length);
        } else {
            this.out.push(
                TC_BLOCKDATALONG,
                (length >>> 24) & 0xff,
                (length >>> 16) & 0xff,
                (length >>> 8) & 0xff,
                length & 0xff,
            );
        }

        this.out.push(...this.block);
        this.block = [];
    }

    private beginObject(): void {
        this.flushBlock();
    }

    private putRaw(...bytes: number[]): void {
        this.out.push(...bytes);
    }

    private putInt(value: number): void {
        this.putRaw(
            (value >>> 24) & 0xff,
            (value >>> 16) & 0xff,
            (value >>> 8) & 0xff,
            value & 0xff,
        );
    }

    private putLong(value: bigint): void {
        const view = new DataView(new ArrayBuffer(8));
        view.setBigInt64(0, value);

        for (let i = 0; i < 8; i++) {
            this.putRaw(view.getUint8(i));
        }
    }

    private putFloat(value: number): void {
        const view = new DataView(new ArrayBuffer(4));
        view.setFloat32(0, value);

        for (let i = 0; i < 4; i++) {
            this.putRaw(view.getUint8(i));
        }
    }

    private putHandleReference(handleIndex: number): void {
        this.putRaw(TC_REFERENCE);
        this.putInt(BASE_WIRE_HANDLE + handleIndex);
    }

    /** Encodes `value` as modified UTF-8. */
    private encodeUtf(value: string): number[] {
        const bytes: number[] = [];

        // Iterating by UTF-16 code unit makes surrogate pairs come out as two 3-byte sequences.
        for (let i = 0; i < value.length; i++) {
            const c = value.charCodeAt(i);

            if (c >= 0x01 && c <= 0x7f) {
                bytes.push(c);
            } else if (c <= 0x7ff) {
                bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
            } else {
                bytes.push(
                    0xe0 | (c >> 12),
                    0x80 | ((c >> 6) & 0x3f),
                    0x80 | (c & 0x3f),
                );
            }
        }

        return bytes;
    }

    private putUtf(value: string): void {
        const bytes = this.encodeUtf(value);
        this.putRaw((bytes.length >>> 8) & 0xff, bytes.length & 0xff);
        this.out.push(...bytes);
    }

    /** Writes a `TC_STRING`/`TC_LONGSTRING`, or a `TC_REFERENCE` to a string already written. */
    private putString(value: string): void {
        const existing = this.stringHandles.get(value);

        if (existing !== undefined) {
            this.putHandleReference(existing);
            return;
        }

        this.stringHandles.set(value, this.nextHandle++);
        const bytes = this.encodeUtf(value);

        if (bytes.length <= 0xffff) {
            this.putRaw(
                TC_STRING,
                (bytes.length >>> 8) & 0xff,
                bytes.length & 0xff,
            );
        } else {
            this.putRaw(TC_LONGSTRING);
            this.putInt(0);
            this.putInt(bytes.length);
        }

        this.out.push(...bytes);
    }

    private putClassDesc(desc: ClassDescSpec | null): void {
        if (desc === null) {
            this.putRaw(TC_NULL);
            return;
        }

        const existing = this.classHandles.get(desc);

        if (existing !== undefined) {
            this.putHandleReference(existing);
            return;
        }

        this.putRaw(TC_CLASSDESC);
        this.putUtf(desc.name);
        this.putLong(desc.suid ?? 0n);
        this.classHandles.set(desc, this.nextHandle++);
        this.putRaw(desc.flags);

        const fields = desc.fields ?? [];
        this.putRaw((fields.length >>> 8) & 0xff, fields.length & 0xff);

        // Primitive fields precede object fields, as in `ObjectStreamClass`.
        const ordered = [
            ...fields.filter((f) => f.typeCode !== "L" && f.typeCode !== "["),
            ...fields.filter((f) => f.typeCode === "L" || f.typeCode === "["),
        ];

        for (const field of ordered) {
            this.putRaw(field.typeCode.charCodeAt(0));
            this.putUtf(field.name);

            if (field.className !== undefined) {
                this.putString(field.className);
            }
        }

        this.putRaw(TC_ENDBLOCKDATA);
        this.putClassDesc(desc.superClass ?? null);
    }

    private putFieldData(
        desc: ClassDescSpec,
        values: Readonly<Record<string, FieldValue>>,
    ): void {
        const fields = desc.fields ?? [];
        const ordered = [
            ...fields.filter((f) => f.typeCode !== "L" && f.typeCode !== "["),
            ...fields.filter((f) => f.typeCode === "L" || f.typeCode === "["),
        ];

        for (const field of ordered) {
            // A field missing from `values` is `undefined`.
            const value = values[field.name] as FieldValue | undefined;

            switch (field.typeCode) {
                case "I":
                    this.putInt(value as number);
                    break;
                case "J":
                    this.putLong(value as bigint);
                    break;
                case "S":
                    this.putRaw(
                        ((value as number) >>> 8) & 0xff,
                        (value as number) & 0xff,
                    );
                    break;
                case "B":
                    this.putRaw((value as number) & 0xff);
                    break;
                case "Z":
                    this.putRaw(value ? 1 : 0);
                    break;
                case "F":
                    this.putFloat(value as number);
                    break;
                case "L":
                case "[":
                    if (value === null || value === undefined) {
                        this.putRaw(TC_NULL);
                    } else if (typeof value === "string") {
                        this.putString(value);
                    } else if (typeof value === "function") {
                        value(this);
                    } else {
                        throw new Error(`Bad value for field ${field.name}`);
                    }
                    break;
                default:
                    throw new Error(`Unsupported type code ${field.typeCode}`);
            }
        }

        if ((desc.flags & SC_WRITE_METHOD) !== 0) {
            desc.customData?.(this);
            this.flushBlock();
            this.putRaw(TC_ENDBLOCKDATA);
        }
    }

    private putEnum(desc: ClassDescSpec, constant: string): void {
        this.putRaw(TC_ENUM);
        this.putClassDesc(desc);
        this.nextHandle++;
        this.putString(constant);
    }

    private putClass(desc: ClassDescSpec): void {
        this.putRaw(TC_CLASS);
        this.putClassDesc(desc);
        this.nextHandle++;
    }

    private putEnumArray(
        desc: ClassDescSpec,
        constants: readonly string[],
    ): void {
        this.putRaw(TC_ARRAY);
        this.putClassDesc(ENUM_ARRAY_DESC);
        this.nextHandle++;
        this.putInt(constants.length);

        for (const constant of constants) {
            this.putEnum(desc, constant);
        }
    }
}
