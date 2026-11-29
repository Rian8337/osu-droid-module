import { describe, expect, test, vi } from "vitest";
import { pure } from "../../src";

describe("Test pure", () => {
    test("Returns the value of the factory", () => {
        const value = { a: 1 };

        expect(pure(() => value)).toBe(value);
    });

    test("Calls the factory once, immediately", () => {
        const factory = vi.fn(() => 42);

        pure(factory);

        expect(factory).toHaveBeenCalledTimes(1);
    });
});
