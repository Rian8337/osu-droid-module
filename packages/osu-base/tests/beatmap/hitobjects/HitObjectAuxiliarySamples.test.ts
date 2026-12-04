import { describe, expect, test } from "vitest";
import {
    BankHitSampleInfo,
    BeatmapDecoder,
    FileHitSampleInfo,
    Modes,
    SampleBank,
    SequenceHitSampleInfo,
    type Slider,
    type Spinner,
    TimedHitSampleInfo,
} from "../../../src";

const decodeObject = (
    hitObject: string,
    extraTimingPoints: string[] = [],
): Spinner | Slider => {
    const text = [
        "osu file format v14",
        "",
        "[General]",
        "Mode: 0",
        "",
        "[Difficulty]",
        "HPDrainRate:5",
        "CircleSize:4",
        "OverallDifficulty:5",
        "ApproachRate:9",
        "SliderMultiplier:1",
        "SliderTickRate:1",
        "",
        "[TimingPoints]",
        "0,500,4,2,0,100,1,0",
        ...extraTimingPoints,
        "",
        "[HitObjects]",
        hitObject,
    ].join("\n");

    const beatmap = new BeatmapDecoder().decode(
        text,
        Modes.Droid,
        false,
    ).result;

    return beatmap.hitObjects.objects[0] as Spinner | Slider;
};

describe("Test getAuxiliarySequence", () => {
    test("Find a spinner's sequences by name", () => {
        const spinner = decodeObject("256,192,1000,8,0,4000");

        for (const name of ["spinnerspin", "spinnerbonus"]) {
            const sample =
                spinner.getAuxiliarySequence(name)?.samples[0].sample;

            expect(sample).toBeInstanceOf(BankHitSampleInfo);
            expect((sample as BankHitSampleInfo).name).toBe(name);
        }
    });

    test("Find a slider's sequences by name", () => {
        const slider = decodeObject("256,192,1000,2,0,L|356:192,1,100");

        for (const name of ["sliderslide", "sliderwhistle"]) {
            const sequence = slider.getAuxiliarySequence(name);

            // The whistle loop only exists when the slider has a whistle.
            if (name === "sliderslide") {
                expect(sequence).not.toBeNull();
            } else {
                expect(sequence).toBeNull();
            }
        }

        const whistleSlider = decodeObject("256,192,1000,2,2,L|356:192,1,100");

        expect(
            whistleSlider.getAuxiliarySequence("sliderwhistle"),
        ).not.toBeNull();
    });

    test("Return null for a name the object has no sequence for", () => {
        const spinner = decodeObject("256,192,1000,8,0,4000");

        expect(spinner.getAuxiliarySequence("sliderslide")).toBeNull();
        expect(spinner.getAuxiliarySequence("")).toBeNull();
    });

    test("Return the first sequence with a name", () => {
        const spinner = decodeObject("256,192,1000,8,0,4000");
        const [first] = spinner.auxiliarySamples;

        spinner.auxiliarySamples.push(first);

        expect(
            spinner.getAuxiliarySequence(
                (first.samples[0].sample as BankHitSampleInfo).name,
            ),
        ).toBe(first);
    });

    test("Skip a sequence that is empty or does not start with a bank sample", () => {
        const spinner = decodeObject("256,192,1000,8,0,4000");
        const sequences = spinner.auxiliarySamples.splice(0);

        spinner.auxiliarySamples.push(
            new SequenceHitSampleInfo([]),
            new SequenceHitSampleInfo([
                new TimedHitSampleInfo(
                    1000,
                    new FileHitSampleInfo("spinnerspin.wav", 100),
                ),
            ]),
            ...sequences,
        );

        expect(spinner.getAuxiliarySequence("spinnerspin")).not.toBeNull();
    });

    test("Follow sample control points inside a spinner", () => {
        const spinner = decodeObject("256,192,1000,8,0,4000", [
            "2000,-100,4,3,1,40,0,0",
        ]);

        for (const name of ["spinnerspin", "spinnerbonus"]) {
            const sequence = spinner.getAuxiliarySequence(name);

            expect(sequence).not.toBeNull();

            const late = sequence?.playingSampleAt(3000)
                ?.sample as BankHitSampleInfo;
            const early = sequence?.playingSampleAt(1500)
                ?.sample as BankHitSampleInfo;

            expect(late.bank).toBe(SampleBank.Drum);
            expect(late.customSampleBank).toBe(1);
            expect(late.volume).toBe(40);
            expect(early.bank).toBe(SampleBank.Soft);
            expect(early.volume).toBe(100);
        }
    });
});
