import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  ContenidoPrivacidad,
  type ErrorDescargaCopia,
  type FormularioCopia,
  type VistaPrivacidad,
} from "@/components/privacidad/dialogo-privacidad";
import {
  CONFIRMACION_COPIA,
  MOTIVOS_COPIA_ETIQUETAS,
  TEXTO_CONFIRMACION_COPIA,
} from "@/lib/privacidad-exportacion";
import { formatMoneyCents } from "@/lib/money";

/** Texto que efectivamente se presenta: nodos de texto + nombres accesibles. */
function textoPresentado(html: string): string {
  const atributos = Array.from(
    html.matchAll(/\b(?:aria-label|title|alt)="([^"]*)"/g),
    (m) => m[1] ?? ""
  ).join(" ");
  const cuerpo = html
    .replace(/<!--.*?-->/gs, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
  return `${cuerpo} ${atributos}`.replace(/\s+/g, " ").trim();
}

function vistaBase(overrides: Partial<VistaPrivacidad> = {}): VistaPrivacidad {
  return {
    ejecucionDisponible: false,
    mensajeEjecucion: "texto interno de servidor que no debe presentarse jamás",
    evaluacion: { resultado: "bloqueado", bloqueos: [], advertencias: [] },
    pedidos: {
      total: 0,
      puedeVerPedidos: true,
      pedidosOmitidos: false,
      bloqueantes: [],
      borradores: [],
      advertenciaBorrador: null,
    },
    conteos: {
      direcciones: 2,
      consentimientos: 4,
      leads: 1,
      conversaciones: 1,
      mensajes: 7,
      medios: 3,
      lineasDePedido: 5,
      pagos: 2,
      devoluciones: 1,
    },
    consentimiento: { eventos: 4, bajaVigente: false },
    fuentes: [
      {
        fuente: "chats_medios_y_reenvios",
        etiqueta: "Etiqueta técnica interna",
        revision: "sin_revisar",
        conocido: false,
        conteo: null,
      },
    ],
    retencion: {
      estado: "por_determinar",
      respaldos: "texto interno de retención que no debe presentarse",
    },
    alcanceExportacion: {
      descripcion: "Copia parcial de los datos personales y del historial comercial propio que guarda este CRM.",
      incluye: [
        "Perfil del contacto (nombre, canal, origen y fechas).",
        "Direcciones de entrega del contacto (sin referencias libres).",
        "Pedidos propios: folio, estado, fechas, importes, abonos y devoluciones.",
      ],
      excluye: [
        "Mensajes y conversaciones.",
        "Notas internas del equipo.",
        "Adjuntos y medios privados.",
        "Datos de terceros, empleados y otros contactos.",
      ],
      advertencia: "texto interno de alcance que no debe presentarse",
      esCopiaParcial: true,
      comoLeer: {
        importes: "Todos los importes están en unidades menores de la moneda indicada (centavos).",
        moneda: "Cada pedido indica su moneda ISO-4217 (por ejemplo, MXN o USD).",
        fechas: "Las fechas y horas están en formato ISO 8601 UTC.",
      },
    },
    ...overrides,
  };
}

const formulario = (cambios: Partial<FormularioCopia> = {}): FormularioCopia => ({
  formato: "pdf",
  motivo: "",
  confirmacion: false,
  ...cambios,
});

function render(
  vista: VistaPrivacidad | null,
  opciones: {
    formulario?: FormularioCopia;
    descargado?: boolean;
    errorDescarga?: ErrorDescargaCopia;
    generando?: boolean;
    error?: boolean;
  } = {}
) {
  const html = renderToStaticMarkup(
    createElement(ContenidoPrivacidad, {
      vista,
      idBase: "priv",
      formulario: opciones.formulario ?? formulario(),
      onCambiarFormulario: () => {},
      onCerrar: () => {},
      onEnviar: () => {},
      ...(opciones.descargado !== undefined ? { descargado: opciones.descargado } : {}),
      ...(opciones.errorDescarga !== undefined ? { errorDescarga: opciones.errorDescarga } : {}),
      ...(opciones.generando !== undefined ? { generando: opciones.generando } : {}),
      ...(opciones.error !== undefined ? { error: opciones.error } : {}),
    })
  );
  return { html, texto: textoPresentado(html) };
}

