import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "shared",
    pool: "threads",
    include: ["src/**/*.test.{ts,tsx}"],
    exclude: ["*/**/node_modules/*", "*/**/dist/*"],
  },
});
