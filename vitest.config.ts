import { defineConfig } from "vitest/config";
import path from "node:path";

// En local se limita el paralelismo (4 por defecto) para no saturar el equipo
// cuando coinciden varios worktrees; en CI corre sin límite. Se cambia con
// VITEST_MAX_WORKERS.
const maxWorkersLocal = Number.parseInt(process.env.VITEST_MAX_WORKERS ?? "", 10);
const maxWorkers = process.env.CI
  ? undefined
  : Number.isInteger(maxWorkersLocal) && maxWorkersLocal > 0
    ? maxWorkersLocal
    : 4;

export default defineConfig({
  // El tsconfig dice `jsx: "preserve"` porque de JSX se encarga Next. Vitest
  // no es Next: sin esto compila el JSX al runtime clásico (`React.
  // createElement` sin importar React) y un componente no se puede dibujar
  // en una prueba (ver tests/unit/switch.test.ts).
  esbuild: { jsx: "automatic" },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
    ...(maxWorkers ? { minWorkers: 1, maxWorkers } : {}),
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
    },
  },
});
