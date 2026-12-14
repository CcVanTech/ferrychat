import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("paginación aditiva de pedidos", () => {
  const route = readFileSync("src/app/api/orders/route.ts", "utf8");
  it("valida parámetros estrictos con límite 200 por defecto y máximo 500", () => {
    expect(route).toContain("limit: z.coerce.number().int().min(1).max(500).default(200)");
    expect(route).toContain("}).strict()");
  });
  it("ordena por fecha e id y expone nextCursor", () => {
    expect(route).toContain(".orderBy(desc(schema.customerOrder.createdAt), desc(schema.customerOrder.id))");
    expect(route).toContain("nextCursor");
  });
});
