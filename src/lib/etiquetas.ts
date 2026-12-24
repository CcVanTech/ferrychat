import { esFechaValida } from "@/lib/pedidos-entrega";
import { esEnvioElegible } from "@/lib/envios";
import { ZONA_POR_DEFECTO, formatearFecha } from "@/lib/fechas";
import { ETIQUETAS_POR_HOJA_ADMITIDAS, type AjustesDeImpresion } from "@/lib/negocio-ajustes";

/**
 * 092 — Lógica pura de las etiquetas de envío: rejilla de la hoja A4, cuántas
 * hojas salen y qué datos lleva (y cuáles NUNCA) una etiqueta.
 */

export const ETIQUETAS_POR_HOJA = ETIQUETAS_POR_HOJA_ADMITIDAS;
export type EtiquetasPorHoja = (typeof ETIQUETAS_POR_HOJA)[number];

export type FormatoDeEtiqueta = "a4" | "termica";
export const ETIQUETA_DE_FORMATO: Record<FormatoDeEtiqueta, string> = {
  a4: "Hoja A4",
  termica: "Térmica 10×15 cm",
};

/** Medidas de página en milímetros. */
export const PAGINA_A4_MM = { ancho: 210, alto: 297 } as const;
export const PAGINA_TERMICA_MM = { ancho: 100, alto: 150 } as const;
/** Margen de la hoja A4: las impresoras de oficina no llegan al borde. */
export const MARGEN_A4_MM = 6;

export type Rejilla = { columnas: number; filas: number };

/** Rejilla de cada densidad (columnas × filas): siempre columnas × filas = etiquetas por hoja. */
export const REJILLAS: Record<EtiquetasPorHoja, Rejilla> = {
  4: { columnas: 2, filas: 2 },
  6: { columnas: 2, filas: 3 },
  8: { columnas: 2, filas: 4 },
  10: { columnas: 2, filas: 5 },
  12: { columnas: 3, filas: 4 },
  16: { columnas: 4, filas: 4 },
};

export const esEtiquetasPorHoja = (n: unknown): n is EtiquetasPorHoja =>
  (ETIQUETAS_POR_HOJA as readonly unknown[]).includes(n);

export const rejillaDeHoja = (porHoja: EtiquetasPorHoja): Rejilla => REJILLAS[porHoja];

/** Tamaño de cada etiqueta de la hoja, en mm (sin separación entre etiquetas). */
export function medidasDeEtiqueta(porHoja: EtiquetasPorHoja): { ancho: number; alto: number } {
  const { columnas, filas } = REJILLAS[porHoja];
  return {
    ancho: (PAGINA_A4_MM.ancho - 2 * MARGEN_A4_MM) / columnas,
    alto: (PAGINA_A4_MM.alto - 2 * MARGEN_A4_MM) / filas,
  };
}

export type PlanDeHojas = {
  /** Hojas (A4) o páginas (térmica) que salen. */
  hojas: number;
  /** Etiquetas por hoja (1 en térmica). */
  porHoja: number;
  /** Espacios en blanco de la última hoja. */
  huecoRestante: number;
};

/** Cuántas hojas salen para `total` etiquetas y cuántos espacios quedan libres. */
export function planearHojas(total: number, porHoja: number): PlanDeHojas {
  const n = Number.isFinite(total) && total > 0 ? Math.floor(total) : 0;
  if (!Number.isInteger(porHoja) || porHoja < 1) throw new RangeError("porHoja debe ser un entero positivo");
  const hojas = Math.ceil(n / porHoja);
  return { hojas, porHoja, huecoRestante: hojas * porHoja - n };
}

/** La térmica imprime una etiqueta por página: sin huecos. */
export const planearTermica = (total: number): PlanDeHojas => planearHojas(total, 1);

/** Reparte las etiquetas en hojas de `porHoja`; la última puede quedar incompleta. */
export function repartirEnHojas<T>(etiquetas: readonly T[], porHoja: number): T[][] {
  if (!Number.isInteger(porHoja) || porHoja < 1) throw new RangeError("porHoja debe ser un entero positivo");
  const hojas: T[][] = [];
  for (let i = 0; i < etiquetas.length; i += porHoja) hojas.push(etiquetas.slice(i, i + porHoja));
  return hojas;
}

/** Formato y densidad por defecto a partir de lo guardado en Ajustes › Impresión. */
export function opcionesPorDefecto(ajustes: Pick<AjustesDeImpresion, "labelFormat" | "labelsPerSheet">): {
  formato: FormatoDeEtiqueta; porHoja: EtiquetasPorHoja;
} {
  return { formato: ajustes.labelFormat === "hoja" ? "a4" : "termica", porHoja: ajustes.labelsPerSheet };
}

