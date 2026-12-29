import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SelectorModalidadCobro } from "@/components/orders/selector-modalidad-cobro";
import {
  MENSAJE_DESPACHO_CON_SALDO, ajusteModalidadDeCobroSchema, avisoInternoDeCobro,
  bloqueoAlDespachar, cambioModalidadDeCobroSchema, foliosQueBloquean,
  mensajeDespachoConSaldo, modalidadAlCrearPedido,
} from "@/lib/modalidades-cobro";

const envio = { status: "confirmado", deliveryType: "domicilio", shipmentState: "pendiente", saldoMinor: 6000 } as const;

describe("C08 · modalidad y despacho", () => {
  it("aplica el predeterminado solo al crear y admite una elección explícita", () => {
    expect(ajusteModalidadDeCobroSchema.parse({ modalidadPredeterminada: "anticipado" }))
      .toEqual({ modalidadPredeterminada: "anticipado" });
    expect(modalidadAlCrearPedido(undefined, "credito")).toBe("credito");
    expect(modalidadAlCrearPedido("contraentrega", "anticipado")).toBe("contraentrega");
    expect(modalidadAlCrearPedido(undefined, null)).toBeNull();
  });

  it("rechaza «pagado» como modalidad y datos extra de autorización/impresión", () => {
    expect(cambioModalidadDeCobroSchema.safeParse({ modalidad: "pagado" }).success).toBe(false);
    expect(cambioModalidadDeCobroSchema.safeParse({ modalidad: "contraentrega", imprimirSaldo: true }).success).toBe(false);
    expect(cambioModalidadDeCobroSchema.safeParse({ modalidad: "credito", saldoMinor: 0 }).success).toBe(false);
  });

  it("impide poner en camino un anticipado con saldo; una vez abonado permite despachar", () => {
    const anticipado = { ...envio, modalidad: "anticipado" } as const;
    expect(bloqueoAlDespachar(anticipado, "en_camino")).toBe("pago_anticipado_pendiente");
    expect(bloqueoAlDespachar({ ...anticipado, saldoMinor: 0 }, "en_camino")).toBeNull();
    expect(() => bloqueoAlDespachar({ ...anticipado, saldoMinor: NaN }, "en_camino")).toThrow(RangeError);
  });

  it("no cambia la agenda, un reintento en camino, ni las reglas preexistentes de retiro y legado", () => {
    const anticipado = { ...envio, modalidad: "anticipado" } as const;
    expect(bloqueoAlDespachar(anticipado, undefined)).toBeNull();
    expect(bloqueoAlDespachar({ ...anticipado, shipmentState: "en_camino" }, "en_camino")).toBeNull();
    expect(bloqueoAlDespachar({ ...anticipado, deliveryType: "retiro" }, "en_camino")).toBeNull();
    expect(bloqueoAlDespachar({ ...envio, modalidad: null }, "en_camino")).toBeNull();
  });

  it.each(["credito", "contraentrega"] as const)("%s permite el despacho con saldo", (modalidad) => {
    expect(bloqueoAlDespachar({ ...envio, modalidad }, "en_camino")).toBeNull();
  });

  it("el selector controlado informa PROV-03 sin ofrecer publicar el saldo", () => {
    const html = renderToStaticMarkup(createElement(SelectorModalidadCobro, {
      alcance: "pedido", valor: "contraentrega", alCambiar: () => {},
    }));
    expect(html).toContain("Modalidad de cobro del pedido");
    expect(html).toContain('value="contraentrega" selected=""');
    expect(html).toContain("La etiqueta solo lleva instrucciones de cobro si las marcas al imprimir");
    expect(html).not.toMatch(/type="checkbox"|>Pagado</);
  });

  it("el rechazo del lote nombra hasta tres folios y resume el resto, sin importes", () => {
    const ids = ["ord_aa11bb", "ord_cc22dd", "ord_ee33ff", "ord_gg44hh", "ord_ii55jj"];
    expect(foliosQueBloquean(ids)).toBe("PED-AA11BB, PED-CC22DD, PED-EE33FF y 2 más");
    expect(foliosQueBloquean(ids.slice(0, 1))).toBe("PED-AA11BB");
    const mensaje = mensajeDespachoConSaldo(ids);
    expect(mensaje).toBe(
      "No se cambió ningún envío. Registra el pago completo de PED-AA11BB, PED-CC22DD, PED-EE33FF y 2 más para marcarlos «En camino»."
    );
    expect(mensaje).not.toContain("PED-GG44HH");
    expect(mensaje).not.toMatch(/\d+[.,]\d{2}|\$\s*\d|\d+\s*(MXN|USD)/);
    expect(mensajeDespachoConSaldo(ids.slice(0, 1))).toBe(
      "No se cambió ningún envío. Registra el pago completo de PED-AA11BB para marcarlo «En camino»."
    );
    expect(mensajeDespachoConSaldo([])).toBe(MENSAJE_DESPACHO_CON_SALDO);
  });

  it("en un pedido cancelado, entregado o ya despachado no muestra la ayuda de pago anticipado", () => {
    const html = (ayudaDeDespachoVigente: boolean) => renderToStaticMarkup(createElement(SelectorModalidadCobro, {
      alcance: "pedido", valor: "anticipado", ayudaDeDespachoVigente, alCambiar: () => {},
    }));
    expect(html(true)).toContain(MENSAJE_DESPACHO_CON_SALDO);
    expect(html(false)).not.toContain(MENSAJE_DESPACHO_CON_SALDO);
    expect(html(false)).not.toContain('aria-describedby');
  });

  it("en Ajustes › Pagos el selector conserva nombre accesible con su label oculto", () => {
    const html = renderToStaticMarkup(createElement(SelectorModalidadCobro, {
      alcance: "negocio", valor: "credito", alCambiar: () => {},
    }));
    expect(html).toMatch(/<label[^>]*class="sr-only"[^>]*>Modalidad predeterminada de cobro<\/label>/);
    expect(html).toContain("El valor predeterminado solo se aplica a pedidos nuevos.");
  });
});

