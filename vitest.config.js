import path from "node:path";
import { defineConfig } from "vitest/config";

const alias = { "@shared": path.resolve(import.meta.dirname, "shared") };

export default defineConfig({
  test: {
    projects: [
      { test: { name: "server", include: ["server/test/**/*.test.js"], environment: "node" } },
      {
        resolve: { alias },
        test: { name: "client", include: ["client/test/**/*.test.jsx"], environment: "jsdom" },
      },
    ],
  },
});
