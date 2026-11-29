import { RolldownMagicString, type Plugin } from "rolldown";
import { parseAst } from "rolldown/parseAst";

/**
 * The package that exports `pure`.
 */
const pureSource = "@rian8337/osu-base";

/**
 * A `@__PURE__` or `#__PURE__` block comment at the end of the text before a call.
 */
const precedingPureAnnotation = /\/\*\s*[#@]__PURE__\s*\*\/\s*$/;

interface Node {
    readonly type: string;
    readonly start: number;
}

function isNode(value: unknown): value is Node {
    return (
        typeof value === "object" &&
        value !== null &&
        typeof (value as { type?: unknown }).type === "string" &&
        typeof (value as { start?: unknown }).start === "number"
    );
}

/**
 * Calls `visit` for `node` and every node below it.
 */
function walk(node: Node, visit: (node: Node) => void): void {
    visit(node);

    for (const value of Object.values(node)) {
        for (const child of Array.isArray(value)
            ? (value as unknown[])
            : [value]) {
            if (isNode(child)) {
                walk(child, visit);
            }
        }
    }
}

/**
 * Gets the local names that a module imports osu-base's `pure` function under.
 */
function pureLocalNames(program: ReturnType<typeof parseAst>): Set<string> {
    const names = new Set<string>();

    for (const statement of program.body) {
        if (
            statement.type !== "ImportDeclaration" ||
            statement.source.value !== pureSource ||
            statement.importKind === "type"
        ) {
            continue;
        }

        for (const specifier of statement.specifiers) {
            if (
                specifier.type === "ImportSpecifier" &&
                specifier.importKind !== "type" &&
                (specifier.imported.type === "Identifier"
                    ? specifier.imported.name
                    : specifier.imported.value) === "pure"
            ) {
                names.add(specifier.local.name);
            }
        }
    }

    return names;
}

/**
 * Writes a `@__PURE__` block comment before every call to osu-base's `pure` function.
 *
 * `pure`'s declaration is marked `@__NO_SIDE_EFFECTS__`, but a package that imports it builds with osu-base external,
 * so Rolldown never sees that mark and leaves the calls bare. An app's bundler then has to follow the import into
 * osu-base to learn that the calls can be dropped, which Rolldown and Rollup do, but esbuild and webpack do not. A
 * `@__PURE__` comment on the call itself works in all of them.
 */
export function annotatePureCalls(): Plugin {
    return {
        name: "annotate-pure-calls",
        transform: {
            filter: { id: /(?<!\.d)\.[cm]?ts$/, code: "pure" },
            handler(code, id) {
                const program = parseAst(code, { lang: "ts" }, id);
                const names = pureLocalNames(program);

                if (names.size === 0) {
                    return null;
                }

                const magicString = new RolldownMagicString(code);

                walk(program, (node) => {
                    if (node.type !== "CallExpression") {
                        return;
                    }

                    const { callee } = node as Node & {
                        callee: Node & { name?: string };
                    };

                    if (
                        callee.type === "Identifier" &&
                        callee.name !== undefined &&
                        names.has(callee.name) &&
                        !precedingPureAnnotation.test(code.slice(0, node.start))
                    ) {
                        magicString.prependLeft(node.start, "/* @__PURE__ */ ");
                    }
                });

                return magicString.hasChanged()
                    ? {
                          code: magicString.toString(),
                          map: magicString.generateMap({ hires: true }),
                      }
                    : null;
            },
        },
    };
}
