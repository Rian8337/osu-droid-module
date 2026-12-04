import { describe, expect, test } from "vitest";
import {
    BankHitSampleInfo,
    SampleBank,
    SequenceHitSampleInfo,
    TimedHitSampleInfo,
} from "../../../src";

const createSequence = (...times: number[]): SequenceHitSampleInfo =>
    new SequenceHitSampleInfo(
        times.map(
            (time) =>
                new TimedHitSampleInfo(
                    time,
                    new BankHitSampleInfo(
                        "spinnerspin",
                        SampleBank.Soft,
                        0,
                        70,
                    ),
                ),
        ),
    );

describe("Test getPlayingSampleAt", () => {
    test("Return the first sample before the time of any sample", () => {
        const sequence = createSequence(1000, 2000);

        expect(sequence.playingSampleAt(500)).toBe(sequence.samples[0]);
        expect(sequence.playingSampleAt(-1000)).toBe(sequence.samples[0]);
    });

    test("Return the latest sample at or before the time", () => {
        const sequence = createSequence(1000, 2000, 3000);

        expect(sequence.playingSampleAt(1000)).toBe(sequence.samples[0]);
        expect(sequence.playingSampleAt(1999)).toBe(sequence.samples[0]);
        expect(sequence.playingSampleAt(2000)).toBe(sequence.samples[1]);
        expect(sequence.playingSampleAt(2999)).toBe(sequence.samples[1]);
        expect(sequence.playingSampleAt(3000)).toBe(sequence.samples[2]);
        expect(sequence.playingSampleAt(9000)).toBe(sequence.samples[2]);
    });

    test("Return the latest of samples that share a time", () => {
        const sequence = createSequence(1000, 2000, 2000, 2000, 3000);

        expect(sequence.playingSampleAt(2000)).toBe(sequence.samples[3]);
        expect(sequence.playingSampleAt(2500)).toBe(sequence.samples[3]);
    });

    test("Return the only sample of a sequence at any time", () => {
        const sequence = createSequence(1000);

        expect(sequence.playingSampleAt(0)).toBe(sequence.samples[0]);
        expect(sequence.playingSampleAt(1000)).toBe(sequence.samples[0]);
        expect(sequence.playingSampleAt(5000)).toBe(sequence.samples[0]);
    });

    test("Return null for an empty sequence", () => {
        expect(createSequence().playingSampleAt(1000)).toBeNull();
    });

    test("Differ from sampleAt only before the first sample and on ties", () => {
        const sequence = createSequence(1000, 2000);

        expect(sequence.sampleAt(500)).toBeNull();
        expect(sequence.playingSampleAt(500)).toBe(sequence.samples[0]);

        for (const time of [1000, 1500, 2000, 4000]) {
            expect(sequence.playingSampleAt(time)).toBe(
                sequence.sampleAt(time),
            );
        }
    });

    test("Agree with a linear scan on a long sequence", () => {
        const times = Array.from({ length: 200 }, (_, i) => 100 + 37 * i);
        const sequence = createSequence(...times);

        for (let time = 0; time < 8000; time += 13) {
            const expected = sequence.samples.reduce(
                (result, sample) => (sample.time <= time ? sample : result),
                sequence.samples[0],
            );

            expect(sequence.playingSampleAt(time)).toBe(expected);
        }
    });
});
