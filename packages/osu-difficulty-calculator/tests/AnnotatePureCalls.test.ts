import { rolldown } from "rolldown";
import { describe, expect, test } from "vitest";
import { annotatePureCalls } from "../../../tools/annotatePureCalls.mts";

const entryId = "\0entry.ts";

/**
 * Builds a module the way this package is built: with osu-base external and the plugin applied.
 *
 * @param source The module's TypeScript source.
 * @returns The built code.
 */
async function build(source: string): Promise<string> {
    const bundle = await rolldown({
        input: entryId,
        external: ["@rian8337/osu-base"],
        logLevel: "silent",
        plugins: [
            {
                name: "entry",
                resolveId: (id) => (id === entryId ? id : null),
                load: (id) => (id === entryId ? source : null),
            },
            annotatePureCalls(),
        ],
    });

    try {
        const { output } = await bundle.generate({
            format: "esm",
            sourcemap: true,
        });

        return output[0].code;
    } finally {
        await bundle.close();
    }
}

const count = (code: string, text: string) => code.split(text).length - 1;

describe("Test annotatePureCalls", () => {
    test("Annotates calls to osu-base's pure", async () => {
        const code = await build(`
            import { pure, Vector2 } from "@rian8337/osu-base";
            export class A {
                // Non-ASCII text before the calls (é, ×) must not shift where the comment goes.
                static readonly a = pure(() => new Vector2(1, 2));
                static readonly b: number = pure(() => A.a.length);
            }
        `);

        expect(count(code, "/* @__PURE__ */ pure(")).toBe(2);
    });

    test("Annotates calls to an aliased import", async () => {
        const code = await build(`
            import { pure as p } from "@rian8337/osu-base";
            export const a = p(() => [1]);
        `);

        // Rolldown may rename the import back to `pure` in its output.
        expect(count(code, "@__PURE__")).toBe(1);
    });

    test("Does not annotate a call twice", async () => {
        const code = await build(`
            import { pure } from "@rian8337/osu-base";
            export const a = /* @__PURE__ */ pure(() => [1]);
        `);

        expect(count(code, "@__PURE__")).toBe(1);
    });

    test("Leaves other functions named pure alone", async () => {
        const code = await build(`
            function pure<T>(factory: () => T): T {
                return factory();
            }
            export const a = pure(() => [1]);
        `);

        expect(code).not.toContain("@__PURE__");
    });
});
