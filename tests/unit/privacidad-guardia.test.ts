import { describe, expect, it } from "vitest";
import { puedeUsarPrivacidad } from "@/server/privacidad/guardia";
import { armarExportacionContacto } from "@/server/privacidad/datos";
import type { Efectivos } from "@/server/permisos/efectivos";
import { schema } from "@/lib/db";

function efectos(parcial: Partial<Efectivos>): Efectivos {
  return {
    organizationId: "org_1",
    userId: "u_1",
    miembroId: "mem_1",
    membresiaVigenteId: "mem_1",
    rolBase: "member",
    perfil: "vendedor",
    modulos: { pedidos: true, agenda: true, api: true },
    credencial: null,
    permitidos: [],
    detalle: [],
    ...parcial,
  };
}

describe("118 — guardia compartida de privacidad", () => {
  it("sin política aplicada solo pasa owner/admin base", () => {
    expect(puedeUsarPrivacidad({ role: "owner" })).toBe(true);
    expect(puedeUsarPrivacidad({ role: "admin" })).toBe(true);
    expect(puedeUsarPrivacidad({ role: "member" })).toBe(false);
    expect(puedeUsarPrivacidad({ role: "admin,owner" })).toBe(false);
    expect(puedeUsarPrivacidad({ role: "" })).toBe(false);
  });

  it("con política aplicada pasa propietario o perfil comercial admin", () => {
    expect(puedeUsarPrivacidad({ role: "owner", efectivos: efectos({ rolBase: "owner", perfil: "propietario" }) })).toBe(true);
    expect(puedeUsarPrivacidad({ role: "member", efectivos: efectos({ rolBase: "member", perfil: "admin" }) })).toBe(true);
    expect(puedeUsarPrivacidad({ role: "admin", efectivos: efectos({ rolBase: "admin", perfil: "admin" }) })).toBe(true);
  });

  it("no concede por perfil personalizado, excepción, permisos amplios ni nombre", () => {
    expect(puedeUsarPrivacidad({
      role: "admin",
      efectivos: efectos({ rolBase: "admin", perfil: "personalizado", permitidos: ["datos.exportar", "conversaciones.eliminar", "contactos.editar"] }),
    })).toBe(false);
    expect(puedeUsarPrivacidad({
      role: "owner",
      efectivos: efectos({ rolBase: "owner", perfil: "personalizado", permitidos: ["datos.exportar"] }),
    })).toBe(false);
    expect(puedeUsarPrivacidad({ role: "member", efectivos: efectos({ perfil: "vendedor" }) })).toBe(false);
    expect(puedeUsarPrivacidad({ role: "member", efectivos: efectos({ perfil: "bodega" }) })).toBe(false);
    expect(puedeUsarPrivacidad({ role: "member", efectivos: efectos({ perfil: "supervisor" }) })).toBe(false);
    expect(puedeUsarPrivacidad({ role: "owner", efectivos: efectos({ rolBase: "owner", perfil: "desconocido" }) })).toBe(false);
  });

  it("falla cerrado con membresía ambigua, sin asignar, ausente o credencial", () => {
    for (const perfil of ["sin_asignar", "desconocido", "sin_membresia"] as const) {
      expect(puedeUsarPrivacidad({ role: "owner", efectivos: efectos({ rolBase: "owner", perfil }) })).toBe(false);
    }
    expect(puedeUsarPrivacidad({
      role: "owner",
      efectivos: efectos({ rolBase: "owner", perfil: "propietario", credencial: { alcances: ["contacts.read", "contacts.update", "agent.update"] } }),
    })).toBe(false);
  });
});

