import { describe, expect, test } from "vitest";
import {
    DroidHitWindow,
    HitWindowFactory,
    PreciseDroidHitWindow,
} from "../../src";

describe("Test osu!droid hit window creation", () => {
    test("Without Precise", () => {
        const hitWindow = HitWindowFactory.createDroid(8, false);

        expect(hitWindow).toBeInstanceOf(DroidHitWindow);
        expect(hitWindow.overallDifficulty).toBe(8);
    });

    test("With Precise", () => {
        const hitWindow = HitWindowFactory.createDroid(8, true);

        expect(hitWindow).toBeInstanceOf(PreciseDroidHitWindow);
        expect(hitWindow.overallDifficulty).toBe(8);
    });
});
