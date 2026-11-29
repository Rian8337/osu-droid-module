// @ts-check

/**
 * Installs TypeScript 6 for TypeDoc while the repository uses TypeScript 7.
 *
 * TypeDoc reads the code through TypeScript's JavaScript API, which TypeScript 7 does not provide
 * (https://github.com/TypeStrong/typedoc/issues/3098). Overrides and `packageExtensions` cannot replace a peer
 * dependency, so this turns TypeDoc's `typescript` peer dependency into a dependency on the TypeScript 6 package.
 *
 * Remove this file once TypeDoc supports TypeScript 7.
 */
module.exports = {
    hooks: {
        /**
         * @param {{ name?: string, dependencies?: Record<string, string>, peerDependencies?: Record<string, string> }} pkg
         */
        readPackage(pkg) {
            if (pkg.name === "typedoc") {
                delete pkg.peerDependencies?.typescript;

                pkg.dependencies = {
                    ...pkg.dependencies,
                    typescript: "npm:@typescript/typescript6@6.0.2",
                };
            }

            return pkg;
        },
    },
};
