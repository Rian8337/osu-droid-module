import { describe, expect, test } from "vitest";
import {
    DroidScoreRankCalculator,
    Mod,
    ModFlashlight,
    ModHidden,
    ModMap,
    ModTraceable,
} from "../../src";

const calculate = (
    n300: number,
    n100: number,
    n50: number,
    nmiss: number,
    ...mods: Mod[]
) => {
    const map = new ModMap();

    for (const mod of mods) {
        map.set(mod);
    }

    return DroidScoreRankCalculator.calculate({ n300, n100, n50, nmiss }, map);
};

describe("Test osu!droid score rank calculation", () => {
    describe("X", () => {
        test("Only 300s", () => {
            expect(calculate(100, 0, 0, 0)).toBe("X");
        });

        test("Silver with Hidden", () => {
            expect(calculate(100, 0, 0, 0, new ModHidden())).toBe("XH");
        });

        test("Silver with Flashlight", () => {
            expect(calculate(100, 0, 0, 0, new ModFlashlight())).toBe("XH");
        });

        test("Not silver with Traceable", () => {
            expect(calculate(100, 0, 0, 0, new ModTraceable())).toBe("X");
        });

        test("No hits", () => {
            // The game awards X when there are no 100s, 50s, or misses, even without any 300s.
            expect(calculate(0, 0, 0, 0)).toBe("X");
        });
    });

    describe("S", () => {
        test("Over 90% 300s, no misses, under 1% 50s", () => {
            expect(calculate(95, 5, 0, 0)).toBe("S");
            expect(calculate(991, 0, 9, 0)).toBe("S");
        });

        test("Silver with Hidden or Flashlight", () => {
            expect(calculate(95, 5, 0, 0, new ModHidden())).toBe("SH");
            expect(calculate(95, 5, 0, 0, new ModFlashlight())).toBe("SH");
        });

        test("Not with exactly 90% 300s", () => {
            expect(calculate(9, 1, 0, 0)).toBe("A");
        });

        test("Not with 1% 50s", () => {
            expect(calculate(95, 4, 1, 0)).toBe("A");
        });

        test("Not with a miss", () => {
            expect(calculate(95, 4, 0, 1)).toBe("A");
        });
    });

    describe("A", () => {
        test("Over 80% 300s without misses", () => {
            expect(calculate(85, 15, 0, 0)).toBe("A");
        });

        test("Over 90% 300s with misses", () => {
            expect(calculate(91, 0, 0, 9)).toBe("A");
        });

        test("Not with exactly 80% 300s", () => {
            expect(calculate(8, 2, 0, 0)).toBe("B");
        });

        test("Not with 80-90% 300s and a miss", () => {
            expect(calculate(85, 14, 0, 1)).toBe("B");
        });
    });

    describe("B", () => {
        test("Over 70% 300s without misses", () => {
            expect(calculate(75, 25, 0, 0)).toBe("B");
        });

        test("Over 80% 300s with misses", () => {
            expect(calculate(81, 0, 0, 19)).toBe("B");
        });

        test("Not with exactly 70% 300s", () => {
            expect(calculate(7, 3, 0, 0)).toBe("C");
        });

        test("Not with 70-80% 300s and a miss", () => {
            expect(calculate(75, 24, 0, 1)).toBe("C");
        });
    });

    describe("C", () => {
        test("Over 60% 300s", () => {
            expect(calculate(61, 39, 0, 0)).toBe("C");
            expect(calculate(61, 0, 0, 39)).toBe("C");
        });

        test("Not with exactly 60% 300s", () => {
            expect(calculate(6, 4, 0, 0)).toBe("D");
        });
    });

    describe("D", () => {
        test("60% 300s or fewer", () => {
            expect(calculate(50, 50, 0, 0)).toBe("D");
            expect(calculate(0, 0, 0, 10)).toBe("D");
        });
    });
});
