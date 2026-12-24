import { describe, expect, it } from "vitest";
import { canConfigure } from "@/lib/auth/roles";
import { permite } from "@/server/permisos/politica";

function actor(permitidos: string[] | null, role: string) {
  return {
    role,
    efectivos: permitidos === null ? null : ({ permitidos } as never),
  };
}

describe("117 — permisos efectivos de promociones, no solo canConfigure", () => {
  it("lectura/edición usan el catálogo efectivo: un no-admin con permiso pasa y un admin sin permiso no", () => {
    const vendedorConGestion = actor(["promociones.gestionar"], "member");
    const adminSinGestion = actor(["pedidos.ver"], "admin");
    expect(permite(vendedorConGestion, "promociones.gestionar", canConfigure(vendedorConGestion.role))).toBe(true);
    expect(permite(vendedorConGestion, "promociones.aplicar", canConfigure(vendedorConGestion.role))).toBe(false);
    expect(permite(adminSinGestion, "promociones.gestionar", canConfigure(adminSinGestion.role))).toBe(false);
    const lector = actor(["promociones.aplicar"], "member");
    expect(permite(lector, "promociones.aplicar", true)).toBe(true);
    expect(permite(lector, "promociones.gestionar", canConfigure(lector.role))).toBe(false);
  });

  it("sin política efectiva conserva el legado: solo owner/admin administran; cualquier miembro lee", () => {
    expect(permite(actor(null, "member"), "promociones.gestionar", canConfigure("member"))).toBe(false);
    expect(permite(actor(null, "admin"), "promociones.gestionar", canConfigure("admin"))).toBe(true);
    expect(permite(actor(null, "owner"), "promociones.gestionar", canConfigure("owner"))).toBe(true);
    expect(permite(actor(null, "member"), "promociones.aplicar", true)).toBe(true);
  });
});
