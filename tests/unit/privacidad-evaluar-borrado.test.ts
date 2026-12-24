import { describe, expect, it } from "vitest";
import { ADVERTENCIA_PEDIDO_BORRADOR, evaluarBorrado, puedeSolicitarBorrado, type HechosParaBorrado } from "@/server/privacidad/evaluar-borrado";

const sinPendientes = {
  envio: "resuelta_o_no_aplica",
  cobro: "resuelta_o_no_aplica",
  devolucion: "resuelta_o_no_aplica",
} as const;
const pedidoCerrado = { estado: "entregado", ...sinPendientes } as const;

const base = {
  pedidos: [],
  citas: [],
  otrasOperaciones: "resuelta_o_no_aplica",
  retencion: "revisada_sin_impedimento",
  bajaPromocional: "sin_baja_vigente",
  fuentesLocales: {
    identidad_y_consentimiento: "tratamiento_verificado",
    pedidos_y_envios: "sin_rastros",
    pagos_y_devoluciones: "sin_rastros",
    enlaces_e_historial_comercial: "sin_rastros",
    agenda: "sin_rastros",
    chats_medios_y_reenvios: "tratamiento_verificado",
    webhooks_y_reingreso: "sin_rastros",
    eventos_y_otras_copias_locales: "sin_rastros",
  },
} as const satisfies HechosParaBorrado;