describe("C09 · aviso interno derivado de 095", () => {
  const hoy = "2026-12-23";
  const pedido = {
    id: "ord_1", status: "entregado", modalidad: "credito", responsableMiembroId: "miembro_1",
    cobro: { saldoMinor: 8500 }, paymentFollowUpDate: hoy,
  } as const;
  const responsable = { miembroId: "miembro_1", puedeVerPedidoEnOrganizacion: true };

  it("avisa hoy o después, solo al responsable, sin importe, notas ni datos de contacto", () => {
    const esperado = { tipo: "cobro_por_revisar", pedidoId: "ord_1" };
    const conDatosInternos = { ...pedido, notaInterna: "privada", telefono: "0990000000" };
    expect(avisoInternoDeCobro(conDatosInternos, responsable, hoy)).toEqual(esperado);
    expect(avisoInternoDeCobro(pedido, responsable, "2026-12-24")).toEqual(esperado);
    expect(avisoInternoDeCobro(pedido, { ...responsable, miembroId: "miembro_2" }, hoy)).toBeNull();
    expect(avisoInternoDeCobro(pedido, { ...responsable, puedeVerPedidoEnOrganizacion: false }, hoy)).toBeNull();
    expect(avisoInternoDeCobro({ ...pedido, responsableMiembroId: null }, responsable, hoy)).toBeNull();
  });

  it("desaparece al pagar, cancelar, reprogramar o dejar de ser crédito", () => {
    expect(avisoInternoDeCobro({ ...pedido, cobro: { saldoMinor: 0 } }, responsable, hoy)).toBeNull();
    expect(avisoInternoDeCobro({ ...pedido, status: "cancelado" }, responsable, hoy)).toBeNull();
    expect(avisoInternoDeCobro({ ...pedido, paymentFollowUpDate: "2026-12-24" }, responsable, hoy)).toBeNull();
    expect(avisoInternoDeCobro({ ...pedido, modalidad: "contraentrega" }, responsable, hoy)).toBeNull();
  });
});
