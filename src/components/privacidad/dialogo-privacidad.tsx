"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  ShieldAlert,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogoModal } from "@/components/ui/dialogo-modal";
import { formatMoneyCents } from "@/lib/money";
import { formatearFecha } from "@/lib/fechas";

export type ModoPrivacidad = "exportar" | "eliminar";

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
type Vista = {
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
    bloqueantes: PedidoBloqueante[];
    borradores: Array<{ folio: string | null; fecha: string | null; enlace: string | null }>;
    advertenciaBorrador: string | null;
  };
  conteos: Record<string, number>;
  consentimiento: { eventos: number; bajaVigente: boolean };
  fuentes: Array<{ fuente: string; etiqueta: string; revision: string; conocido: boolean; conteo: number | null }>;
  retencion: { estado: string; respaldos: string };
  propuesta: {
    eliminar: string[];
    desvincular: string[];
    conservar: string[];
    sinGarantia: string[];
  };
  alcanceExportacion: { descripcion: string; incluye: string[]; excluye: string[]; advertencia: string };
};

const MOTIVOS: Record<string, string> = {
  pedido_abierto: "Pedido en curso (confirmado o preparando)",
  envio_pendiente: "Envío pendiente",
  cobro_pendiente: "Saldo pendiente de cobro",
  devolucion_pendiente: "Devolución pendiente",
  situacion_operativa_sin_revisar: "Situación operativa sin revisar (desconocido)",
  otra_operacion_pendiente: "Otra operación abierta",
  cita_pendiente: "Cita real agendada",
  retencion_por_determinar: "Retención pendiente de decisión",
  retencion_impide_el_borrado: "La retención impide el borrado",
  baja_sin_continuidad: "Baja vigente sin supresión duradera aprobada",
  baja_sin_revisar: "Baja promocional sin revisar",
};

const ELIMINAR: Record<string, string> = {
  identidad_ficha_direcciones_y_notas_del_contacto:
    "Nombre, teléfono, identidad de canal, notas, ficha y direcciones del contacto.",
  leads_e_historial_identificable: "Leads e historial identificable.",
  chats_medios_propios_y_datos_de_atribucion:
    "Conversaciones, mensajes, adjuntos, notas internas y atribución propios.",
  citas_cerradas_datos_personales_y_ofertas_de_agenda: "Citas personales y ofertas de agenda.",
  historial_identificable_de_consentimiento_sin_perder_bajas:
    "Historial identificable de consentimiento (sin perder bajas).",
  copias_locales_identificables_con_tratamiento_verificado:
    "Copias locales identificables con tratamiento verificado.",
  copias_de_direccion_y_notas_de_pedidos: "Copias de dirección y notas dentro de pedidos.",
  referencias_y_motivos_personales_en_pagos_y_devoluciones:
    "Referencias y motivos libres en pagos y devoluciones.",
};

const CONSERVAR: Record<string, string> = {
  auditoria_existente_sujeta_a_revision_de_enlaces:
    "Auditoría existente (sujeta a revisión de enlaces).",
  exclusion_promocional_sin_historial_identificable:
    "Exclusión promocional sin historial identificable.",
  pedidos_y_hechos_comerciales_permitidos: "Pedidos y hechos comerciales permitidos.",
  importes_lineas_costos_impuestos_y_descuentos_permitidos:
    "Importes, líneas, costos, impuestos y descuentos permitidos (no se declara anónimo).",
  movimientos_abonos_y_devoluciones_sin_datos_personales:
    "Movimientos, abonos y devoluciones sin datos personales.",
};

const SIN_GARANTIA: Record<string, string> = {
  respaldos_y_restauraciones_del_operador: "Respaldos y restauraciones del operador (hasta caducar).",
  impresiones_y_archivos_descargados: "Impresiones y archivos ya descargados.",
  canales_y_transportistas: "Meta/Zernio y transportistas.",
  calendarios_externos: "Calendarios externos.",
  cerebro_y_proveedor_llm: "Cerebro conectado y proveedor LLM.",
};

