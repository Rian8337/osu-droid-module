import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        maxWorkers: "25%",
        silent: "passed-only",
    },
});
