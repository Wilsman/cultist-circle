import { defineConfig } from "vitest/config";
import { availableParallelism } from "node:os";
import path from "path";
import JSON5 from "json5";

const json5Plugin = () => ({
  name: "json5",
  transform(code: string, id: string) {
    if (!id.endsWith(".json5")) return null;
    const parsed = JSON5.parse(code);
    return {
      code: `export default ${JSON.stringify(parsed)};`,
      map: null,
    };
  },
});

export default defineConfig({
  plugins: [json5Plugin()],
  test: {
    globals: true,
    css: false,
    // Starting jsdom costs far more than most tests, so only .tsx files get it.
    // A .ts file that needs it says so: `// @vitest-environment jsdom`.
    projects: [
      {
        extends: true,
        test: {
          name: "logic",
          environment: "node",
          include: ["tests/**/*.test.ts"],
          setupFiles: ["./tests/setup.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "ui",
          environment: "jsdom",
          include: ["tests/**/*.test.tsx"],
          setupFiles: ["./tests/setup.ts", "./tests/setup-ui.ts"],
        },
      },
    ],
    restoreMocks: true,
    clearMocks: true,
    mockReset: true,
    // Half the CPU threads: about as fast as using all, and leaves the PC usable.
    maxWorkers: Math.max(1, Math.floor(availableParallelism() / 2)),
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./"),
    },
  },
});
