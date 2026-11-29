import { Vector2 } from "../math/Vector2";

/**
 * Represents the osu! playfield.
 */
export abstract class Playfield {
    /**
     * The size of the playfield, which is 512x384.
     */
    static readonly baseSize = /* @__PURE__ */ new Vector2(512, 384);

    // Wrapped in a function marked pure so that bundlers can drop this field when it is unused.
    // They treat the property reads as side effects otherwise.
    /**
     * The center of the playfield, which is at (256, 192).
     */
    static readonly center = /* @__PURE__ */ (() => this.baseSize.scale(0.5))();
}
