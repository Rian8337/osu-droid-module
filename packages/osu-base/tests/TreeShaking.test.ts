import { join } from "node:path";
import { rolldown, type Plugin } from "rolldown";
import { describe, expect, test } from "vitest";

const sourceEntry = join(process.cwd(), "src", "index.ts");
const libraryId = "\0osu-base";
const appId = "\0app";

/**
 * Serves in-memory modules to Rolldown.
 *
 * @param modules The code of each module, by ID.
 * @returns The plugin.
 */
function virtualModules(modules: Record<string, string>): Plugin {
    return {
        name: "virtual-modules",
        resolveId: (id) => (id in modules ? id : null),
        load: (id) => modules[id] ?? null,
    };
}

/**
 * Builds osu-base's source into a single ESM module, like the published `dist/index.mjs`.
 *
 * Bundling the source directly would not match what apps get: across modules, Rolldown does not apply `pure`'s
 * `@__NO_SIDE_EFFECTS__` mark to calls from modules in an import cycle, which most of osu-base is. In the single
 * module that tsdown publishes, `pure` and its callers share a module, so the mark applies.
 */
const library = (async () => {
    const build = await rolldown({
        input: sourceEntry,
        platform: "node",
        logLevel: "silent",
    });

    try {
        const { output } = await build.generate({ format: "esm" });

        return output[0].code;
    } finally {
        await build.close();
    }
})();

/**
 * Bundles the built library for the browser the way an app's bundler would, importing only the given exports.
 *
 * @param imports The exports to import, comma-separated.
 * @returns The bundled code.
 */
async function bundle(imports: string): Promise<string> {
    const build = await rolldown({
        input: appId,
        platform: "browser",
        logLevel: "silent",
        plugins: [
            virtualModules({
                [appId]: `import { ${imports} } from "${libraryId}";\nconsole.log(${imports});\n`,
                [libraryId]: await library,
            }),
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
// happens when a static field initializer runs code that is not wrapped in `pure`.
describe("Test tree shaking", () => {
    test("Bundles the mod list when it is used", async () => {
        // Makes sure that the checks below can see the mod list at all.
        expect(await bundle("ModUtil")).toContain("allMods");
    });

    test("Bundles the legacy mod tables when they are used", async () => {
        // Makes sure that the checks below can see `DroidLegacyModConverter`'s tables at all.
        const code = await bundle("DroidLegacyModConverter");

        expect(code).toContain("legacyStorableMods");
        expect(code).toContain("gameModMap");
    });

    test.each(["MathUtils", "Vector2", "Accuracy", "StoryboardDecoder"])(
        "Leaves the mod list out when only %s is imported",
        async (imports) => {
            const code = await bundle(imports);

            expect(code).not.toContain("allMods");
            expect(code).not.toContain("legacyStorableMods");
            expect(code).not.toContain("gameModMap");
        },
    );
});