const INCLUYE: Record<string, string> = {
  perfil_del_contacto: "Perfil del contacto (nombre, canal, origen y fechas).",
  vias_de_contacto_e_identidad_de_canal: "Teléfono, identidad de canal y BSUID si existe.",
  direcciones_de_entrega: "Direcciones de entrega del contacto.",
  consentimientos_y_bajas_registrados: "Consentimientos y bajas registrados.",
  pedidos_con_importes_abonos_y_devoluciones:
    "Pedidos propios: folio, estado, fechas, importes, abonos y devoluciones.",
  lineas_de_pedido_sin_costos: "Líneas de pedido (SKU, nombre, cantidad, precio e impuesto), sin costos.",
};

const EXCLUYE: Record<string, string> = {
  mensajes_y_conversaciones: "Mensajes y conversaciones.",
  notas_internas_del_equipo: "Notas internas del equipo.",
  notas_y_ficha_libre_del_contacto: "Notas y ficha libre del contacto (texto no verificable).",
  nota_libre_de_consentimiento: "Nota libre del consentimiento (texto no verificable).",
  notas_y_motivos_libres_de_pedidos_pagos_y_devoluciones:
    "Notas y motivos libres de pedidos, pagos y devoluciones.",
  referencias_de_pago_y_claves_de_idempotencia: "Referencias de pago y claves de idempotencia.",
  costos_margenes_y_autorizaciones_internas: "Costos, márgenes y autorizaciones internas.",
  datos_de_terceros_empleados_y_otros_contactos:
    "Datos de terceros, empleados y otros contactos.",
  adjuntos_y_medios_privados: "Adjuntos y medios privados.",
  secretos_tokens_y_payloads_crudos: "Secretos, tokens y payloads crudos.",
  respaldos_instantaneas_y_sistemas_externos: "Respaldos, instantáneas y sistemas externos.",
  canjes_y_promociones: "Canjes y promociones.",
};

const REVISION: Record<string, string> = {
  sin_rastros: "Sin rastros",
  tratamiento_verificado: "Tratamiento verificado",
  sin_revisar: "Sin revisar (desconocido)",
  rastro_sin_resolver: "Rastro pendiente de tratar",
};

function fecha(iso: string | null): string {
  if (!iso) return "—";
  return formatearFecha(iso) || "—";
}

function motivoPedido(m: string): string {
  if (m === "pedido_en_curso") return "Pedido en curso";
  if (m === "saldo_pendiente") return "Saldo pendiente de cobro";
  if (m === "devolucion_pendiente") return "Devolución pendiente";
  return m;
}

function textoBloqueo(b: Bloqueo): string {
  if (b.motivo === "fuente_sin_revisar") return `Fuente sin revisar: ${b.fuente ?? ""}`;
  if (b.motivo === "riesgo_de_identificacion_o_reingreso") {
    return `Rastro o riesgo de reingreso pendiente: ${b.fuente ?? ""}`;
  }
  return MOTIVOS[b.motivo] ?? b.motivo;
}

