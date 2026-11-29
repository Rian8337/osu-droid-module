import { describe, expect, test } from "vitest";
import { SliderHitConverter } from "../../src";

const totals = { sliders: 10, ticks: 20, repeats: 5 };

describe("Test slider hit conversion", () => {
    test("Nothing missed when everything is hit", () => {
        expect(
            SliderHitConverter.toMisses(totals, {
                heads: 10,
                ticks: 20,
                repeats: 5,
                ends: 10,
            }),
        ).toEqual({ sliderTicksMissed: 0, sliderEndsDropped: 0 });
    });

    test("Missed heads, ticks, and repeats count as missed ticks", () => {
        expect(
            SliderHitConverter.toMisses(totals, {
                heads: 8,
                ticks: 15,
                repeats: 4,
                ends: 7,
            }),
        ).toEqual({ sliderTicksMissed: 2 + 5 + 1, sliderEndsDropped: 3 });
    });

    test("No sliders", () => {
        expect(
            SliderHitConverter.toMisses(
                { sliders: 0, ticks: 0, repeats: 0 },
                { heads: 0, ticks: 0, repeats: 0, ends: 0 },
            ),
        ).toEqual({ sliderTicksMissed: 0, sliderEndsDropped: 0 });
    });

    test.each([
        ["heads", { heads: 11, ticks: 0, repeats: 0, ends: 0 }],
        ["ticks", { heads: 0, ticks: 21, repeats: 0, ends: 0 }],
        ["repeats", { heads: 0, ticks: 0, repeats: 6, ends: 0 }],
        ["ends", { heads: 0, ticks: 0, repeats: 0, ends: 11 }],
    ])("Throws when more %s are hit than exist", (_, hits) => {
        expect(() => SliderHitConverter.toMisses(totals, hits)).toThrow(
            RangeError,
        );
    });
});