describe("118 — evaluación previa de privacidad", () => {
  it("sin pedidos, solo clasifica un candidato sintético y nunca garantiza copias externas", () => {
    const resultado = evaluarBorrado(base);
    expect(resultado.resultado).toBe("candidato_a_ensayo_sintetico");
    expect(resultado.bloqueos).toEqual([]);
    expect(resultado.propuesta.desvincular).toEqual([]);
    expect(resultado.propuesta.eliminar).toContain("chats_medios_propios_y_datos_de_atribucion");
    expect(resultado.propuesta.conservar).not.toContain("pedidos_y_hechos_comerciales_permitidos");
    expect(resultado.propuesta.sinGarantia).toContain("respaldos_y_restauraciones_del_operador");
    expect(resultado.propuesta.sinGarantia).toContain("cerebro_y_proveedor_llm");
  });

  it("propone separar identidad de los hechos comerciales, sin conservar copias personales", () => {
    const resultado = evaluarBorrado({
      ...base,
      pedidos: [pedidoCerrado, { ...sinPendientes, estado: "cancelado" }],
      fuentesLocales: {
        ...base.fuentesLocales,
        pedidos_y_envios: "tratamiento_verificado",
        pagos_y_devoluciones: "tratamiento_verificado",
        enlaces_e_historial_comercial: "tratamiento_verificado",
      },
    });
    expect(resultado.resultado).toBe("candidato_a_ensayo_sintetico");
    expect(resultado.propuesta.desvincular).toContain("pedidos_de_contacto_hilo_y_direccion_guardada");
    expect(resultado.propuesta.eliminar).toEqual(expect.arrayContaining([
      "copias_de_direccion_y_notas_de_pedidos",
      "referencias_y_motivos_personales_en_pagos_y_devoluciones",
    ]));
    expect(resultado.propuesta.conservar).toEqual(expect.arrayContaining([
      "importes_lineas_costos_impuestos_y_descuentos_permitidos",
      "movimientos_abonos_y_devoluciones_sin_datos_personales",
    ]));
  });

  it.each(["confirmado", "preparando"] as const)("bloquea el pedido en curso %s", (estado) => {
    const resultado = evaluarBorrado({ ...base, pedidos: [{ ...sinPendientes, estado }] });
    expect(resultado.resultado).toBe("bloqueado");
    expect(resultado.bloqueos).toContainEqual({ motivo: "pedido_abierto" });
  });

  it("un borrador solo se advierte en vista previa; no bloquea por sí solo", () => {
    const resultado = evaluarBorrado({ ...base, pedidos: [{ ...sinPendientes, estado: "borrador" }] });
    expect(resultado.resultado).toBe("candidato_a_ensayo_sintetico");
    expect(resultado.bloqueos).toEqual([]);
    expect(resultado.advertencias).toEqual([ADVERTENCIA_PEDIDO_BORRADOR]);
  });

  it("saldo pendiente de cobro o devolución pendiente bloquean incluso en pedido cerrado", () => {
    const cobro = evaluarBorrado({ ...base, pedidos: [{ ...pedidoCerrado, cobro: "pendiente" }] });
    expect(cobro.resultado).toBe("bloqueado");
    expect(cobro.bloqueos).toEqual([{ motivo: "cobro_pendiente" }]);
    const devolucion = evaluarBorrado({ ...base, pedidos: [{ ...pedidoCerrado, estado: "cancelado", devolucion: "pendiente" }] });
    expect(devolucion.resultado).toBe("bloqueado");
    expect(devolucion.bloqueos).toEqual([{ motivo: "devolucion_pendiente" }]);
  });

  it("solo propietario o admin pueden solicitar borrado; la política respeta el perfil comercial", () => {
    expect(puedeSolicitarBorrado({ rolBase: "owner", politicaAplicada: false })).toBe(true);
    expect(puedeSolicitarBorrado({ rolBase: "admin", politicaAplicada: false })).toBe(true);
    expect(puedeSolicitarBorrado({ rolBase: "member", politicaAplicada: false })).toBe(false);
    expect(puedeSolicitarBorrado({ rolBase: "owner", politicaAplicada: true, perfilEfectivo: "propietario" })).toBe(true);
    expect(puedeSolicitarBorrado({ rolBase: "admin", politicaAplicada: true, perfilEfectivo: "admin" })).toBe(true);
    expect(puedeSolicitarBorrado({ rolBase: "member", politicaAplicada: true, perfilEfectivo: "admin" })).toBe(true);
    expect(puedeSolicitarBorrado({ rolBase: "admin", politicaAplicada: true, perfilEfectivo: "personalizado" })).toBe(false);
    expect(puedeSolicitarBorrado({ rolBase: "member", politicaAplicada: true, perfilEfectivo: "vendedor" })).toBe(false);
    expect(puedeSolicitarBorrado({ rolBase: "member", politicaAplicada: true, perfilEfectivo: "sin_asignar" })).toBe(false);
  });

  it("acumula y deduplica bloqueos operativos aun cuando el estado del pedido sea final", () => {
    const entrega = { ...pedidoCerrado, envio: "pendiente", cobro: "pendiente" } as const;
    const devolucion = { ...sinPendientes, estado: "cancelado", devolucion: "pendiente" } as const;
    const resultado = evaluarBorrado({ ...base, pedidos: [entrega, devolucion, entrega], otrasOperaciones: "pendiente" });
    expect(resultado.resultado).toBe("bloqueado");
    expect(resultado.bloqueos).toEqual([
      { motivo: "cobro_pendiente" }, { motivo: "devolucion_pendiente" },
      { motivo: "envio_pendiente" }, { motivo: "otra_operacion_pendiente" },
    ]);
  });

  it("una cita real agendada bloquea; no una cita cerrada ni una agendada del Laboratorio", () => {
    const citas = [{ estado: "cancelada", esPrueba: false }, { estado: "agendada", esPrueba: true }] as const;
    expect(evaluarBorrado({ ...base, citas }).bloqueos).toEqual([]);
    expect(evaluarBorrado({
      ...base, citas: [...citas, { estado: "agendada", esPrueba: false }],
    }).bloqueos).toEqual([{ motivo: "cita_pendiente" }]);
  });

  it("no resuelve la retención ni pierde una baja por omisión", () => {
    expect(evaluarBorrado({ ...base, retencion: "por_determinar", bajaPromocional: "sin_revisar" }).bloqueos)
      .toEqual([{ motivo: "retencion_por_determinar" }, { motivo: "baja_sin_revisar" }]);
    expect(evaluarBorrado({ ...base, retencion: "impide_el_borrado", bajaPromocional: "sin_continuidad" }).bloqueos)
      .toEqual([{ motivo: "retencion_impide_el_borrado" }, { motivo: "baja_sin_continuidad" }]);
    const conContinuidad = evaluarBorrado({ ...base, bajaPromocional: "continuidad_verificada" });
    expect(conContinuidad.resultado).toBe("candidato_a_ensayo_sintetico");
    expect(conContinuidad.propuesta.conservar).toContain("exclusion_promocional_sin_historial_identificable");
  });

  it("bloquea una revisión incompleta y reporta rastros indirectos y riesgos de reingreso", () => {
    const resultado = evaluarBorrado({
      ...base,
      pedidos: [{ ...pedidoCerrado, cobro: "sin_revisar" }],
      fuentesLocales: {
        ...base.fuentesLocales,
        pagos_y_devoluciones: "sin_revisar",
        enlaces_e_historial_comercial: "rastro_sin_resolver",
        chats_medios_y_reenvios: "rastro_sin_resolver",
        webhooks_y_reingreso: "rastro_sin_resolver",
      },
    });
    expect(resultado.resultado).toBe("bloqueado");
    expect(resultado.bloqueos).toEqual([
      { motivo: "situacion_operativa_sin_revisar" },
      { motivo: "fuente_sin_revisar", fuente: "pagos_y_devoluciones" },
      { motivo: "riesgo_de_identificacion_o_reingreso", fuente: "enlaces_e_historial_comercial" },
      { motivo: "riesgo_de_identificacion_o_reingreso", fuente: "chats_medios_y_reenvios" },
      { motivo: "riesgo_de_identificacion_o_reingreso", fuente: "webhooks_y_reingreso" },
    ]);
  });

  it("no propaga datos libres ni guarda estado entre evaluaciones", () => {
    const hechosConExtra = { ...base, textoDePrueba: "CENTINELA_IDENTIFICABLE" };
    const resultado = evaluarBorrado(hechosConExtra);
    expect(JSON.stringify(resultado)).not.toContain(hechosConExtra.textoDePrueba);
    expect(resultado).toEqual(evaluarBorrado(base));
    expect(resultado.propuesta.sinGarantia).not.toBe(evaluarBorrado(base).propuesta.sinGarantia);
  });
});