/** Lo que Ajustes guarda para un formato (inverso de `opcionesPorDefecto`). */
export function ajustesDeFormato(formato: FormatoDeEtiqueta): Pick<AjustesDeImpresion, "labelFormat" | "labelSize"> {
  return formato === "a4" ? { labelFormat: "hoja", labelSize: "a4" } : { labelFormat: "etiqueta", labelSize: "10x15" };
}

// ---------- contenido de la etiqueta ----------

export type ProblemaDeEtiqueta = { codigo: "no_elegible" | "sin_direccion" | "sin_destinatario"; mensaje: string };

export type PedidoParaEtiqueta = {
  status: string;
  deliveryType: string;
  contactName: string | null | undefined;
  deliveryAddress: string | null | undefined;
};

/**
 * Por qué una etiqueta NO puede generarse. Vacío = se puede. Cada mensaje dice
 * cómo corregirlo: no se imprime una etiqueta a medias.
 */
export function problemasDeEtiqueta(p: PedidoParaEtiqueta): ProblemaDeEtiqueta[] {
  const problemas: ProblemaDeEtiqueta[] = [];
  if (!esEnvioElegible(p)) {
    problemas.push({
      codigo: "no_elegible",
      mensaje: "Solo se imprimen etiquetas de pedidos a domicilio confirmados o en preparación.",
    });
    return problemas;
  }
  if (!(p.deliveryAddress ?? "").trim()) {
    problemas.push({
      codigo: "sin_direccion",
      mensaje: "Falta la dirección de entrega. Abre el pedido, entra en Entrega y elige o escribe una dirección.",
    });
  }
  if (!(p.contactName ?? "").trim()) {
    problemas.push({
      codigo: "sin_destinatario",
      mensaje: "Falta el nombre del destinatario. Corrígelo en el contacto del pedido.",
    });
  }
  return problemas;
}

/** «21 dic» o «21 dic, 2027»: en papel no sirve «Mañana»; el año sigue la regla 097. */
export function fechaParaEtiqueta(
  fecha: string | null | undefined,
  opts: { zona?: string; hoy?: Date | string } = {}
): string | null {
  if (!fecha || !esFechaValida(fecha)) return null;
  return formatearFecha(fecha, { zona: opts.zona ?? ZONA_POR_DEFECTO, hoy: opts.hoy });
}

export type RemitenteDeEtiqueta = { nombre: string; direccion: string; telefono: string };

/**
 * Lo único que viaja a una etiqueta. A propósito NO tiene notas del pedido,
 * importes, saldo ni estado de pago (PROV-03 sigue vigente por P8, hasta
 * aprobar el formato y los controles de contraentrega).
 */
export type DatosDeEtiqueta = {
  orderId: string;
  folio: string;
  destinatario: string;
  telefono: string | null;
  direccion: string;
  fechaEntrega: string | null;
  remitente: RemitenteDeEtiqueta;
};

/** El remitente sale de Ajustes › Empresa; sin nombre comercial, el nombre de la marca. */
export function remitenteDeEtiqueta(
  empresa: { tradeName: string; address: string; senderPhone: string },
  nombreDeMarca: string
): RemitenteDeEtiqueta {
  return {
    nombre: empresa.tradeName.trim() || nombreDeMarca.trim(),
    direccion: empresa.address.trim(),
    telefono: empresa.senderPhone.trim(),
  };
}

/** Arma los datos de una etiqueta VÁLIDA (el llamador ya comprobó `problemasDeEtiqueta`). */
export function datosDeEtiqueta(input: {
  orderId: string;
  folio: string;
  contactName: string;
  contactPhone: string | null | undefined;
  deliveryAddress: string;
  deliveryDate: string | null | undefined;
  remitente: RemitenteDeEtiqueta;
  /** Zona del negocio y reloj para decidir si el año de la entrega se omite. */
  zona?: string;
  ahora?: Date;
}): DatosDeEtiqueta {
  return {
    orderId: input.orderId,
    folio: input.folio,
    destinatario: input.contactName.trim(),
    telefono: input.contactPhone?.trim() || null,
    direccion: input.deliveryAddress.trim(),
    fechaEntrega: fechaParaEtiqueta(input.deliveryDate, { zona: input.zona, hoy: input.ahora }),
    remitente: input.remitente,
  };
}
