import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
    test: {
        environment: "node",
        include: ["native/src-tauri/recursos/__tests__/**/*.test.ts"],
        exclude: ["node_modules", ".next", "dist"],
        globals: false,
        setupFiles: ["./vitest.setup-dom.ts"],
        testTimeout: 20_000,
        hookTimeout: 30_000,
        env: {
            NODE_ENV: "test",
            TZ: "UTC",
        },
    },
    resolve: {
        alias: {
            "@": path.resolve(__dirname, "./src"),
            "qrcode": path.resolve(__dirname, "./src/__mocks__/qrcode.ts"),
        },
    },
    esbuild: {
        jsx: "automatic",
    },
});