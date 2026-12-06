import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/tests/**/*.test.ts"],
    clearMocks: true,
    restoreMocks: true,
    // Integration suites share a single disposable MongoDB database and drop
    // it in beforeAll/afterAll; serialize files so they cannot interfere.
    fileParallelism: false,
  },
});
