import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { clasificarRuta, paginaPermitida, SESION, V1 } from "@/lib/permisos/superficies";
import { permiteRutaSesion, permiteRutaV1 } from "@/server/permisos/guardas";
import { envioMinimo, permiteCambiarArticulo } from "@/server/permisos/datos";
import type { Efectivos } from "@/server/permisos/efectivos";
import { PERMISOS, type Permiso } from "@/lib/permisos/catalogo";
import { PERMISO_EVENTO } from "@/server/events/sesion";

function actor(...permitidos: Permiso[]) {
  return { efectivos: { perfil: "personalizado", rolBase: "member", permitidos } as Efectivos };
}

function rutas(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const archivo = join(dir, e.name);
    return e.isDirectory() ? rutas(archivo) : e.name === "route.ts" ? [archivo] : [];
  });
}

// `export const|function|async function X` y también `export { X }` o `export { a as X }`.
const METODO = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/;
function exportados(fuente: string): string[] {
  const directos = [...fuente.matchAll(/\bexport\s+(?:const|let|(?:async\s+)?function)\s+(\w+)/g)].map((m) => m[1]!);
  const agrupados = [...fuente.matchAll(/\bexport\s*\{([^}]*)\}/g)].flatMap((m) =>
    m[1]!.split(",").map((x) => x.trim().split(/\s+as\s+/).at(-1)!));
  return [...directos, ...agrupados].filter((n) => METODO.test(n));
}
const superficieSeparada = /^(?:auth\/|bot\/|branding\/|dev\/|events\/|health\/|oauth\/|webhooks\/|v1\/(?:openapi\.json|mcp)\/)/;

describe("098 — matriz y DTO", () => {
  it("clasifica todos los métodos de negocio de sesión y v1, sin reglas huérfanas", () => {
    const fichas = new Set<string>();
    for (const ruta of rutas("src/app/api")) {
      const relativa = relative("src/app/api", ruta);
      for (const metodo of exportados(readFileSync(ruta, "utf8"))) {
        if (superficieSeparada.test(relativa) || (relativa === "settings/branding/route.ts" && metodo === "GET")) continue;
        const patron = relativa.replace(/\/route.ts$/, "").replace(/\[(\w+)\]/g, ":$1");
        const tabla = patron.startsWith("v1/") ? V1 : SESION;
        expect(tabla[patron]?.[metodo], `${metodo} ${patron}`).toBeDefined();
        fichas.add(`${metodo} ${patron}`);
      }
    }
    expect(fichas.size).toBeGreaterThan(150);
    expect([...Object.entries({ ...SESION, ...V1 }).flatMap(([ruta, m]) =>
      Object.keys(m).map((metodo) => `${metodo} ${ruta}`))].sort())
      .toEqual([...fichas, "POST v1/mcp"].sort());
  });

  it("Bodega no lee pedidos, conversaciones, fotos de chats, ni saldos por v1", () => {
    const bodega = actor("envios.operar", "inventario.ver", "inventario.existencias");
    expect(permiteRutaSesion(bodega, "/api/orders/shipments", "PATCH")).toBe(true);
    for (const ruta of ["/api/orders", "/api/orders/ord_a", "/api/orders/pending-balances", "/api/conversations", "/api/contacts"]) {
      expect(permiteRutaSesion(bodega, ruta, "GET"), ruta).toBe(false);
    }
    expect(permiteRutaV1(bodega, "/api/v1/conversations/cv_demo/messages", "POST")).toBe(false);
    expect(paginaPermitida("/orders", bodega.efectivos.permitidos)).toBe(true);
    expect(paginaPermitida("/promotions", bodega.efectivos.permitidos)).toBe(false);
    expect(paginaPermitida("/inbox", bodega.efectivos.permitidos)).toBe(false);
    expect(PERMISO_EVENTO["message.new"]).toBe("conversaciones.ver");
    expect(PERMISO_EVENTO["lab.run"]).toBe("agente.configurar");
  });

  it("140 — /promotions exige promociones.aplicar", () => {
    expect(paginaPermitida("/promotions", actor("pedidos.ver", "promociones.aplicar").efectivos.permitidos)).toBe(true);
    expect(paginaPermitida("/promotions", actor("pedidos.ver").efectivos.permitidos)).toBe(false);
    expect(paginaPermitida("/promotions", actor("promociones.aplicar").efectivos.permitidos)).toBe(true);
    expect(paginaPermitida("/promotions")).toBe(true);
  });

  it("aplica todo-o-nada a campos mezclados y deniega alias codificados", () => {
    expect(permiteCambiarArticulo(actor("inventario.precios"), { taxRateBps: null })).toBe(true);
    expect(permiteCambiarArticulo(actor("inventario.precios"), { priceMinor: 20, active: false })).toBe(false);
    expect(permiteCambiarArticulo(actor("inventario.catalogo"), { priceMinor: 20 })).toBe(false);
    expect(clasificarRuta(SESION, "/api/orders/shipments", "GET")).toBe("envios.operar");
    expect(clasificarRuta(SESION, "/api/orders/%73hipments", "GET")).toBeUndefined();
  });

  it("rechaza rutas con alias codificados incluso con todos los permisos", () => {
    const todo = actor(...PERMISOS);
    for (const ruta of ["/api/orders/mal%20id", "/api/orders/%70ending-balances", "/api/%61gent/profile"]) {
      expect(permiteRutaSesion(todo, ruta, "GET"), ruta).toBe(false);
      expect(permiteRutaSesion(todo, ruta, "PATCH"), ruta).toBe(false);
    }
  });

  it("proyecta envíos sin cobro, id de contacto ni campos añadidos al DTO original", () => {
    const original = {
      id: "ord_demo123", contactId: "ct_demo", contactName: "Destinatario sintético", contactPhone: null,
      status: "confirmado", deliveryType: "domicilio", deliveryAddress: "Destino de prueba",
      deliveryDate: null, shipDate: null, shipmentState: "pendiente", currency: "USD",
      totalMinor: 2345, cobro: { saldoMinor: 2345 }, nota: "No debe viajar",
    } as unknown as Parameters<typeof envioMinimo>[0];
    const minimo = envioMinimo(original, [{ sku: "DEMO", name: "Muestra", unit: "pz", quantity: 2 }]);
    expect(minimo.articulos).toEqual([{ sku: "DEMO", name: "Muestra", unit: "pz", quantity: 2 }]);
    expect(minimo).not.toHaveProperty("totalMinor");
    expect(minimo).not.toHaveProperty("cobro");
    expect(minimo).not.toHaveProperty("contactId");
    expect(minimo).not.toHaveProperty("nota");
  });
});