const PROHIBIDOS = /ADR|\b118\b|\b026\b|ejecutor|caché|evaluación previa|propuestas?|desvincular|anonimiz|supresión|síntet|transaccional|_/i;

describe("textos presentados de Privacidad y datos", () => {
  const pendientes = vistaBase({
    evaluacion: {
      resultado: "bloqueado",
      bloqueos: [
        { motivo: "pedido_abierto" },
        { motivo: "envio_pendiente" },
        { motivo: "cobro_pendiente" },
        { motivo: "devolucion_pendiente" },
        { motivo: "retencion_por_determinar" },
        { motivo: "fuente_sin_revisar", fuente: "chats_medios_y_reenvios" },
        { motivo: "motivo_interno_raro" },
      ],
      advertencias: ["pedido_borrador_se_tratara_en_vista_previa"],
    },
    pedidos: {
      total: 3,
      puedeVerPedidos: true,
      pedidosOmitidos: false,
      bloqueantes: [
        {
          motivos: ["pedido_en_curso", "pedido_en_curso", "saldo_pendiente"],
          folio: "PED-ABC1",
          estado: "confirmado",
          fecha: "2026-12-20T10:00:00.000Z",
          moneda: "MXN",
          totalMinor: 150000,
          abonadoMinor: 100000,
          saldoMinor: 50000,
          devueltoMinor: 0,
          devolucionPendienteMinor: 0,
          enlace: "/orders?pedido=1&tab=pedido",
        },
        {
          motivos: ["devolucion_pendiente"],
          folio: "PED-DEF2",
          estado: "cancelado",
          fecha: "2026-12-19T10:00:00.000Z",
          moneda: "MXN",
          totalMinor: 90000,
          abonadoMinor: 90000,
          saldoMinor: 0,
          devueltoMinor: 70000,
          devolucionPendienteMinor: 20000,
          enlace: "/orders?pedido=2&tab=pedido",
        },
      ],
      borradores: [{ folio: "PED-BOR1", fecha: null, enlace: null }],
      advertenciaBorrador: "pedido_borrador_se_tratara_en_vista_previa",
    },
  });

  it("muestra el flujo breve, aviso honesto y pendientes por pedido y motivo una sola vez", () => {
    const { texto } = render(pendientes);
    expect(texto).toContain("Privacidad y datos");
    expect(texto).toContain("Información almacenada");
    expect(texto).toContain("Generar copia de datos");
    expect(texto).toContain("Eliminación de datos");
    expect(texto).toContain("La eliminación completa aún no está disponible");
    expect(texto).toContain("No se ejecutó ningún borrado");
    expect(texto).not.toContain("Eliminar datos personales");
    expect(texto).not.toMatch(/archivar/i);
    expect(texto).not.toMatch(PROHIBIDOS);

    expect(texto.match(/Pedido en curso/g)).toHaveLength(1);
    expect(texto.match(/Saldo por cobrar/g)).toHaveLength(1);
    expect(texto.match(/Devolución pendiente/g)).toHaveLength(1);
    expect(texto).not.toContain("Envío pendiente");
    expect(texto).toContain("PED-ABC1");
    expect(texto).toContain("Ver pedido PED-ABC1");
    expect(texto).toContain(formatMoneyCents(50000, "MXN")!);
    expect(texto).toContain(formatMoneyCents(20000, "MXN")!);
    expect(texto).toContain("Hay una revisión pendiente");
    expect(texto).toContain("Hay información pendiente de revisar");
    expect(texto).toContain("Hay pedidos en borrador");
  });

  it("no expone motivos, fuentes, advertencias ni textos internos en la salida presentada", () => {
    const { texto } = render(pendientes);
    for (const interno of [
      "pedido_abierto",
      "envio_pendiente",
      "cobro_pendiente",
      "devolucion_pendiente",
      "motivo_interno_raro",
      "chats_medios_y_reenvios",
      "pedido_borrador_se_tratara_en_vista_previa",
      "texto interno de servidor",
      "Etiqueta técnica interna",
      "texto interno de retención",
      "texto interno de alcance",
    ]) {
      expect(texto).not.toContain(interno);
    }
  });

  it("muestra recuentos conocidos, no convierte desconocidos en cero ni importes ausentes en cifras", () => {
    const conDatos = render(
      vistaBase({
        conteos: {
          direcciones: 0,
          mensajes: 7,
          medios: 3,
          conversaciones: 1,
          lineasDePedido: 5,
          pagos: 2,
          devoluciones: 0,
          consentimientos: 4,
        },
        pedidos: {
          total: 1,
          puedeVerPedidos: true,
          pedidosOmitidos: false,
          bloqueantes: [
            {
              motivos: ["saldo_pendiente", "devolucion_pendiente"],
              folio: "PED-SIN1",
              estado: null,
              fecha: null,
              moneda: null,
              totalMinor: null,
              abonadoMinor: null,
              saldoMinor: null,
              devueltoMinor: null,
              devolucionPendienteMinor: null,
              enlace: null,
            },
          ],
          borradores: [],
          advertenciaBorrador: null,
        },
      })
    ).texto;
    expect(conDatos).toContain("Mensajes 7");
    expect(conDatos).toContain("Direcciones 0");
    expect(conDatos).toContain("Saldo por cobrar · Importe no disponible");
    expect(conDatos).toContain("Devolución pendiente · Importe no disponible");
    expect(conDatos).not.toMatch(/\$\s*\d/);

    const vacia = render(
      vistaBase({
        conteos: {} as Record<string, number>,
        pedidos: {
          total: 0,
          puedeVerPedidos: false,
          pedidosOmitidos: true,
          bloqueantes: [],
          borradores: [],
          advertenciaBorrador: null,
        },
      })
    ).texto;
    expect(vacia).toContain("Mensajes No disponible");
    expect(vacia).not.toContain("Mensajes 0");
    expect(vacia).toContain("no se puede confirmar que no haya otros pendientes");
    expect(vacia).not.toMatch(/no hay pendientes|sin pendientes/i);
    expect(vacia).toContain(
      "Pedidos, abonos y devoluciones: no incluidos por los permisos de quien generó la copia"
    );
    expect(vacia).not.toContain("pedidos propios (folio, fechas, importes, abonos y devoluciones)");
  });

  it("aviso de pedidos omitidos solo cuando la copia los omite, no cuando solo faltan permisos de detalle", () => {
    const ocultaDetalle = render(
      vistaBase({
        pedidos: {
          total: 1,
          puedeVerPedidos: false,
          pedidosOmitidos: false,
          bloqueantes: [],
          borradores: [],
          advertenciaBorrador: null,
        },
      })
    ).texto;
    expect(ocultaDetalle).not.toContain("Pedidos, abonos y devoluciones: no incluidos");
    expect(ocultaDetalle).toContain("pedidos propios (folio, fechas, importes, abonos y devoluciones)");

    const omite = render(
      vistaBase({
        pedidos: {
          total: 1,
          puedeVerPedidos: false,
          pedidosOmitidos: true,
          bloqueantes: [],
          borradores: [],
          advertenciaBorrador: null,
        },
      })
    ).texto;
    expect(omite).toContain("Pedidos, abonos y devoluciones: no incluidos");
    expect(omite).not.toContain("pedidos propios (folio, fechas, importes, abonos y devoluciones)");
    expect(omite).toContain("costos ni respaldos");
    expect(omite).not.toContain("costes");
  });

  it("generar copia: sin texto libre, motivo interno obligatorio, confirmación no preseleccionada y avisos", () => {
    const { html, texto } = render(pendientes);
    expect(texto).toContain("Copia parcial");
    expect(texto).toContain("Motivo interno del equipo");
    expect(texto).toContain("No se pide a la persona solicitante que justifique su petición");
    for (const etiqueta of Object.values(MOTIVOS_COPIA_ETIQUETAS)) {
      expect(texto).toContain(etiqueta);
    }
    expect(texto).toContain("PDF legible");
    expect(texto).toContain("JSON estructurado");
    expect(texto).toContain(TEXTO_CONFIRMACION_COPIA);
    expect(texto).toContain("canal seguro");
    expect(texto).toContain("verificaré que la copia la recibe la persona destinataria");
    expect(texto).toContain("Esta declaración la haces tú: el sistema no verifica automáticamente");
    expect(texto).toContain("No necesitas adjuntar documentos de identidad");
    expect(texto).toContain("el CRM no guarda identificadores adicionales");
    expect(texto).toContain("Las solicitudes adicionales requieren revisión");
    expect(texto).toContain("revisión separada para proteger a terceros");
    expect(texto).toContain("no son certificación ni cierre de una solicitud");
    expect(texto).toContain("no sustituye los derechos que correspondan");
    expect(texto).toContain("unidades menores (centavos)");
    expect(texto).toContain("moneda ISO-4217");
    expect(texto).toContain("fechas ISO 8601");
    expect(texto).toContain("No incluye mensajes, notas, adjuntos");
    expect(texto).toContain("No se envía automáticamente");

    // Sin selección inicial de motivo (solo el placeholder) y sin confirmación marcada: botón deshabilitado.
    expect(html).toContain('type="checkbox"');
    expect(html).not.toMatch(/type="checkbox"[^>]*checked/);
    expect(html).toMatch(/<option[^>]*value=""[^>]*selected/);
    expect(html).not.toMatch(/<option[^>]*value="(?!")[^"]+"[^>]*selected/);
    expect(html).not.toContain("<textarea");
    expect(html).not.toMatch(/<input[^>]*type="text"/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>.*Generar y descargar copia parcial/s);
  });

  it("con motivo y confirmación explícitos habilita generar; muestra estados sin filtrar errores", () => {
    const listo = render(pendientes, {
      formulario: formulario({ formato: "json", motivo: "solicitud_cliente", confirmacion: true }),
    });
    expect(listo.texto).toContain(MOTIVOS_COPIA_ETIQUETAS.solicitud_cliente);
    expect(listo.html).toMatch(/type="checkbox"[^>]*checked/);
    expect(listo.html).not.toMatch(/<button[^>]*disabled=""[^>]*>.*Generar y descargar copia parcial/s);

    const descargado = render(pendientes, {
      formulario: formulario({ motivo: "otro_autorizado", confirmacion: true }),
      descargado: true,
    });
    expect(descargado.texto).toContain("Copia parcial descargada en este dispositivo");

    const error = render(pendientes, { errorDescarga: "generico" });
    expect(error.texto).toContain("No se pudo generar la copia");
    expect(error.texto).not.toMatch(PROHIBIDOS);

    const errorPdf = render(pendientes, { errorDescarga: "caracteres_pdf" });
    expect(errorPdf.texto).toContain("caracteres que el PDF no puede mostrar sin cambiarlos");
    expect(errorPdf.texto).toContain("Elige JSON estructurado para descargar la copia");
    expect(errorPdf.texto).not.toMatch(PROHIBIDOS);
    expect(errorPdf.texto).not.toContain("pdf_caracter_no_soportado");

    const carga = render(null, { error: true });
    expect(carga.texto).toContain("No se pudieron cargar los datos de privacidad");
    expect(carga.texto).not.toMatch(PROHIBIDOS);
  });

  it("el contrato de confirmación es literal y enumera solo los cuatro motivos internos", () => {
    expect(CONFIRMACION_COPIA).toMatch(/^[a-z_]+$/);
    expect(Object.keys(MOTIVOS_COPIA_ETIQUETAS)).toEqual([
      "solicitud_cliente",
      "requerimiento_legal",
      "revision_administrativa",
      "otro_autorizado",
    ]);
  });
});