describe("118 — exportación acotada sin volcar filas completas", () => {
  const now = new Date("2026-12-20T12:00:00Z");
  const contacto = {
    id: "ct_1", organizationId: "org_1", channel: "whatsapp", waIdentity: "5215500000000",
    origin: "whatsapp", phone: "5215500000000", nationalId: null, email: null, city: null, waUserId: "bsuid_1", name: "Persona Ficticia",
    nameSource: "manual", notes: "Nota propia del contacto", ficha: { interes: "pintura" },
    source: "anuncio", aiPaused: false, archivedAt: null, createdAt: now, updatedAt: now,
  } as typeof schema.contact.$inferSelect;
  const direccion = {
    id: "ad_1", organizationId: "org_1", contactId: "ct_1", label: "Casa",
    street: "Calle Ficticia 1", city: "Ciudad", sector: "Centro", reference: "Portón azul",
    isPrimary: true, createdAt: now, updatedAt: now,
  } as typeof schema.contactAddress.$inferSelect;
  const consentimiento = {
    id: "cons_1", organizationId: "org_1", contactId: "ct_1", finalidad: "promocional",
    estado: "retirado", ocurridoEn: now, origen: "whatsapp", nota: "Baja por chat",
    registradoPor: "u_empleado_sentinela", registradoEn: now, clave: "clave_idem_sentinela",
  } as typeof schema.contactConsentEvent.$inferSelect;
  const pedido = {
    id: "ord_AB12CD", organizationId: "org_1", conversationId: "cv_1", contactId: "ct_1",
    status: "entregado", deliveryAddress: "Calle Ficticia 1", deliveryType: "domicilio",
    note: "NOTA_INTERNA_SENTINELA", currency: "MXN", promoCode: "PROMO_SENTINELA",
    subtotalMinor: 1000, discountMinor: 100, taxMinor: 144, totalMinor: 1044,
    confirmedAt: now, deliveryDate: "2026-12-01", deliveryAddressId: "ad_1",
    shipDate: "2026-12-02", shipmentState: "pendiente", paymentFollowUpDate: null,
    collectionMode: "anticipado", collectionResponsibleMemberId: "mem_sentinela",
    createdAt: now, updatedAt: now,
  } as typeof schema.customerOrder.$inferSelect;
  const linea = {
    id: "orli_1", organizationId: "org_1", orderId: "ord_AB12CD", inventoryItemId: "sku_1",
    quantity: 2, sku: "ART-1", name: "Artículo ficticio", unit: "pieza",
    unitPriceMinor: 500, unitCostMinor: 99999, taxRateBps: 1600,
    lineSubtotalMinor: 1000, lineDiscountMinor: 100, lineTaxMinor: 144,
  } as typeof schema.customerOrderLine.$inferSelect;
  const pago = {
    id: "pay_1", organizationId: "org_1", orderId: "ord_AB12CD", amountMinor: 1044,
    method: "efectivo", reference: "REF_SENTINELA", paidAt: now,
    createdByUserId: "u_empleado_sentinela", voidedAt: null, voidedByUserId: null,
    voidReason: "MOTIVO_SENTINELA", idempotencyKey: "IDEM_SENTINELA", createdAt: now,
  } as typeof schema.orderPayment.$inferSelect;
  const devolucion = {
    id: "ref_1", organizationId: "org_1", orderId: "ord_AB12CD", amountMinor: 100,
    method: "efectivo", reference: "REF_DEV_SENTINELA", reason: "RAZON_SENTINELA", paidAt: now,
    actorUserId: "u_empleado_sentinela", idempotencyKey: "IDEM_DEV_SENTINELA",
    voidedAt: null, voidedByUserId: null, voidReason: "VOID_SENTINELA",
    voidIdempotencyKey: "VOID_IDEM_SENTINELA", createdAt: now,
  } as typeof schema.orderRefund.$inferSelect;

  it("incluye solo datos propios y excluye secretos, notas internas, costos y actores", () => {
    const datos = armarExportacionContacto({
      contacto,
      direcciones: [direccion],
      consentimientos: [consentimiento],
      pedidos: [pedido],
      lineas: [linea],
      pagos: [pago],
      devoluciones: [devolucion],
    });
    const json = JSON.stringify(datos);
    expect(json).toContain("Persona Ficticia");
    expect(json).toContain("Calle Ficticia 1");
    expect(json).toContain("PED-AB12CD");
    expect(json).toContain("ART-1");
    expect(datos.pedidos?.[0]?.abonos[0]?.importeMinor).toBe(1044);
    expect(datos.pedidos?.[0]?.devoluciones[0]?.importeMinor).toBe(100);

    for (const sentinela of [
      "NOTA_INTERNA_SENTINELA", "PROMO_SENTINELA", "u_empleado_sentinela",
      "Nota propia del contacto", "pintura", "Baja por chat", "Portón azul",
      "clave_idem_sentinela", "unitCostMinor", "99999", "REF_SENTINELA",
      "MOTIVO_SENTINELA", "IDEM_SENTINELA", "REF_DEV_SENTINELA", "RAZON_SENTINELA",
      "IDEM_DEV_SENTINELA", "VOID_SENTINELA", "VOID_IDEM_SENTINELA",
      "collectionResponsibleMemberId", "conversationId", "deliveryAddressId",
    ]) {
      expect(json).not.toContain(sentinela);
    }
    expect(datos.alcance.esExportacionLegalCompleta).toBe(false);
  });
});