export function DialogoPrivacidad({
  contactId,
  modoInicial,
  onCerrar,
}: {
  contactId: string;
  modoInicial: ModoPrivacidad;
  onCerrar: () => void;
}) {
  const idTitulo = useId();
  const [vista, setVista] = useState<Vista | null>(null);
  const [error, setError] = useState(false);
  const [descargando, setDescargando] = useState(false);
  const [descargado, setDescargado] = useState(false);
  const [errorDescarga, setErrorDescarga] = useState(false);

  useEffect(() => {
    let vigente = true;
    fetch(`/api/contacts/${encodeURIComponent(contactId)}/privacidad`, { cache: "no-store" })
      .then(async (r) => (r.ok ? ((await r.json()) as Vista) : null))
      .then((v) => {
        if (!vigente) return;
        if (v) setVista(v);
        else setError(true);
      })
      .catch(() => { if (vigente) setError(true); });
    return () => { vigente = false; };
  }, [contactId]);

  async function descargar() {
    if (descargando) return;
    setDescargando(true);
    setErrorDescarga(false);
    try {
      const r = await fetch(`/api/contacts/${encodeURIComponent(contactId)}/privacidad/export`, {
        cache: "no-store",
      });
      if (!r.ok) {
        setErrorDescarga(true);
        return;
      }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "datos-personales.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setDescargado(true);
    } catch {
      setErrorDescarga(true);
    } finally {
      setDescargando(false);
    }
  }

  const modo: ModoPrivacidad = modoInicial;

  return (
    <DialogoModal
      etiquetadoPor={idTitulo}
      onCerrar={onCerrar}
      scrollEnPanel={false}
      className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden"
    >
      <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <p className="kicker text-text-3">Privacidad · datos personales</p>
          <h2 id={idTitulo} className="mt-1 text-xl font-bold tracking-[-0.02em] text-foreground">
            {modo === "exportar" ? "Exportar datos personales" : "Eliminar datos personales"}
          </h2>
          <p className="mt-1 text-[13px] text-text-2">
            Vista previa real conectada a los datos del servidor. Sin caché y sin ejecutar borrados.
          </p>
        </div>
        <button
          type="button"
          onClick={onCerrar}
          aria-label="Cerrar privacidad y datos personales"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-border-strong bg-background text-text-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {!vista && !error && (
          <p role="status" aria-live="polite" className="text-sm text-text-2">
            Cargando evaluación de privacidad…
          </p>
        )}
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-danger-soft bg-danger-tint p-4 text-sm text-danger-text"
          >
            No se pudo cargar la evaluación de privacidad. Inténtalo de nuevo más tarde.
          </div>
        )}
        {vista && (
          <div className="flex flex-col gap-4">
            <div
              role="note"
              className={modo === "eliminar"
                ? "flex gap-2.5 rounded-xl border border-danger-soft bg-danger-tint p-3.5 text-sm text-foreground"
                : "flex gap-2.5 rounded-xl border border-warning-soft bg-warning-tint p-3.5 text-sm text-foreground"}
            >
              <AlertTriangle className="mt-0.5 h-[18px] w-[18px] shrink-0 text-warning-text" aria-hidden />
              <div className="min-w-0">
                <p className="font-semibold">
                  {modo === "eliminar"
                    ? "La eliminación todavía no se puede completar"
                    : "Exportación acotada, no es una exportación legal completa"}
                </p>
                <p className="mt-1 text-text-2">
                  {modo === "eliminar" ? vista.mensajeEjecucion : vista.alcanceExportacion.advertencia}
                </p>
              </div>
            </div>

            <section aria-labelledby={`${idTitulo}-evaluacion`} className="rounded-xl border border-border bg-card p-4">
              <h3 id={`${idTitulo}-evaluacion`} className="text-base font-bold text-foreground">
                Evaluación previa
              </h3>
              <p className="mt-1 text-sm text-text-2">
                {vista.evaluacion.resultado === "bloqueado"
                  ? "Hay bloqueos acumulados. Ninguno se puede omitir ni saltar."
                  : "Sin bloqueos operativos en esta evaluación; aun así no hay ejecutor de borrado y la retención sigue pendiente de decisión."}
              </p>
              {vista.evaluacion.bloqueos.length > 0 && (
                <ul className="mt-3 flex list-disc flex-col gap-1 pl-5 text-[13.5px] text-foreground">
                  {vista.evaluacion.bloqueos.map((b, i) => (
                    <li key={`${b.motivo}-${b.fuente ?? ""}-${i}`}>{textoBloqueo(b)}</li>
                  ))}
                </ul>
              )}
              {vista.pedidos.advertenciaBorrador && (
                <div className="mt-3 rounded-lg border border-warning-soft bg-warning-tint p-3 text-[13px] text-text-2">
                  <p className="font-semibold text-warning-text">Advertencia de pedido en borrador (no bloquea)</p>
                  <p className="mt-1">
                    Un borrador por sí solo solo advierte. No se decide ni se ejecuta su descarte en esta vista previa.
                  </p>
                  {vista.pedidos.borradores.length > 0 && (
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {vista.pedidos.borradores.map((b, i) => (
                        <li key={i} className="rounded-full border border-border-strong bg-background px-2.5 py-1 font-mono text-xs font-semibold text-foreground">
                          {b.folio ?? "Borrador"}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </section>

            <section aria-labelledby={`${idTitulo}-pedidos`} className="rounded-xl border border-border bg-card p-4">
              <h3 id={`${idTitulo}-pedidos`} className="text-base font-bold text-foreground">
                Pedidos bloqueantes
              </h3>
              <p className="mt-1 text-[13px] text-text-2">
                {vista.pedidos.total === 0
                  ? "Este contacto no tiene pedidos registrados."
                  : `${vista.pedidos.total} ${vista.pedidos.total === 1 ? "pedido registrado" : "pedidos registrados"}; ${vista.pedidos.bloqueantes.length} ${vista.pedidos.bloqueantes.length === 1 ? "bloquea" : "bloquean"}.`}
                {!vista.pedidos.puedeVerPedidos && vista.pedidos.bloqueantes.length > 0 && (
                  <> No tienes permiso para ver el detalle ni abrir los pedidos.</>
                )}
              </p>
              {vista.pedidos.bloqueantes.length > 0 && (
                <ul className="mt-3 flex list-none flex-col gap-2.5 p-0">
                  {vista.pedidos.bloqueantes.map((p, i) => (
                    <li key={i} className="rounded-xl border border-border-strong p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[13px] font-bold text-foreground">
                          {p.folio ?? "Pedido"}
                        </span>
                        {p.estado && (
                          <span className="rounded-full border border-danger-soft bg-danger-tint px-2.5 py-0.5 text-xs font-semibold text-danger-text">
                            {p.estado}
                          </span>
                        )}
                        {p.fecha && <span className="text-xs text-text-2">{fecha(p.fecha)}</span>}
                        {p.moneda && p.totalMinor != null && (
                          <span className="text-xs text-text-2">
                            {formatMoneyCents(p.totalMinor, p.moneda)}
                          </span>
                        )}
                      </div>
                      <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-[13px] text-foreground">
                        {p.motivos.map((m) => (
                          <li key={m}>
                            {motivoPedido(m)}
                            {m === "saldo_pendiente" && p.saldoMinor != null && p.moneda && (
                              <> · {formatMoneyCents(p.saldoMinor, p.moneda)}</>
                            )}
                            {m === "devolucion_pendiente" && p.devolucionPendienteMinor != null && p.moneda && (
                              <> · {formatMoneyCents(p.devolucionPendienteMinor, p.moneda)}</>
                            )}
                          </li>
                        ))}
                      </ul>
                      {p.enlace && (
                        <Link
                          href={p.enlace}
                          className="mt-2 inline-flex min-h-8 items-center gap-1.5 text-[13px] font-bold text-brand-text underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          Ver pedido {p.folio}
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {modo === "exportar" && (
              <section aria-labelledby={`${idTitulo}-alcance`} className="rounded-xl border border-border bg-card p-4">
                <h3 id={`${idTitulo}-alcance`} className="text-base font-bold text-foreground">
                  Qué incluye y qué omite la exportación
                </h3>
                <p className="mt-1 text-[13px] text-text-2">{vista.alcanceExportacion.descripcion}</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-success-soft bg-success-tint p-3">
                    <h4 className="text-[13px] font-bold text-success-text">Incluye</h4>
                    <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-4 text-[13px] text-text-2">
                      {vista.alcanceExportacion.incluye.map((k) => (
                        <li key={k}>{INCLUYE[k] ?? k}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-lg border border-border-strong bg-subtle p-3">
                    <h4 className="text-[13px] font-bold text-foreground">Omite</h4>
                    <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-4 text-[13px] text-text-2">
                      {vista.alcanceExportacion.excluye.map((k) => (
                        <li key={k}>{EXCLUYE[k] ?? k}</li>
                      ))}
                    </ul>
                  </div>
                </div>
                <p className="mt-3 text-xs text-text-2">
                  El archivo JSON se genera al momento y no se guarda en el servidor.
                </p>
              </section>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <section aria-labelledby={`${idTitulo}-retirar`} className="rounded-xl border border-danger-soft bg-danger-tint p-4">
                <h3 id={`${idTitulo}-retirar`} className="text-sm font-bold text-foreground">
                  Datos a retirar (propuesta)
                </h3>
                <ul className="mt-2 flex list-disc flex-col gap-1 pl-4 text-[13px] text-text-2">
                  {vista.propuesta.eliminar.map((k) => (
                    <li key={k}>{ELIMINAR[k] ?? k}</li>
                  ))}
                </ul>
                {vista.propuesta.desvincular.length > 0 && (
                  <p className="mt-2 text-[12.5px] text-text-2">
                    Se propone desvincular los pedidos de contacto, hilo y dirección guardada; los pedidos no se borran.
                  </p>
                )}
              </section>
              <section aria-labelledby={`${idTitulo}-conservar`} className="rounded-xl border border-success-soft bg-success-tint p-4">
                <h3 id={`${idTitulo}-conservar`} className="text-sm font-bold text-foreground">
                  Datos a conservar (propuesta)
                </h3>
                <ul className="mt-2 flex list-disc flex-col gap-1 pl-4 text-[13px] text-text-2">
                  {vista.propuesta.conservar.map((k) => (
                    <li key={k}>{CONSERVAR[k] ?? k}</li>
                  ))}
                </ul>
                <p className="mt-2 text-[12.5px] text-text-2">
                  No se promete anonimización: folios o combinaciones de hechos pueden seguir identificando.
                </p>
              </section>
            </div>

            <section aria-labelledby={`${idTitulo}-limites`} className="rounded-xl border border-border bg-card p-4">
              <h3 id={`${idTitulo}-limites`} className="text-base font-bold text-foreground">
                Respaldos, terceros y límites
              </h3>
              <ul className="mt-2 flex list-disc flex-col gap-1 pl-4 text-[13px] text-text-2">
                <li>{vista.retencion.respaldos}</li>
                <li>
                  {vista.consentimiento.bajaVigente
                    ? "Hay una baja promocional vigente sin continuidad aprobada: bloquea y sigue pendiente."
                    : "No hay baja promocional vigente registrada."}
                </li>
                <li>
                  Reingesta, adjuntos y copias locales en otros hilos quedan pendientes de tratamiento; esta vista no ejecuta nada.
                </li>
                <li>
                  Quedan fuera de garantía: {vista.propuesta.sinGarantia.map((k) => SIN_GARANTIA[k] ?? k).join(" · ")}
                </li>
              </ul>
            </section>

            <section aria-labelledby={`${idTitulo}-fuentes`} className="rounded-xl border border-border bg-card p-4">
              <h3 id={`${idTitulo}-fuentes`} className="text-base font-bold text-foreground">
                Fuentes revisadas (0 conocido ≠ desconocido)
              </h3>
              <ul className="mt-2 grid gap-1.5 text-[13px] text-text-2 sm:grid-cols-2">
                {vista.fuentes.map((f) => (
                  <li key={f.fuente} className="flex flex-wrap items-baseline gap-1.5">
                    <span className="font-semibold text-foreground">{f.etiqueta}:</span>
                    <span>{REVISION[f.revision] ?? f.revision}</span>
                    <span className="text-text-3">
                      · {f.conocido ? `${f.conteo ?? 0} ${f.conteo === 1 ? "registro" : "registros"}` : "recuento desconocido"}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}
      </div>

      <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-background px-5 py-3">
        {modo === "exportar" ? (
          <>
            {descargado && (
              <p role="status" className="mr-auto flex items-center gap-1.5 text-xs font-semibold text-success-text">
                <CheckCircle2 className="h-4 w-4" aria-hidden /> Descarga iniciada; no se guardó en el servidor.
              </p>
            )}
            {errorDescarga && (
              <p role="alert" className="mr-auto text-xs font-semibold text-danger-text">
                No se pudo generar la exportación.
              </p>
            )}
            <Button variant="ghost" onClick={onCerrar}>Cerrar</Button>
            <Button
              variant="default"
              disabled={!vista || descargando}
              onClick={() => void descargar()}
            >
              <Download className="h-4 w-4" aria-hidden />
              {descargando ? "Generando…" : "Descargar JSON"}
            </Button>
          </>
        ) : (
          <>
            <p id={`${idTitulo}-no-disponible`} className="mr-auto flex items-center gap-1.5 text-xs font-semibold text-text-2">
              <ShieldAlert className="h-4 w-4 text-warning-text" aria-hidden />
              No se puede completar: aún no hay ejecutor de borrado. No se ejecutó nada.
            </p>
            <Button variant="ghost" onClick={onCerrar}>Cerrar</Button>
            <Button
              variant="destructive"
              disabled
              aria-describedby={`${idTitulo}-no-disponible`}
            >
              Eliminar datos personales (no disponible)
            </Button>
          </>
        )}
      </footer>
    </DialogoModal>
  );
}
