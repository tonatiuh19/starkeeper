import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

const alias = {
  "@": path.resolve(__dirname, "client"),
  "@shared": path.resolve(__dirname, "shared"),
};

export default defineConfig({
  plugins: [react()],
  resolve: { alias },
  test: {
    env: { VITEST: "true" },
    projects: [
      {
        plugins: [react()],
        resolve: { alias },
        test: {
          name: "unit",
          include: ["api/**/*.test.ts", "client/**/*.spec.ts"],
          exclude: ["api/**/*.integration.test.ts"],
          environment: "node",
          env: { VITEST: "true" },
        },
      },
      {
        plugins: [react()],
        resolve: { alias },
        test: {
          // Real TiDB: writes sktest-* fixtures, purged afterwards.
          name: "integration",
          include: ["api/**/*.integration.test.ts"],
          environment: "node",
          env: { VITEST: "true" },
          testTimeout: 45_000,
          hookTimeout: 90_000,
          fileParallelism: false,
          maxWorkers: 1,
        },
      },
      {
        plugins: [react()],
        resolve: { alias },
        test: {
          name: "ui",
          include: ["client/**/*.spec.tsx"],
          environment: "jsdom",
          setupFiles: ["client/test/setup.ts"],
          env: { VITEST: "true" },
        },
      },
    ],
  },
});
