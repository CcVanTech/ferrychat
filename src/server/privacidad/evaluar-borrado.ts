/**
 * 118 — Evaluación previa interna. Un futuro lector debe acotar a una sola
 * organización y persona, entregar hechos completos o marcar la revisión
 * pendiente. No pasan identificadores, documentos ni texto del cliente.
 */
export const FUENTES_LOCALES_DE_BORRADO = [
  "identidad_y_consentimiento",
  "pedidos_y_envios",
  "pagos_y_devoluciones",
  "enlaces_e_historial_comercial",
  "agenda",
  "chats_medios_y_reenvios",
  "webhooks_y_reingreso",
  "eventos_y_otras_copias_locales",
] as const;

type FuenteLocal = (typeof FUENTES_LOCALES_DE_BORRADO)[number];
type RevisionLocal = "sin_rastros" | "tratamiento_verificado" | "sin_revisar" | "rastro_sin_resolver";
type Obligacion = "resuelta_o_no_aplica" | "pendiente" | "sin_revisar";

type PedidoEvaluado = {
  estado: "borrador" | "confirmado" | "preparando" | "entregado" | "cancelado";
  /** Hechos operativos, no el shipment_state histórico ni un saldo de cancelado.
   * Cobro y devolución se obtienen con los resúmenes de dominio respectivos. */
  envio: Obligacion;
  cobro: Obligacion;
  devolucion: Obligacion;
};

export type HechosParaBorrado = {
  pedidos: readonly PedidoEvaluado[];
  citas: readonly { estado: "agendada" | "realizada" | "no_show" | "cancelada"; esPrueba: boolean }[];
  otrasOperaciones: Obligacion;
  retencion: "revisada_sin_impedimento" | "por_determinar" | "impide_el_borrado";
  bajaPromocional: "sin_baja_vigente" | "continuidad_verificada" | "sin_continuidad" | "sin_revisar";
  fuentesLocales: Readonly<Record<FuenteLocal, RevisionLocal>>;
};

/** Avance 118: el borrador solo se advierte; no fija ni ejecuta tratamiento. */
export const ADVERTENCIA_PEDIDO_BORRADOR = "pedido_borrador_se_tratara_en_vista_previa";

/**
 * 118 — Permiso de borrado propuesto (solo servidor y con auditoría futura):
 * antes de aplicar política, rol base owner/admin; con política aplicada,
 * propietario o perfil comercial Admin. Ni perfiles personalizados ni
 * excepciones individuales conceden este acceso.
 */
export type ActorDeBorrado = {
  rolBase?: string | null;
  perfilEfectivo?: string | null;
  politicaAplicada?: boolean;
};

export function puedeSolicitarBorrado(actor: ActorDeBorrado): boolean {
  if (!actor.politicaAplicada) return actor.rolBase === "owner" || actor.rolBase === "admin";
  return actor.rolBase === "owner" || actor.perfilEfectivo === "admin";
}

type BloqueoGeneral =
  | "pedido_abierto"
  | "envio_pendiente"
  | "cobro_pendiente"
  | "devolucion_pendiente"
  | "situacion_operativa_sin_revisar"
  | "otra_operacion_pendiente"
  | "cita_pendiente"
  | "retencion_por_determinar"
  | "retencion_impide_el_borrado"
  | "baja_sin_continuidad"
  | "baja_sin_revisar";

type BloqueoBorrado =
  | { motivo: BloqueoGeneral }
  | { motivo: "fuente_sin_revisar" | "riesgo_de_identificacion_o_reingreso"; fuente: FuenteLocal };

const SIN_GARANTIA = [
  "respaldos_y_restauraciones_del_operador",
  "impresiones_y_archivos_descargados",
  "canales_y_transportistas",
  "calendarios_externos",
  "cerebro_y_proveedor_llm",
] as const;

