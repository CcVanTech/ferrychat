import { defineConfig } from "vitest/config";
import base from "../../vitest.config";

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: ["tests/postgres/**/*.test.ts"],
    // El seed reinserta teléfonos de demo: no correr dos archivos que los usen a la vez.
    fileParallelism: false,
    testTimeout: 15_000,
  },
});
