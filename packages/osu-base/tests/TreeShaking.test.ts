import { join } from "node:path";
import { rolldown } from "rolldown";
import { describe, expect, test } from "vitest";

const sourceEntry = join(process.cwd(), "src", "index.ts");
const virtualEntry = "\0tree-shaking-entry";

/**
 * Bundles osu-base's source for the browser the way an app's bundler would, importing only the given exports.
 *
 * @param imports The exports to import, comma-separated.
 * @returns The bundled code.
 */
async function bundle(imports: string): Promise<string> {
    const build = await rolldown({
        input: virtualEntry,
        platform: "browser",
        logLevel: "silent",
        plugins: [
            {
                name: "tree-shaking-entry",
                resolveId: (id) => (id === virtualEntry ? id : null),
                load: (id) =>
                    id === virtualEntry
                        ? `import { ${imports} } from ${JSON.stringify(sourceEntry)};\nconsole.log(${imports});\n`
                        : null,
            },
        ],
    });

    try {
        const { output } = await build.generate({ format: "esm" });

        return output[0].code;
    } finally {
        await build.close();
    }
}

// `ModUtil.allMods` references every mod, so it appearing in a bundle means the whole mod system came along. That
// happens when a static field initializer runs code that is not marked `/* @__PURE__ */`.
describe("Test tree shaking", () => {
    test("Bundles the mod list when it is used", async () => {
        // Makes sure that the checks below can see the mod list at all.
        expect(await bundle("ModUtil")).toContain("allMods");
    });

    test.each(["MathUtils", "Vector2", "Accuracy", "StoryboardDecoder"])(
        "Leaves the mod list out when only %s is imported",
        async (imports) => {
            expect(await bundle(imports)).not.toContain("allMods");
        },
    );
});
