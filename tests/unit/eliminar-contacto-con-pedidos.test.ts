import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const raiz = path.resolve(__dirname, "../..");
const leer = (rel: string) => readFileSync(path.join(raiz, rel), "utf8");

describe("eliminar contacto con pedidos (guardarraíl)", () => {
  const eliminar = leer("src/server/inbox/eliminar.ts");
  const ruta = leer("src/app/api/conversations/[id]/route.ts");

  it("el resultado declara el motivo con el número de pedidos", () => {
    expect(eliminar).toContain(
      'motivo: "contacto_con_pedidos"; pedidos: number'
    );
  });

  it("comprueba los pedidos con scoped() antes de borrar al contacto", () => {
    const comprobacion = eliminar.indexOf("schema.customerOrder.contactId");
    const borrado = eliminar.indexOf(".delete(schema.contact)");
    expect(comprobacion).toBeGreaterThan(-1);
    expect(comprobacion).toBeLessThan(borrado);
    expect(eliminar).toContain("schema.customerOrder.organizationId");
  });

  it("captura 23503 como red de seguridad ante una carrera", () => {
    expect(eliminar).toContain('"23503"');
  });

  it("la ruta lo mapea a 409 contacto_con_pedidos y conserva los códigos previos", () => {
    expect(ruta).toMatch(/409,\s*"contacto_con_pedidos"/);
    expect(ruta).toMatch(/409,\s*"cita_pendiente"/);
    expect(ruta).toContain('404, "not_found"');
  });
});