const ELIMINAR = [
  "identidad_ficha_direcciones_y_notas_del_contacto",
  "leads_e_historial_identificable",
  "chats_medios_propios_y_datos_de_atribucion",
  "citas_cerradas_datos_personales_y_ofertas_de_agenda",
  "historial_identificable_de_consentimiento_sin_perder_bajas",
  "copias_locales_identificables_con_tratamiento_verificado",
] as const;

/**
 * Devuelve una propuesta para contrastar en un ensayo sintético, nunca una
 * autorización ni una orden de borrado. «Tratamiento verificado» describe
 * que hay un tratamiento validado para esa fuente; no que ya se ejecutó.
 */
export function evaluarBorrado(hechos: HechosParaBorrado) {
  const operacion = new Set<BloqueoGeneral>();
  let hayBorrador = false;
  function revisar(obligacion: Obligacion, motivo: BloqueoGeneral) {
    if (obligacion === "pendiente") operacion.add(motivo);
    if (obligacion === "sin_revisar") operacion.add("situacion_operativa_sin_revisar");
  }

  for (const pedido of hechos.pedidos) {
    // Un borrador por sí solo NO bloquea: se advierte cómo se tratará en la
    // vista previa (sin elegir ni ejecutar borrado). Confirmado/Preparando sí.
    if (pedido.estado === "confirmado" || pedido.estado === "preparando") operacion.add("pedido_abierto");
    if (pedido.estado === "borrador") hayBorrador = true;
    revisar(pedido.envio, "envio_pendiente");
    revisar(pedido.cobro, "cobro_pendiente");
    revisar(pedido.devolucion, "devolucion_pendiente");
  }
  revisar(hechos.otrasOperaciones, "otra_operacion_pendiente");
  if (hechos.citas.some((cita) => !cita.esPrueba && cita.estado === "agendada")) operacion.add("cita_pendiente");

  const bloqueos: BloqueoBorrado[] = [...operacion].sort().map((motivo) => ({ motivo }));
  if (hechos.retencion === "por_determinar") bloqueos.push({ motivo: "retencion_por_determinar" });
  if (hechos.retencion === "impide_el_borrado") bloqueos.push({ motivo: "retencion_impide_el_borrado" });
  if (hechos.bajaPromocional === "sin_continuidad") bloqueos.push({ motivo: "baja_sin_continuidad" });
  if (hechos.bajaPromocional === "sin_revisar") bloqueos.push({ motivo: "baja_sin_revisar" });

  for (const fuente of FUENTES_LOCALES_DE_BORRADO) {
    const revision = hechos.fuentesLocales[fuente];
    if (revision === "rastro_sin_resolver") {
      bloqueos.push({ motivo: "riesgo_de_identificacion_o_reingreso", fuente });
    } else if (revision !== "sin_rastros" && revision !== "tratamiento_verificado") {
      bloqueos.push({ motivo: "fuente_sin_revisar", fuente });
    }
  }

  const conPedidos = hechos.pedidos.length > 0;
  return {
    resultado: bloqueos.length > 0 ? "bloqueado" : "candidato_a_ensayo_sintetico",
    bloqueos,
    advertencias: hayBorrador ? [ADVERTENCIA_PEDIDO_BORRADOR] : [],
    propuesta: {
      eliminar: [
        ...ELIMINAR,
        ...(conPedidos ? ["copias_de_direccion_y_notas_de_pedidos", "referencias_y_motivos_personales_en_pagos_y_devoluciones"] : []),
      ],
      desvincular: conPedidos ? ["pedidos_de_contacto_hilo_y_direccion_guardada"] : [],
      conservar: [
        "auditoria_existente_sujeta_a_revision_de_enlaces",
        ...(hechos.bajaPromocional === "continuidad_verificada" ? ["exclusion_promocional_sin_historial_identificable"] : []),
        ...(conPedidos ? [
          "pedidos_y_hechos_comerciales_permitidos",
          "importes_lineas_costos_impuestos_y_descuentos_permitidos",
          "movimientos_abonos_y_devoluciones_sin_datos_personales",
        ] : []),
      ],
      sinGarantia: [...SIN_GARANTIA],
    },
  } as const;
}
