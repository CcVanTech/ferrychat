import { describe, expect, it } from "vitest";
import { schema } from "@/lib/db";
import { formatMoneyCents } from "@/lib/money";
import { armarExportacionContacto } from "@/server/privacidad/datos";
import { CaracterNoRepresentablePdf, renderizarPdfCopia } from "@/server/privacidad/pdf";

function textoDePdf(pdf: Buffer): string {
  const latin = pdf.toString("latin1");
  const partes: string[] = [];
  for (const m of latin.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)) {
    const decodificado = (m[1] ?? "")
      .replace(/\\([0-7]{3})/g, (_, octal: string) => String.fromCharCode(Number.parseInt(octal, 8)))
      .replace(/\\([()\\])/g, "$1");
    partes.push(decodificado);
  }
  return partes.join("\n").replace(/\u00a0/g, " ");
}

function crearDatos(nombre = "José Piñón") {
  const now = new Date("2026-12-20T12:00:00Z");
  const contacto = {
    id: "ct_1", organizationId: "org_1", channel: "whatsapp", waIdentity: "5215500000000",
    origin: "whatsapp", phone: "5215500000000", nationalId: null, email: null, city: null, waUserId: "wa-ficticio-1", name: nombre,
    nameSource: "manual", notes: "NOTA_PRIVADA_SENTINELA", ficha: { interes: "FICHA_SENTINELA" },
    source: "anuncio", aiPaused: false, archivedAt: null, createdAt: now, updatedAt: now,
  } as typeof schema.contact.$inferSelect;
  const direccion = {
    id: "ad_1", organizationId: "org_1", contactId: "ct_1", label: "Casa",
    street: "Calle Ñandú 12", city: "Quito", sector: "Centro", reference: "REFERENCIA_DIRECCION_SENTINELA",
    isPrimary: true, createdAt: now, updatedAt: now,
  } as typeof schema.contactAddress.$inferSelect;
  const consentimiento = {
    id: "cons_1", organizationId: "org_1", contactId: "ct_1", finalidad: "promocional",
    estado: "otorgado", ocurridoEn: now, origen: "whatsapp", nota: "NOTA_CONSENTIMIENTO_SENTINELA",
    registradoPor: "u_actor_sentinela", registradoEn: now, clave: "clave_idem_sentinela",
  } as typeof schema.contactConsentEvent.$inferSelect;
  const pedidos = Array.from({ length: 26 }, (_, i) => ({
    id: `ord_${String(i + 1).padStart(4, "0")}`,
    organizationId: "org_1", conversationId: "cv_1", contactId: "ct_1",
    status: i % 2 === 0 ? "entregado" : "cancelado",
    deliveryAddress: "DIRECCION_COPIA_TERCERO_SENTINELA",
    deliveryType: "domicilio",
    note: "NOTA_PEDIDO_SENTINELA", currency: i === 0 ? "USD" : "MXN",
    promoCode: "PROMO_SENTINELA", subtotalMinor: 12345 + i, discountMinor: 0, taxMinor: 0,
    totalMinor: 12345 + i, confirmedAt: now, deliveryDate: "2026-12-01",
    deliveryAddressId: "ad_1", shipDate: "2026-12-02", shipmentState: "pendiente",
    paymentFollowUpDate: null, collectionMode: "anticipado",
    collectionResponsibleMemberId: "mem_sentinela", createdAt: now, updatedAt: now,
  })) as unknown as Array<typeof schema.customerOrder.$inferSelect>;
  const lineas = pedidos.map((p, i) => ({
    id: `orli_${i + 1}`, organizationId: "org_1", orderId: p.id, inventoryItemId: "sku_1",
    quantity: 2, sku: `ART-${i + 1}`, name: "Artículo Ñandú", unit: "pieza",
    unitPriceMinor: 6000, unitCostMinor: 99999, taxRateBps: 1600,
    lineSubtotalMinor: 12000, lineDiscountMinor: 0, lineTaxMinor: 345,
  })) as unknown as Array<typeof schema.customerOrderLine.$inferSelect>;
  const pagos = [{
    id: "pay_1", organizationId: "org_1", orderId: pedidos[0]!.id, amountMinor: 12345,
    method: "efectivo", reference: "REF_PAGO_SENTINELA", paidAt: now,
    createdByUserId: "u_empleado_sentinela", voidedAt: null, voidedByUserId: null,
    voidReason: "MOTIVO_ANULACION_SENTINELA", idempotencyKey: "IDEM_SENTINELA", createdAt: now,
  }] as unknown as Array<typeof schema.orderPayment.$inferSelect>;
  const devoluciones = [{
    id: "ref_1", organizationId: "org_1", orderId: pedidos[1]!.id, amountMinor: 100,
    method: "efectivo", reference: "REF_DEV_SENTINELA", reason: "RAZON_SENTINELA", paidAt: now,
    actorUserId: "u_empleado_sentinela", idempotencyKey: "IDEM_DEV_SENTINELA",
    voidedAt: null, voidedByUserId: null, voidReason: "VOID_SENTINELA",
    voidIdempotencyKey: "VOID_IDEM_SENTINELA", createdAt: now,
  }] as unknown as Array<typeof schema.orderRefund.$inferSelect>;
  return armarExportacionContacto({
    contacto,
    direcciones: [direccion],
    consentimientos: [consentimiento],
    pedidos,
    lineas,
    pagos,
    devoluciones,
  });
}

