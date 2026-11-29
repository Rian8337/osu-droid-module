import { pure } from "../../utils/pure";
import { BlendingEquation } from "./enums/BlendingEquation";
import { BlendingType } from "./enums/BlendingType";

/**
 * Contains information about how a blend mode operation should be blended into its destination.
 */
export class BlendingParameters {
    /**
     * The blending factor for the source color of the blend.
     */
    source: BlendingType;

    /**
     * The blending factor for the destination color of the blend.
     */
    destination: BlendingType;

    /**
     * The blending factor for the source alpha of the blend.
     */
    sourceAlpha: BlendingType;

    /**
     * The blending factor for the destination alpha of the blend.
     */
    destinationAlpha: BlendingType;

    /**
     * Gets or sets the blending equation to use for the RGB components of the blend.
     */
    rgbEquation: BlendingEquation;

    /**
     * Gets or sets the blending equation to use for the alpha component of the blend.
     */
    alphaEquation: BlendingEquation;

    static readonly none = pure(
        () =>
            new BlendingParameters(
                BlendingType.One,
                BlendingType.Zero,
                BlendingType.One,
                BlendingType.Zero,
                BlendingEquation.Add,
                BlendingEquation.Add,
            ),
    );

    static readonly inherit = pure(
        () =>
            new BlendingParameters(
                BlendingType.Inherit,
                BlendingType.Inherit,
                BlendingType.Inherit,
                BlendingType.Inherit,
                BlendingEquation.Inherit,
                BlendingEquation.Inherit,
            ),
    );

    static readonly mixture = pure(
        () =>
            new BlendingParameters(
                BlendingType.SrcAlpha,
                BlendingType.OneMinusSrcAlpha,
                BlendingType.One,
                BlendingType.One,
                BlendingEquation.Add,
                BlendingEquation.Add,
            ),
    );

    static readonly additive = pure(
        () =>
            new BlendingParameters(
                BlendingType.SrcAlpha,
                BlendingType.One,
                BlendingType.One,
                BlendingType.One,
                BlendingEquation.Add,
                BlendingEquation.Add,
            ),
    );

    constructor(
        source: BlendingType,
        destination: BlendingType,
        sourceAlpha: BlendingType,
        destinationAlpha: BlendingType,
        rgbEquation: BlendingEquation,
        alphaEquation: BlendingEquation,
    ) {
        this.source = source;
        this.destination = destination;
        this.sourceAlpha = sourceAlpha;
        this.destinationAlpha = destinationAlpha;
        this.rgbEquation = rgbEquation;
        this.alphaEquation = alphaEquation;
    }
}
