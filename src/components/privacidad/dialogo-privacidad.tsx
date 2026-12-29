"use client";

import { LOCALE_NUMEROS } from "@/lib/region";
import { useEffect, useId, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Shield,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogoModal } from "@/components/ui/dialogo-modal";
import { formatMoneyCents } from "@/lib/money";
import { formatearFecha } from "@/lib/fechas";
import {
  CONFIRMACION_COPIA,
  DECLARACION_PEDIDOS_OMITIDOS,
  MOTIVOS_COPIA,
  MOTIVOS_COPIA_ETIQUETAS,
  TEXTO_CONFIRMACION_COPIA,
  type FormatoCopia,
  type MotivoCopia,
} from "@/lib/privacidad-exportacion";

type Bloqueo = { motivo: string; fuente?: string };
type PedidoBloqueante = {
  motivos: string[];
  folio: string | null;
  estado: string | null;
  fecha: string | null;
  moneda: string | null;
  totalMinor: number | null;
  abonadoMinor: number | null;
  saldoMinor: number | null;
  devueltoMinor: number | null;
  devolucionPendienteMinor: number | null;
  enlace: string | null;
};
export type VistaPrivacidad = {
  ejecucionDisponible: false;
  mensajeEjecucion: string;
  evaluacion: {
    resultado: "bloqueado" | "candidato_a_ensayo_sintetico";
    bloqueos: Bloqueo[];
    advertencias: string[];
  };
  pedidos: {
    total: number;
    puedeVerPedidos: boolean;
    pedidosOmitidos: boolean;
    bloqueantes: PedidoBloqueante[];
    borradores: Array<{ folio: string | null; fecha: string | null; enlace: string | null }>;
    advertenciaBorrador: string | null;
  };
  conteos: Record<string, number>;
  consentimiento: { eventos: number; bajaVigente: boolean };
  fuentes: Array<{ fuente: string; etiqueta: string; revision: string; conocido: boolean; conteo: number | null }>;
  retencion: { estado: string; respaldos: string };
  alcanceExportacion: {
    descripcion: string;
    incluye: string[];
    excluye: string[];
    advertencia: string;
    esCopiaParcial?: boolean;
    comoLeer?: { importes: string; moneda: string; fechas: string };
  };
};

export type FormularioCopia = {
  formato: FormatoCopia;
  motivo: MotivoCopia | "";
  confirmacion: boolean;
};

export type ErrorDescargaCopia = "ninguno" | "generico" | "caracteres_pdf";

const FORMULARIO_INICIAL: FormularioCopia = {
  formato: "pdf",
  motivo: "",
  confirmacion: false,
};

const MOTIVO_PEDIDO: Record<string, string> = {
  pedido_en_curso: "Pedido en curso",
  saldo_pendiente: "Saldo por cobrar",
  devolucion_pendiente: "Devolución pendiente",
};

const ESTADO_PEDIDO: Record<string, string> = {
  borrador: "Borrador",
  confirmado: "Confirmado",
  preparando: "Preparando",
  entregado: "Entregado",
  cancelado: "Cancelado",
};

const MOTIVOS_DE_PEDIDO = new Set([
  "pedido_abierto",
  "envio_pendiente",
  "cobro_pendiente",
  "devolucion_pendiente",
]);

function fecha(iso: string | null): string {
  if (!iso) return "—";
  return formatearFecha(iso) || "—";
}

function numeroConocido(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isFinite(valor) && valor >= 0;
}

function importeDisponible(
  minor: number | null | undefined,
  moneda: string | null | undefined,
  permitido: boolean
): string | null {
  if (!permitido || !moneda || !/^[A-Z]{3}$/.test(moneda) || !numeroConocido(minor)) {
    return null;
  }
  return formatMoneyCents(minor, moneda);
}