const SENTINELAS = [
  "NOTA_PRIVADA_SENTINELA", "FICHA_SENTINELA", "NOTA_CONSENTIMIENTO_SENTINELA",
  "REFERENCIA_DIRECCION_SENTINELA", "DIRECCION_COPIA_TERCERO_SENTINELA",
  "NOTA_PEDIDO_SENTINELA", "PROMO_SENTINELA", "REF_PAGO_SENTINELA",
  "MOTIVO_ANULACION_SENTINELA", "REF_DEV_SENTINELA", "RAZON_SENTINELA",
  "u_empleado_sentinela", "u_actor_sentinela", "clave_idem_sentinela",
  "unitCostMinor", "99999",
];

describe("118 — copia parcial: JSON y PDF comparten la lista positiva", () => {
  it("el JSON declara copia parcial, unidades/moneda/fechas y omite terceros/notas/copias", () => {
    const datos = crearDatos();
    const json = JSON.stringify(datos);
    expect(datos.etiqueta).toBe("Copia parcial");
    expect(datos.alcance.esCopiaParcial).toBe(true);
    expect(datos.alcance.esExportacionLegalCompleta).toBe(false);
    expect(datos.alcance.incluye.every((s) => !s.includes("_"))).toBe(true);
    expect(datos.alcance.excluye.every((s) => !s.includes("_"))).toBe(true);
    expect(datos.alcance.comoLeer?.importes).toContain("centavos");
    expect(datos.alcance.comoLeer?.moneda).toContain("ISO-4217");
    expect(datos.alcance.comoLeer?.fechas).toContain("ISO 8601");
    expect(datos.direcciones[0]).not.toHaveProperty("referencia");
    expect(datos.pedidos?.[0]).not.toHaveProperty("direccionEntrega");
    for (const sentinela of SENTINELAS) expect(json).not.toContain(sentinela);
  });

  it("genera un PDF real multipágina legible con acentos, importes y monedas", () => {
    const datos = crearDatos();
    const pdf = renderizarPdfCopia(datos);
    const latin = pdf.toString("latin1");
    const texto = textoDePdf(pdf);
    expect(latin.startsWith("%PDF-1.4")).toBe(true);
    expect(latin).toContain("%%EOF");
    expect((latin.match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(texto).toContain("Datos personales");
    expect((texto.match(/Copia parcial/g) ?? []).length).toBeLessThanOrEqual(1);
    expect(texto).not.toContain("Copia parcial de datos personales");
    expect(texto).toContain("José Piñón");
    expect(texto).toContain("Calle Ñandú 12");
    expect(texto).toContain("revisión separada para proteger");
    expect(texto).toContain("a otras personas");
    expect(texto).toContain("Los importes se muestran en la moneda indicada en cada pedido. Las fechas están en UTC.");
    const normalizar = (s: string) => s.replace(/\u00a0/g, " ");
    expect(texto).toContain(normalizar(formatMoneyCents(12345, "USD")!));
    expect(texto).toContain("(USD)");
    expect(texto).toContain(normalizar(formatMoneyCents(12346, "MXN")!));
    expect(texto).toContain("(MXN)");
    expect(texto).not.toMatch(/centavos|unidades menores|ISO|BSUID|PDF y JSON son formatos de archivo|canal seguro|No se envía automáticamente/i);
    for (const sentinela of SENTINELAS) {
      expect(latin).not.toContain(sentinela);
      expect(texto).not.toContain(sentinela);
    }
  });

  it("rechaza sin sustituir en silencio los caracteres fuera de WinAnsi; el JSON sí los conserva", () => {
    const base = crearDatos();
    // Emoji, ideogramas y cirílico no tienen representación en Helvetica/WinAnsi.
    for (const nombre of ["李雷 💬", "Иван", "مرحبا"]) {
      const datos = { ...base, contacto: { ...base.contacto, nombre } };
      expect(() => renderizarPdfCopia(datos)).toThrow(CaracterNoRepresentablePdf);
      expect(JSON.stringify(datos)).toContain(nombre);
    }
    const datos = { ...base, contacto: { ...base.contacto, nombre: "Nombre Secreto 李雷" } };
    try {
      renderizarPdfCopia(datos);
      expect.unreachable("debió rechazar caracteres no representables");
    } catch (error) {
      expect(error).toBeInstanceOf(CaracterNoRepresentablePdf);
      expect(String(error)).not.toContain("Nombre Secreto");
      expect(String(error)).not.toContain("李雷");
    }
    // Los acentos, la ñ y los signos tipográficos de WinAnsi siguen funcionando.
    const acentos = crearDatos("José Piñón · €20 — “cita”");
    const pdf = renderizarPdfCopia(acentos);
    expect(textoDePdf(pdf)).toContain("José Piñón");
  });

  it("distingue PDF legible para el destinatario del JSON con unidades menores y explicación", () => {
    const datos = crearDatos();
    const pdfTexto = textoDePdf(renderizarPdfCopia(datos));
    const json = JSON.stringify(datos);
    expect(json).toContain("centavos");
    expect(json).toContain("ISO-4217");
    expect(json).toContain("ISO 8601");
    expect(json).toContain('"totalMinor":12345');
    expect(pdfTexto).not.toContain("centavos");
    expect(pdfTexto).not.toContain("ISO");
    expect(pdfTexto).not.toContain("12345");
    expect(pdfTexto).toContain("Los importes se muestran en la moneda indicada en cada pedido");
  });
});
