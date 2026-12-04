import { describe, expect, test } from "vitest";
import { ModUtil, ModValidationIssueType, type SerializedMod } from "../../src";

describe("Test sanitizeMods", () => {
    test("Keep a valid list as it is", () => {
        const mods: SerializedMod[] = [
            { acronym: "HD" },
            { acronym: "CS", settings: { rateMultiplier: 1.25 } },
        ];

        const result = ModUtil.sanitizeMods(mods);

        expect(result.mods).toEqual(mods);
        expect(result.issues).toEqual([]);
    });

    test("Return a new list", () => {
        const mods: SerializedMod[] = [{ acronym: "HD" }];

        expect(ModUtil.sanitizeMods(mods).mods).not.toBe(mods);
    });

    test("Accept an empty list", () => {
        expect(ModUtil.sanitizeMods([])).toEqual({ mods: [], issues: [] });
    });

    test("Drop an unknown acronym, keep the rest in order and report it", () => {
        const result = ModUtil.sanitizeMods([
            { acronym: "HD" },
            { acronym: "ZZ" },
            { acronym: "HR" },
        ]);

        expect(result.mods).toEqual([{ acronym: "HD" }, { acronym: "HR" }]);
        expect(result.issues).toHaveLength(1);
        expect(result.issues[0]).toMatchObject({
            type: ModValidationIssueType.UnknownAcronym,
            index: 1,
            acronym: "ZZ",
        });
    });

    test("Keep the first of a duplicated acronym", () => {
        const result = ModUtil.sanitizeMods([
            { acronym: "CS", settings: { rateMultiplier: 1.25 } },
            { acronym: "CS", settings: { rateMultiplier: 1.5 } },
        ]);

        expect(result.mods).toEqual([
            { acronym: "CS", settings: { rateMultiplier: 1.25 } },
        ]);
        expect(result.issues.map((issue) => issue.index)).toEqual([1]);
    });

    test("Drop a mod with an unknown or out-of-range setting", () => {
        const result = ModUtil.sanitizeMods([
            { acronym: "HD" },
            { acronym: "CS", settings: { rateMultiplier: 99 } },
            { acronym: "HR", settings: { notASetting: 1 } },
        ]);

        expect(result.mods).toEqual([{ acronym: "HD" }]);
        expect(new Set(result.issues.map((issue) => issue.index))).toEqual(
            new Set([1, 2]),
        );
    });

    test("Report every issue of a dropped mod", () => {
        const result = ModUtil.sanitizeMods([
            { acronym: "HR", settings: { a: 1, b: 2 } },
        ]);

        expect(result.mods).toEqual([]);
        expect(result.issues.length).toBeGreaterThan(1);
        expect(result.issues.every((issue) => issue.index === 0)).toBe(true);
    });

    test("Drop an entry that is not a mod object", () => {
        const result = ModUtil.sanitizeMods([
            null,
            "HD",
            { acronym: 5 },
            { acronym: "HR" },
        ]);

        expect(result.mods).toEqual([{ acronym: "HR" }]);
        expect(result.issues.map((issue) => issue.index)).toEqual([0, 1, 2]);
    });

    test("Return an empty list and the issue for something that is not a list", () => {
        const result = ModUtil.sanitizeMods({ acronym: "HD" });

        expect(result.mods).toEqual([]);
        expect(result.issues).toHaveLength(1);
        expect(result.issues[0]).toMatchObject({
            type: ModValidationIssueType.InvalidModList,
            index: -1,
        });
    });

    test("Always give a list that deserializes", () => {
        const { mods } = ModUtil.sanitizeMods([
            { acronym: "ZZ" },
            { acronym: "NC" },
            { acronym: "NC" },
            { acronym: "EZ", settings: { nope: true } },
        ]);

        expect(() => ModUtil.deserializeMods(mods)).not.toThrow();
    });

    test("Do not modify the input", () => {
        const mods: SerializedMod[] = [{ acronym: "ZZ" }, { acronym: "HD" }];

        ModUtil.sanitizeMods(mods);

        expect(mods).toEqual([{ acronym: "ZZ" }, { acronym: "HD" }]);
    });
});
