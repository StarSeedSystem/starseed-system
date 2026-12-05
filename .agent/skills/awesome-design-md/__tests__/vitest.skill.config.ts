import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    environment: "node",
    include: [".agent/skills/awesome-design-md/__tests__/**/*.{test,spec}.ts"],
    globals: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
    env: {
      NODE_ENV: "test",
      TZ: "UTC",
    },
  },
})