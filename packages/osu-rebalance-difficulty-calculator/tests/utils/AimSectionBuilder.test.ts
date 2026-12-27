import { describe, expect, test } from "vitest";
import { AimSectionBuilder } from "../../src/utils/AimSectionBuilder";

describe("Test difficult aim sections", () => {
    const { maxGapObjects, maxGapTime, maxSections } = AimSectionBuilder;

    // Close enough in time that only the amount of easy objects can end a section.
    const defaultInterval = maxGapTime / (maxGapObjects + 2);

    const createObject = (strain: number, startTime: number, duration = 0) => ({
        aimStrainWithSliders: strain,
        startTime,
        endTime: startTime + duration,
    });

    const build = (strains: number[], interval = defaultInterval) =>
        AimSectionBuilder.build(
            strains.map((strain, i) => createObject(strain, i * interval)),
        );

    const getRanges = (sections: ReturnType<typeof build>) =>
        sections.map((s) => [s.firstObjectIndex, s.lastObjectIndex]);

    const createEasyObjects = (count: number) =>
        new Array<number>(count).fill(0);

    test("No strain gives no sections", () => {
        expect(build([])).toEqual([]);
        expect(build([0, 0, 0])).toEqual([]);
    });

    test("Easy objects at the edges are left out", () => {
        expect(getRanges(build([0, 1, 1, 0]))).toEqual([[1, 2]]);
    });

    test("Sections are joined across a limited amount of easy objects", () => {
        expect(
            getRanges(build([1, ...createEasyObjects(maxGapObjects), 1])),
        ).toEqual([[0, maxGapObjects + 1]]);

        expect(
            getRanges(build([1, ...createEasyObjects(maxGapObjects + 1), 1])),
        ).toEqual([
            [0, 0],
            [maxGapObjects + 2, maxGapObjects + 2],
        ]);
    });

    test("Sections are joined across a limited time", () => {
        expect(getRanges(build([1, 1], maxGapTime))).toEqual([[0, 1]]);

        expect(getRanges(build([1, 1], maxGapTime + 1))).toEqual([
            [0, 0],
            [1, 1],
        ]);
    });

    test("Easy objects do not extend the time limit", () => {
        expect(getRanges(build([1, 0, 1], maxGapTime * 0.75))).toEqual([
            [0, 0],
            [2, 2],
        ]);
    });

    test("The time limit starts at the end of an object", () => {
        const duration = maxGapTime * 5;

        expect(
            getRanges(
                AimSectionBuilder.build([
                    createObject(1, 0, duration),
                    createObject(1, duration + maxGapTime),
                ]),
            ),
        ).toEqual([[0, 1]]);
    });

    test("Longer and harder sections have a higher sum", () => {
        const gap = createEasyObjects(maxGapObjects + 1);
        const [long, short, easier] = build([
            1,
            1,
            1,
            ...gap,
            1,
            ...gap,
            0.7,
        ]).map((s) => s.sumStrain);

        expect(long).toBeGreaterThan(short);
        expect(short).toBeGreaterThan(easier);
    });

    test("The hardest sections are kept in beatmap order", () => {
        const spacing = maxGapObjects + 2;
        const easierSections = 50;

        const strains = Array.from(
            { length: (maxSections + easierSections) * spacing },
            (_, i) => {
                if (i % spacing !== 0) {
                    return 0;
                }

                return i < easierSections * spacing ? 0.7 : 1;
            },
        );

        expect(build(strains).map((s) => s.firstObjectIndex)).toEqual(
            Array.from(
                { length: maxSections },
                (_, i) => (easierSections + i) * spacing,
            ),
        );
    });
});