function textoPendiente(b: Bloqueo): string {
  switch (b.motivo) {
    case "cita_pendiente":
      return "Cita agendada pendiente";
    case "situacion_operativa_sin_revisar":
      return "Hay situaciones operativas por revisar";
    case "otra_operacion_pendiente":
      return "Otra operación pendiente";
    case "retencion_por_determinar":
      return "Falta definir cuánto tiempo conservar los datos";
    case "retencion_impide_el_borrado":
      return "La conservación de datos impide eliminar por ahora";
    case "baja_sin_continuidad":
      return "Hay una baja promocional vigente por revisar";
    case "baja_sin_revisar":
      return "Hay una baja promocional por revisar";
    case "fuente_sin_revisar":
      return "Hay información pendiente de revisar";
    case "riesgo_de_identificacion_o_reingreso":
      return "Hay información que podría permitir identificar al cliente o volver a introducir sus datos";
    default:
      return "Hay una revisión pendiente";
  }
}

function textoTamano(valor: unknown): string {
  if (!numeroConocido(valor)) return "No disponible";
  return new Intl.NumberFormat(LOCALE_NUMEROS).format(valor);
}

export function ContenidoPrivacidad({
  vista,
  idBase,
  formulario = FORMULARIO_INICIAL,
  onCambiarFormulario,
  cargando = false,
  error = false,
  generando = false,
  descargado = false,
  errorDescarga = "ninguno",
  onCerrar,
  onEnviar,
}: {
  vista: VistaPrivacidad | null;
  idBase: string;
  formulario?: FormularioCopia;
  onCambiarFormulario?: (cambio: Partial<FormularioCopia>) => void;
  cargando?: boolean;
  error?: boolean;
  generando?: boolean;
  descargado?: boolean;
  errorDescarga?: ErrorDescargaCopia;
  onCerrar: () => void;
  onEnviar: () => void;
}) {
  const verPedidos = Boolean(vista?.pedidos.puedeVerPedidos);
  const omitirPedidos = Boolean(vista?.pedidos.pedidosOmitidos);
  const pedidosBloqueantes = vista?.pedidos.bloqueantes ?? [];

  const clavesDePedido = new Set(
    (vista?.evaluacion.bloqueos ?? [])
      .map((b) => b.motivo)
      .filter((m) => MOTIVOS_DE_PEDIDO.has(m))
  );
  const pendientesGenerales = Array.from(
    new Set(
      (vista?.evaluacion.bloqueos ?? [])
        .filter((b) => !MOTIVOS_DE_PEDIDO.has(b.motivo))
        .map(textoPendiente)
    )
  );
  if (clavesDePedido.size > 0 && pedidosBloqueantes.length === 0) {
    pendientesGenerales.push("Hay pedidos pendientes por revisar");
  }
  const hayPendientes = pedidosBloqueantes.length > 0 || pendientesGenerales.length > 0;
  const datosIncompletos = vista
    ? vista.fuentes.some(
        (f) => !f.conocido || f.revision === "sin_revisar" || f.revision === "rastro_sin_resolver"
      )
    : true;
  const hayBorradores =
    Boolean(vista?.pedidos.advertenciaBorrador) || (vista?.pedidos.borradores.length ?? 0) > 0;

  const filasDatos: Array<{ etiqueta: string; valor: unknown }> = vista
    ? [
        { etiqueta: "Direcciones", valor: vista.conteos.direcciones },
        { etiqueta: "Mensajes", valor: vista.conteos.mensajes },
        { etiqueta: "Archivos adjuntos", valor: vista.conteos.medios },
        { etiqueta: "Conversaciones", valor: vista.conteos.conversaciones },
        { etiqueta: "Pedidos", valor: vista.pedidos.total },
        { etiqueta: "Productos en pedidos", valor: vista.conteos.lineasDePedido },
        { etiqueta: "Pagos", valor: vista.conteos.pagos },
        { etiqueta: "Devoluciones", valor: vista.conteos.devoluciones },
        { etiqueta: "Consentimientos", valor: vista.conteos.consentimientos },
      ]
    : [];

  const puedeGenerar = Boolean(
    vista && formulario.motivo && formulario.confirmacion && !generando
  );

  function cambiar(cambio: Partial<FormularioCopia>) {
    onCambiarFormulario?.(cambio);
  }

  return (
    <>
      <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <p className="kicker text-text-3">Privacidad</p>
          <h2 id={idBase} className="mt-1 text-xl font-bold tracking-[-0.02em] text-foreground">
            Privacidad y datos
          </h2>
          <p className="mt-1 text-[13px] text-text-2">
            Información almacenada, copia parcial y situación de eliminación.
          </p>
        </div>
        <button
          type="button"
          onClick={onCerrar}
          aria-label="Cerrar privacidad y datos"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-border-strong bg-background text-text-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {cargando && !vista && !error && (
          <p role="status" aria-live="polite" className="text-sm text-text-2">
            Cargando datos de privacidad…
          </p>
        )}
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-danger-soft bg-danger-tint p-4 text-sm text-danger-text"
          >
            No se pudieron cargar los datos de privacidad. Inténtalo de nuevo más tarde.
          </div>
        )}
        {vista && (
          <div className="flex flex-col gap-4">
            <div
              role="note"
              className="flex gap-2.5 rounded-xl border border-warning-soft bg-warning-tint p-3.5 text-sm text-foreground"
            >
              <AlertTriangle className="mt-0.5 h-[18px] w-[18px] shrink-0 text-warning-text" aria-hidden />
              <div className="min-w-0">
                <p className="font-semibold">La eliminación completa aún no está disponible</p>
                <p className="mt-1 text-text-2">
                  Aquí puedes revisar la información almacenada, generar una copia parcial y
                  consultar las solicitudes pendientes. Las solicitudes adicionales requieren revisión.
                </p>
              </div>
            </div>

            <section aria-labelledby={`${idBase}-info`} className="rounded-xl border border-border bg-card p-4">
              <h3 id={`${idBase}-info`} className="text-base font-bold text-foreground">
                Información almacenada
              </h3>
              <h4 className="mt-3 text-sm font-bold text-foreground">Qué tiene pendiente</h4>
              {pedidosBloqueantes.length > 0 && (
                <ul className="mt-2 flex list-none flex-col gap-2.5 p-0">
                  {pedidosBloqueantes.map((p, i) => {
                    const motivos = Array.from(new Set(p.motivos));
                    const total = importeDisponible(p.totalMinor, p.moneda, verPedidos);
                    const estado = verPedidos && p.estado ? ESTADO_PEDIDO[p.estado] : null;
                    return (
                      <li key={i} className="rounded-xl border border-border-strong p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[13px] font-bold text-foreground">
                            {verPedidos && p.folio ? p.folio : "Pedido"}
                          </span>
                          {estado && (
                            <span className="rounded-full border border-warning-soft bg-warning-tint px-2.5 py-0.5 text-xs font-semibold text-warning-text">
                              {estado}
                            </span>
                          )}
                          {verPedidos && p.fecha && (
                            <span className="text-xs text-text-2">{fecha(p.fecha)}</span>
                          )}
                          {total && <span className="text-xs text-text-2">{total}</span>}
                        </div>
                        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-[13px] text-foreground">
                          {motivos.map((m) => {
                            const etiqueta = MOTIVO_PEDIDO[m] ?? "Pendiente por revisar";
                            const importe =
                              m === "saldo_pendiente"
                                ? importeDisponible(p.saldoMinor, p.moneda, verPedidos)
                                : m === "devolucion_pendiente"
                                  ? importeDisponible(p.devolucionPendienteMinor, p.moneda, verPedidos)
                                  : null;
                            const sinImporte =
                              m === "saldo_pendiente" || m === "devolucion_pendiente";
                            return (
                              <li key={m}>
                                {etiqueta}
                                {importe && <> · {importe}</>}
                                {sinImporte && !importe && <> · Importe no disponible</>}
                              </li>
                            );
                          })}
                        </ul>
                        {verPedidos && p.enlace && (
                          <Link
                            href={p.enlace}
                            className="mt-2 inline-flex min-h-8 items-center gap-1.5 text-[13px] font-bold text-brand-text underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            Ver pedido{p.folio ? ` ${p.folio}` : ""}
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              {!verPedidos && pedidosBloqueantes.length > 0 && (
                <p className="mt-2 text-[13px] text-text-2">
                  No tienes permiso para ver el detalle ni abrir los pedidos.
                </p>
              )}
              {pendientesGenerales.length > 0 && (
                <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-[13px] text-foreground">
                  {pendientesGenerales.map((texto, i) => (
                    <li key={`${texto}-${i}`}>{texto}</li>
                  ))}
                </ul>
              )}
              {hayBorradores && (
                <p className="mt-2 rounded-lg border border-border-strong bg-subtle p-3 text-[13px] text-text-2">
                  Hay pedidos en borrador. Solo se muestran como aviso; no bloquean ni se modifican.
                </p>
              )}
              {!hayPendientes && (
                <p className="mt-2 text-[13px] text-text-2">
                  {datosIncompletos
                    ? "No aparece nada pendiente en lo que ya se pudo revisar. Aún falta información por revisar, así que no se puede confirmar que no haya otros pendientes."
                    : "No aparece nada pendiente en los datos revisados. Aun así, la eliminación de datos todavía no está disponible."}
                </p>
              )}

              <h4 className="mt-4 text-sm font-bold text-foreground">Datos del cliente</h4>
              <dl className="mt-2 grid gap-x-6 gap-y-2 text-[13px] sm:grid-cols-2">
                {filasDatos.map((fila) => (
                  <div key={fila.etiqueta} className="flex items-baseline justify-between gap-3 border-b border-border pb-1.5">
                    <dt className="text-text-2">{fila.etiqueta}</dt>
                    <dd className="font-semibold text-foreground">{textoTamano(fila.valor)}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 text-xs text-text-2">
                Recuentos de los datos disponibles. Lo que aún no se puede revisar se muestra como «No disponible», no como cero.
              </p>
            </section>

            <section aria-labelledby={`${idBase}-copia`} className="rounded-xl border border-border bg-card p-4">
              <p className="kicker text-text-3">Copia parcial</p>
              <h3 id={`${idBase}-copia`} className="mt-1 text-base font-bold text-foreground">
                Generar copia de datos
              </h3>
              <p className="mt-1 text-[13px] text-text-2">
                {vista.alcanceExportacion.descripcion} Mensajes, adjuntos y otros datos pueden
                requerir revisión separada para proteger a terceros.
              </p>
              <div className="mt-2 rounded-lg border border-border-strong bg-subtle p-3 text-[12.5px] text-text-2">
                <p>
                  {omitirPedidos
                    ? "Incluye perfil, direcciones del contacto y consentimientos. No incluye mensajes, notas, adjuntos, direcciones copiadas en pedidos, terceros, secretos, costos ni respaldos."
                    : "Incluye perfil, direcciones del contacto, consentimientos y pedidos propios (folio, fechas, importes, abonos y devoluciones). No incluye mensajes, notas, adjuntos, direcciones copiadas en pedidos, terceros, secretos, costos ni respaldos."}
                </p>
                {omitirPedidos && (
                  <p className="mt-1.5 font-semibold text-warning-text">
                    {DECLARACION_PEDIDOS_OMITIDOS}.
                  </p>
                )}
                <p className="mt-1.5">
                  Las solicitudes adicionales requieren revisión. PDF y JSON son formatos de
                  archivo: no son certificación ni cierre de una solicitud, y esta copia no
                  sustituye los derechos que correspondan.
                </p>
                {vista.alcanceExportacion.comoLeer && (
                  <p className="mt-1.5">
                    El JSON usa importes en unidades menores (centavos), moneda ISO-4217 en cada
                    pedido y fechas ISO 8601 UTC.
                  </p>
                )}
                <p className="mt-1.5">
                  Entrega la copia por un canal seguro y verifica que la recibe la persona
                  destinataria. No se envía automáticamente.
                </p>
                <details className="mt-2">
                  <summary className="cursor-pointer font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    Detalle de qué incluye y qué omite
                  </summary>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <div>
                      <p className="font-semibold text-foreground">Incluye</p>
                      <ul className="mt-1 flex list-disc flex-col gap-1 pl-4">
                        {vista.alcanceExportacion.incluye.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="font-semibold text-foreground">Omite</p>
                      <ul className="mt-1 flex list-disc flex-col gap-1 pl-4">
                        {vista.alcanceExportacion.excluye.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </details>
              </div>

              <form
                className="mt-3 flex flex-col gap-3"
                onSubmit={(ev) => {
                  ev.preventDefault();
                  if (puedeGenerar) onEnviar();
                }}
              >
                <fieldset>
                  <legend className="text-[13px] font-bold text-foreground">Formato de archivo</legend>
                  <div className="mt-1.5 flex flex-wrap gap-4 text-[13px] text-foreground">
                    <label className="flex min-h-11 cursor-pointer items-center gap-2">
                      <input
                        type="radio"
                        name={`${idBase}-formato`}
                        value="pdf"
                        checked={formulario.formato === "pdf"}
                        onChange={() => cambiar({ formato: "pdf" })}
                      />
                      PDF legible
                    </label>
                    <label className="flex min-h-11 cursor-pointer items-center gap-2">
                      <input
                        type="radio"
                        name={`${idBase}-formato`}
                        value="json"
                        checked={formulario.formato === "json"}
                        onChange={() => cambiar({ formato: "json" })}
                      />
                      JSON estructurado
                    </label>
                  </div>
                </fieldset>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`${idBase}-motivo`} className="text-[13px] font-bold text-foreground">
                    Motivo interno del equipo
                  </label>
                  <select
                    id={`${idBase}-motivo`}
                    required
                    value={formulario.motivo}
                    onChange={(ev) =>
                      cambiar({ motivo: ev.target.value as MotivoCopia | "" })
                    }
                    className="min-h-11 w-full rounded-lg border border-border-strong bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="" disabled>
                      Elige un motivo interno
                    </option>
                    {MOTIVOS_COPIA.map((m) => (
                      <option key={m} value={m}>
                        {MOTIVOS_COPIA_ETIQUETAS[m]}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-text-2">
                    Es una clasificación interna del negocio. No se pide a la persona solicitante
                    que justifique su petición.
                  </p>
                </div>

                <label className="flex items-start gap-2.5 rounded-lg border border-border-strong bg-background p-3 text-[13px] text-foreground">
                  <input
                    type="checkbox"
                    checked={formulario.confirmacion}
                    onChange={(ev) => cambiar({ confirmacion: ev.target.checked })}
                    className="mt-1 h-4 w-4 shrink-0"
                  />
                  <span>{TEXTO_CONFIRMACION_COPIA}</span>
                </label>
                <p className="text-xs text-text-2">
                  Esta declaración la haces tú: el sistema no verifica automáticamente la identidad,
                  la representación ni la autorización. No necesitas adjuntar documentos de
                  identidad y el CRM no guarda identificadores adicionales.
                </p>

                <div className="flex flex-wrap items-center gap-3">
                  <Button type="submit" disabled={!puedeGenerar}>
                    <Download className="h-4 w-4" aria-hidden />
                    {generando ? "Generando…" : "Generar y descargar copia parcial"}
                  </Button>
                  {descargado && (
                    <p role="status" className="flex items-center gap-1.5 text-xs font-semibold text-success-text">
                      <CheckCircle2 className="h-4 w-4" aria-hidden />
                      Copia parcial descargada en este dispositivo; no se envió automáticamente.
                    </p>
                  )}
                  {errorDescarga !== "ninguno" && (
                    <p role="alert" className="text-xs font-semibold text-danger-text">
                      {errorDescarga === "caracteres_pdf"
                        ? "Este contacto tiene caracteres que el PDF no puede mostrar sin cambiarlos. Elige JSON estructurado para descargar la copia."
                        : "No se pudo generar la copia. Inténtalo de nuevo."}
                    </p>
                  )}
                </div>
              </form>
            </section>

            <section aria-labelledby={`${idBase}-eliminacion`} className="rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Shield className="h-4 w-4 text-text-3" aria-hidden />
                <h3 id={`${idBase}-eliminacion`} className="text-base font-bold text-foreground">
                  Eliminación de datos
                </h3>
                <span
                  role="status"
                  className="rounded-full border border-border-strong bg-subtle px-2.5 py-0.5 text-xs font-semibold text-text-2"
                >
                  No disponible
                </span>
              </div>
              <p className="mt-2 text-[13px] text-text-2">
                La eliminación completa de los datos de un cliente todavía no está disponible.
                No se ejecutó ningún borrado y no hay envío ni borrado automático.
              </p>
            </section>
          </div>
        )}
      </div>

      <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-background px-5 py-3">
        <Button variant="ghost" onClick={onCerrar}>Cerrar</Button>
      </footer>
    </>
  );
}

export function DialogoPrivacidad({
  contactId,
  onCerrar,
}: {
  contactId: string;
  onCerrar: () => void;
}) {
  const idTitulo = useId();
  const [vista, setVista] = useState<VistaPrivacidad | null>(null);
  const [error, setError] = useState(false);
  const [formulario, setFormulario] = useState<FormularioCopia>(FORMULARIO_INICIAL);
  const [generando, setGenerando] = useState(false);
  const [descargado, setDescargado] = useState(false);
  const [errorDescarga, setErrorDescarga] = useState<ErrorDescargaCopia>("ninguno");

  useEffect(() => {
    let vigente = true;
    fetch(`/api/contacts/${encodeURIComponent(contactId)}/privacidad`, { cache: "no-store" })
      .then(async (r) => (r.ok ? ((await r.json()) as VistaPrivacidad) : null))
      .then((v) => {
        if (!vigente) return;
        if (v) setVista(v);
        else setError(true);
      })
      .catch(() => { if (vigente) setError(true); });
    return () => { vigente = false; };
  }, [contactId]);

  async function generar() {
    if (!formulario.motivo || !formulario.confirmacion || generando) return;
    setGenerando(true);
    setDescargado(false);
    setErrorDescarga("ninguno");
    try {
      const r = await fetch(`/api/contacts/${encodeURIComponent(contactId)}/privacidad/export`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          formato: formulario.formato,
          motivo: formulario.motivo,
          confirmacion: CONFIRMACION_COPIA,
        }),
      });
      if (!r.ok) {
        let codigo: unknown = null;
        try {
          const cuerpo = (await r.json()) as { error?: { code?: unknown } };
          codigo = cuerpo?.error?.code ?? null;
        } catch {
          codigo = null;
        }
        setErrorDescarga(codigo === "pdf_caracter_no_soportado" ? "caracteres_pdf" : "generico");
        return;
      }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = formulario.formato === "pdf" ? "datos-personales.pdf" : "datos-personales.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setDescargado(true);
    } catch {
      setErrorDescarga("generico");
    } finally {
      setGenerando(false);
    }
  }

  return (
    <DialogoModal
      etiquetadoPor={idTitulo}
      onCerrar={onCerrar}
      scrollEnPanel={false}
      className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden"
    >
      <ContenidoPrivacidad
        vista={vista}
        idBase={idTitulo}
        formulario={formulario}
        onCambiarFormulario={(cambio) => setFormulario((prev) => ({ ...prev, ...cambio }))}
        cargando={!vista && !error}
        error={error}
        generando={generando}
        descargado={descargado}
        errorDescarga={errorDescarga}
        onCerrar={onCerrar}
        onEnviar={() => void generar()}
      />
    </DialogoModal>
  );
}
