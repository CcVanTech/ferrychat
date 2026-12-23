"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Chip, type TonoChip } from "@/components/ui/chip";
import { DialogoModal } from "@/components/ui/dialogo-modal";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useZonaNegocio } from "@/components/zona-negocio";
import {
  ETIQUETA_ESTADO_DE_DEVOLUCION,
  anularDevolucionSchema,
  evaluarAnulacionDevolucion,
  importeDeDevolucion,
  puedeAnularDevolucion,
  puedeRegistrarDevolucion,
  registrarDevolucionSchema,
  resumenDeDevolucion,
  validarAltaDevolucion,
  type EstadoDeDevolucion,
  type MovimientoDeImporte,
  type ResumenDeDevolucion,
} from "@/lib/devoluciones";
import { formatearFechaYHora } from "@/lib/fechas";
import { formatMoneyCents } from "@/lib/money";
import { pagosSchema } from "@/lib/negocio-ajustes";

/**
 * 109 — Sección reutilizable de Devoluciones para la pestaña Cobro.
 *
 * No hace fetch ni conoce la API: recibe los abonos/devoluciones del pedido y
 * dos callbacks tipados. El contenedor (etapa 2) es quien persiste, refresca
 * los datos y traduce los errores del servidor. No toca abonos, cobro, stock ni
 * estado del pedido; la corrección es una anulación auditada, nunca un borrado.
 *
 * Presentación provisional D-4: el resumen (por devolver / devuelto) se ve
 * siempre que la sección aplique; las acciones y los detalles sensibles
 * (motivo, referencia, actor y lista) solo se pintan para owner/admin.
 */

export type MetodoDeDevolucion = { key: string; label: string };

export const METODOS_DEVOLUCION_POR_DEFECTO: readonly MetodoDeDevolucion[] = pagosSchema.parse({}).methods
  .map(({ key, label }) => ({ key, label }));

export type DevolucionRegistrada = {
  id: string;
  amountMinor: number;
  method: string;
  reason: string;
  reference?: string | null;
  paidAt: string;
  actorName?: string | null;
  createdAt?: string | null;
  voidedAt?: string | null;
  voidReason?: string | null;
  voidedByName?: string | null;
};

export type CampoDeError = "importe" | "metodo" | "motivo" | "referencia" | "general";

export type SolicitudRegistroDevolucion = {
  amountMinor: number;
  method: string;
  reason: string;
  reference?: string;
  idempotencyKey: string;
};

export type SolicitudAnulacionDevolucion = {
  refundId: string;
  reason: string;
  idempotencyKey: string;
};

export type ResultadoOperacionDevolucion =
  | { ok: true; mensaje?: string }
  | { ok: false; error: string; campo?: CampoDeError };

export type PropsSeccionDevoluciones = {
  folio: string;
  estadoPedido: string;
  currency: string;
  abonos: readonly MovimientoDeImporte[];
  devoluciones: readonly DevolucionRegistrada[];
  rol?: string | null;
  /** Permisos resueltos por el servidor (owner/admin); si faltan se derivan de `rol`. */
  puedeRegistrar?: boolean;
  puedeAnular?: boolean;
  /** Resumen calculado por el servidor (útil cuando `devoluciones` no viaja para no autorizados). */
  resumen?: ResumenDeDevolucion;
  /** Opcional; por defecto las cuatro formas de pago de fábrica. No exige que sigan activas. */
  metodos?: readonly MetodoDeDevolucion[];
  onRegistrar: (solicitud: SolicitudRegistroDevolucion) => Promise<ResultadoOperacionDevolucion>;
  onAnular: (solicitud: SolicitudAnulacionDevolucion) => Promise<ResultadoOperacionDevolucion>;
  onAviso?: (mensaje: string) => void;
};

export type IntentoDeEnvio = { huella: string; clave: string };

/** Genera una clave opaca por intento; el mismo intento la conserva en sus reintentos. */
export function nuevaClaveDeIdempotencia(): string {
  return crypto.randomUUID();
}

/**
 * Conserva la clave mientras la huella (acción + payload normalizado) sea la
 * misma; si cambia cualquier dato de la acción, renueva la clave.
 */
export function claveDeIntento(
  previo: IntentoDeEnvio | null,
  huella: string,
  generar: () => string = nuevaClaveDeIdempotencia,
): IntentoDeEnvio {
  if (previo && previo.huella === huella) return previo;
  return { huella, clave: generar() };
}

export function huellaDeAltaDevolucion(datos: {
  amountMinor: number;
  method: string;
  reason: string;
  reference?: string | null;
}): string {
  return JSON.stringify([
    "alta",
    datos.amountMinor,
    datos.method.trim(),
    datos.reason.trim(),
    (datos.reference ?? "").trim(),
  ]);
}

export function huellaDeAnulacionDevolucion(refundId: string, motivo: string): string {
  return JSON.stringify(["anular", refundId, motivo.trim()]);
}

function tonoDeEstado(estado: EstadoDeDevolucion): TonoChip {
  switch (estado) {
    case "devuelto": return "success";
    case "devolucion_parcial": return "info";
    case "devolucion_pendiente": return "warning";
    default: return "neutral";
  }
}

export function etiquetaDeMetodo(method: string, metodos: readonly MetodoDeDevolucion[]): string {
  return metodos.find((m) => m.key === method)?.label ?? method;
}

function campoDeIssue(path: PropertyKey | undefined): CampoDeError {
  switch (path) {
    case "amountMinor": return "importe";
    case "method": return "metodo";
    case "reason": return "motivo";
    case "reference": return "referencia";
    default: return "general";
  }
}

export type ValidacionAltaDevolucion =
  | { ok: true; solicitud: Omit<SolicitudRegistroDevolucion, "idempotencyKey"> }
  | { ok: false; error: string; campo: CampoDeError };

/** Reutiliza parser, Zod y guarda pura de 109 antes de llamar al callback. */
export function validarAltaDevolucionDesdeFormulario(entrada: {
  importeTexto: string;
  metodo: string;
  motivo: string;
  referencia: string;
  estadoPedido: string;
  abonos: readonly MovimientoDeImporte[];
  devoluciones: readonly MovimientoDeImporte[];
}): ValidacionAltaDevolucion {
  const amountMinor = importeDeDevolucion(entrada.importeTexto);
  if (amountMinor === null) {
    return { ok: false, campo: "importe", error: "Escribe un importe positivo con hasta dos decimales." };
  }
  const parsed = registrarDevolucionSchema.safeParse({
    amountMinor,
    method: entrada.metodo,
    reason: entrada.motivo,
    reference: entrada.referencia.trim() || undefined,
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      campo: campoDeIssue(issue?.path[0]),
      error: issue?.message ?? "Revisa los datos de la devolución.",
    };
  }
  const guarda = validarAltaDevolucion({
    estadoPedido: entrada.estadoPedido,
    abonos: entrada.abonos,
    devoluciones: entrada.devoluciones,
    amountMinor: parsed.data.amountMinor,
  });
  if (!guarda.ok) {
    switch (guarda.reason) {
      case "estado_sin_devolucion":
        return {
          ok: false,
          campo: "general",
          error: "Este pedido no admite devoluciones: solo los pedidos cancelados con abonos activos.",
        };
      case "devuelto":
        return { ok: false, campo: "general", error: "Ya no queda importe por devolver en este pedido." };
      case "supera_por_devolver":
        return { ok: false, campo: "importe", error: "El importe supera lo que queda por devolver." };
      case "importe_invalido":
        return { ok: false, campo: "importe", error: "El importe no es válido." };
    }
  }
  const { amountMinor: monto, method, reason, reference } = parsed.data;
  return {
    ok: true,
    solicitud: {
      amountMinor: monto,
      method,
      reason,
      ...(reference !== undefined ? { reference } : {}),
    },
  };
}

export type ValidacionAnulacionDevolucion =
  | { ok: true; reason: string }
  | { ok: false; error: string; campo: CampoDeError };

/** Reutiliza Zod y el evaluador puro de anulación; el servidor repite la guarda. */
export function validarAnulacionDevolucionDesdeFormulario(entrada: {
  motivo: string;
  devolucion: DevolucionRegistrada;
}): ValidacionAnulacionDevolucion {
  const parsed = anularDevolucionSchema.safeParse({ reason: entrada.motivo });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      campo: "motivo",
      error: issue?.message ?? "Escribe el motivo de la anulación.",
    };
  }
  const evaluacion = evaluarAnulacionDevolucion({
    devolucion: {
      voidedAt: entrada.devolucion.voidedAt ?? null,
      voidReason: entrada.devolucion.voidReason ?? null,
    },
    motivo: parsed.data.reason,
  });
  if (evaluacion.accion !== "anular") {
    return {
      ok: false,
      campo: "general",
      error: evaluacion.accion === "rechazo" && evaluacion.reason === "devolucion_anulada"
        ? "Esta devolución ya fue anulada; recarga los datos antes de volver a intentar."
        : "No se pudo anular la devolución; revisa los datos e inténtalo de nuevo.",
    };
  }
  return { ok: true, reason: parsed.data.reason };
}

function importeEditable(minor: number): string {
  const seguro = Number.isSafeInteger(minor) && minor > 0 ? minor : 0;
  return `${Math.trunc(seguro / 100)}.${String(seguro % 100).padStart(2, "0")}`;
}

function dinero(minor: number, currency: string): string {
  return formatMoneyCents(minor, currency) ?? `${minor} ${currency}`;
}

export function SeccionDevoluciones(p: PropsSeccionDevoluciones) {
  const id = useId();
  const tituloId = `${id}-titulo`;
  const zona = useZonaNegocio();
  const [modal, setModal] = useState<{ tipo: "alta" } | { tipo: "anular"; devolucion: DevolucionRegistrada } | null>(null);
  const [aviso, setAviso] = useState("");
  const titulo = useRef<HTMLHeadingElement>(null);
  const intentoAlta = useRef<IntentoDeEnvio | null>(null);
  const intentoAnulacion = useRef<IntentoDeEnvio | null>(null);
  const resumen = p.resumen ?? resumenDeDevolucion({
    estadoPedido: p.estadoPedido,
    abonos: p.abonos,
    devoluciones: p.devoluciones,
  });
  const puedeRegistrar = p.puedeRegistrar ?? puedeRegistrarDevolucion(p.rol);
  const puedeAnular = p.puedeAnular ?? puedeAnularDevolucion(p.rol);
  const veDetalles = puedeRegistrar || puedeAnular;
  const metodos = p.metodos ?? METODOS_DEVOLUCION_POR_DEFECTO;

  if (p.estadoPedido !== "cancelado" || (resumen.abonadoMinor === 0 && p.devoluciones.length === 0)) {
    return null;
  }

  async function enviarAlta(datos: Omit<SolicitudRegistroDevolucion, "idempotencyKey">) {
    const huella = huellaDeAltaDevolucion(datos);
    const intento = claveDeIntento(intentoAlta.current, huella);
    intentoAlta.current = intento;
    const resultado = await p.onRegistrar({ ...datos, idempotencyKey: intento.clave });
    if (resultado.ok) intentoAlta.current = null;
    return resultado;
  }

  async function enviarAnulacion(refundId: string, reason: string) {
    const huella = huellaDeAnulacionDevolucion(refundId, reason);
    const intento = claveDeIntento(intentoAnulacion.current, huella);
    intentoAnulacion.current = intento;
    const resultado = await p.onAnular({ refundId, reason, idempotencyKey: intento.clave });
    if (resultado.ok) intentoAnulacion.current = null;
    return resultado;
  }

  function alExito(mensaje: string) {
    setAviso(mensaje);
    p.onAviso?.(mensaje);
    setModal(null);
    // Si el botón que abrió el diálogo desapareció (p. ej. la fila quedó anulada),
    // DialogoModal no puede devolverle el foco: cae al título de la sección.
    requestAnimationFrame(() => {
      if (document.activeElement === document.body || document.activeElement === null) titulo.current?.focus();
    });
  }

  return (
    <section aria-labelledby={tituloId} className="rounded-2xl border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 ref={titulo} tabIndex={-1} id={tituloId} className="text-sm font-semibold">Devoluciones</h4>
          <p className="mt-1 text-xs text-text-2">
            Registro manual de dinero devuelto por fuera del CRM. No anula abonos ni modifica el cobro, el stock o los totales.
          </p>
        </div>
        <Chip tono={tonoDeEstado(resumen.estado)}>{ETIQUETA_ESTADO_DE_DEVOLUCION[resumen.estado]}</Chip>
      </div>

      {aviso && (
        <p role="status" aria-live="polite" className="mt-3 rounded-xl border border-success-soft bg-success-tint px-3 py-2 text-sm text-success-text">
          {aviso}
        </p>
      )}

      <dl className="mt-4 grid grid-cols-2 gap-2 tabular-nums">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <dt className="text-xs text-text-2">Devuelto</dt>
          <dd className="mt-1 text-sm font-semibold">{dinero(resumen.devueltoMinor, p.currency)}</dd>
        </div>
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <dt className="text-xs text-text-2">Por devolver</dt>
          <dd className="mt-1 text-sm font-semibold">{dinero(resumen.porDevolverMinor, p.currency)}</dd>
        </div>
      </dl>

      {!veDetalles && (
        <p className="mt-4 text-xs text-text-2">
          Solo dueño o administrador puede registrar devoluciones y consultar el detalle.
        </p>
      )}

      {veDetalles && puedeRegistrar && resumen.porDevolverMinor > 0 && (
        <div className="mt-4">
          <Button type="button" className="min-h-11 w-full sm:w-auto" onClick={() => setModal({ tipo: "alta" })}>
            Registrar devolución
          </Button>
        </div>
      )}

      {veDetalles && (
        <div className="mt-4">
          <h5 className="text-xs font-semibold uppercase tracking-wide text-text-2">Devoluciones registradas</h5>
          {p.devoluciones.length === 0 ? (
            <p className="mt-2 text-sm text-text-2">Aún no hay devoluciones registradas.</p>
          ) : (
            <ul className="mt-2 divide-y rounded-2xl border bg-card">
              {p.devoluciones.map((d) => {
                const anulada = Boolean(d.voidedAt);
                const fecha = formatearFechaYHora(d.paidAt, { zona }) || "—";
                const metodo = etiquetaDeMetodo(d.method, metodos);
                const fechaAnulacion = d.voidedAt ? formatearFechaYHora(d.voidedAt, { zona }) || "—" : null;
                return (
                  <li key={d.id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                      <p className={anulada
                        ? "text-sm font-semibold tabular-nums text-text-2 line-through"
                        : "text-sm font-semibold tabular-nums"}
                      >
                        {dinero(d.amountMinor, p.currency)} · {metodo}
                      </p>
                      <p className="mt-1 text-xs text-text-2">
                        <time dateTime={d.paidAt}>{fecha}</time>
                        {" · "}{d.actorName ?? "Actor no disponible"}
                        {anulada && " · Anulada"}
                      </p>
                      <p className="mt-1 text-xs text-text-2">Motivo: {d.reason}</p>
                      {d.reference && <p className="mt-1 text-xs text-text-2">Referencia: {d.reference}</p>}
                      {anulada && (
                        <p className="mt-1 text-xs text-text-2">
                          <strong>Anulada:</strong> {d.voidReason ?? "Sin motivo"}
                          {fechaAnulacion && <> · <time dateTime={d.voidedAt ?? undefined}>{fechaAnulacion}</time></>}
                          {d.voidedByName && <> · {d.voidedByName}</>}
                        </p>
                      )}
                    </div>
                    {puedeAnular && !anulada && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="min-h-11 shrink-0"
                        aria-label={`Anular devolución de ${dinero(d.amountMinor, p.currency)} del ${fecha}`}
                        onClick={() => setModal({ tipo: "anular", devolucion: d })}
                      >
                        Anular devolución
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {modal?.tipo === "alta" && (
        <FormularioAltaDevolucion
          folio={p.folio}
          currency={p.currency}
          maximoMinor={resumen.porDevolverMinor}
          estadoPedido={p.estadoPedido}
          abonos={p.abonos}
          devoluciones={p.devoluciones}
          metodos={metodos}
          onCerrar={() => setModal(null)}
          onEnviar={enviarAlta}
          alExito={alExito}
        />
      )}
      {modal?.tipo === "anular" && (
        <FormularioAnularDevolucion
          folio={p.folio}
          currency={p.currency}
          devolucion={modal.devolucion}
          metodos={metodos}
          onCerrar={() => setModal(null)}
          onEnviar={(motivo) => enviarAnulacion(modal.devolucion.id, motivo)}
          alExito={alExito}
        />
      )}
    </section>
  );
}

function FormularioAltaDevolucion({
  folio, currency, maximoMinor, estadoPedido, abonos, devoluciones, metodos, onCerrar, onEnviar, alExito,
}: {
  folio: string;
  currency: string;
  maximoMinor: number;
  estadoPedido: string;
  abonos: readonly MovimientoDeImporte[];
  devoluciones: readonly DevolucionRegistrada[];
  metodos: readonly MetodoDeDevolucion[];
  onCerrar: () => void;
  onEnviar: (datos: Omit<SolicitudRegistroDevolucion, "idempotencyKey">) => Promise<ResultadoOperacionDevolucion>;
  alExito: (mensaje: string) => void;
}) {
  const id = useId();
  const tituloId = `${id}-titulo`;
  const errorId = `${id}-error`;
  const panel = useRef<HTMLDivElement>(null);
  const enVuelo = useRef(false);
  const [importe, setImporte] = useState(importeEditable(maximoMinor));
  const [metodo, setMetodo] = useState(metodos[0]?.key ?? "");
  const [motivo, setMotivo] = useState("");
  const [referencia, setReferencia] = useState("");
  const [error, setError] = useState("");
  const [errorCampo, setErrorCampo] = useState<CampoDeError | undefined>();
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!error) return;
    const selector = errorCampo === "importe" ? "[data-campo-importe]"
      : errorCampo === "motivo" ? "[data-campo-motivo]"
        : errorCampo === "metodo" ? "[data-campo-metodo]"
          : errorCampo === "referencia" ? "[data-campo-referencia]"
            : "[data-alerta-error]";
    requestAnimationFrame(() => {
      panel.current?.querySelector<HTMLElement>(selector)?.focus();
    });
  }, [error, errorCampo]);

  function limpiarError() {
    if (error) setError("");
    if (errorCampo) setErrorCampo(undefined);
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (enVuelo.current) return;
    const validacion = validarAltaDevolucionDesdeFormulario({
      importeTexto: importe,
      metodo,
      motivo,
      referencia,
      estadoPedido,
      abonos,
      devoluciones,
    });
    if (!validacion.ok) {
      setError(validacion.error);
      setErrorCampo(validacion.campo);
      return;
    }
    enVuelo.current = true;
    setOcupado(true);
    setError("");
    setErrorCampo(undefined);
    try {
      const resultado = await onEnviar(validacion.solicitud);
      if (!resultado.ok) {
        setError(resultado.error);
        setErrorCampo(resultado.campo ?? "general");
        return;
      }
      alExito(resultado.mensaje ?? "Devolución registrada.");
    } catch {
      setError("No se pudo registrar la devolución. Revisa tu conexión e inténtalo de nuevo.");
      setErrorCampo("general");
    } finally {
      enVuelo.current = false;
      setOcupado(false);
    }
  }

  return (
    <DialogoModal
      etiquetadoPor={tituloId}
      className="max-w-md p-5"
      focoInicial="[data-foco-devolucion]"
      cerrarConFondo={false}
      onCerrar={() => { if (!enVuelo.current) onCerrar(); }}
    >
      <div ref={panel}>
        <h4 id={tituloId} className="text-base font-semibold">Registrar devolución</h4>
        <p className="mt-1 break-all font-mono text-xs text-text-2">{folio}</p>
        <p className="mt-2 text-[13px] text-text-2">
          Máximo por devolver: <strong className="tabular-nums">{dinero(maximoMinor, currency)}</strong>.
          El CRM solo registra el hecho: no transfiere dinero, no anula abonos y no repone stock.
        </p>
        <form className="mt-4 space-y-3" onSubmit={(e) => void enviar(e)} aria-busy={ocupado || undefined}>
          <div>
            <label htmlFor={`${id}-importe`} className="block text-sm font-medium">Importe ({currency})</label>
            <Input
              id={`${id}-importe`}
              data-foco-devolucion
              data-campo-importe
              className="mt-1 min-h-11"
              inputMode="decimal"
              autoComplete="off"
              required
              maxLength={24}
              value={importe}
              disabled={ocupado}
              aria-invalid={errorCampo === "importe" || undefined}
              aria-describedby={errorCampo === "importe" ? errorId : undefined}
              onChange={(e) => { setImporte(e.target.value); limpiarError(); }}
            />
          </div>
          <div>
            <label htmlFor={`${id}-metodo`} className="block text-sm font-medium">Método</label>
            <select
              id={`${id}-metodo`}
              data-campo-metodo
              className="mt-1 min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm shadow-sm focus-visible:border-brand focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-soft disabled:cursor-not-allowed disabled:opacity-50"
              value={metodo}
              required
              disabled={ocupado}
              aria-invalid={errorCampo === "metodo" || undefined}
              aria-describedby={errorCampo === "metodo" ? errorId : undefined}
              onChange={(e) => { setMetodo(e.target.value); limpiarError(); }}
            >
              {metodos.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
            </select>
            <p className="mt-1 text-[11px] text-text-3">Cómo devolvió el negocio el dinero por fuera; el CRM no mueve fondos.</p>
          </div>
          <div>
            <label htmlFor={`${id}-motivo`} className="block text-sm font-medium">Motivo</label>
            <Textarea
              id={`${id}-motivo`}
              data-campo-motivo
              className="mt-1 min-h-11"
              required
              maxLength={300}
              value={motivo}
              disabled={ocupado}
              aria-invalid={errorCampo === "motivo" || undefined}
              aria-describedby={errorCampo === "motivo" ? errorId : undefined}
              onChange={(e) => { setMotivo(e.target.value); limpiarError(); }}
            />
          </div>
          <div>
            <label htmlFor={`${id}-referencia`} className="block text-sm font-medium">Referencia (opcional)</label>
            <Input
              id={`${id}-referencia`}
              data-campo-referencia
              className="mt-1 min-h-11"
              maxLength={200}
              value={referencia}
              disabled={ocupado}
              aria-invalid={errorCampo === "referencia" || undefined}
              aria-describedby={errorCampo === "referencia" ? errorId : undefined}
              onChange={(e) => { setReferencia(e.target.value); limpiarError(); }}
            />
          </div>
          {error && (
            <p id={errorId} role="alert" tabIndex={-1} data-alerta-error className="text-sm text-danger-text">
              {error}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" className="min-h-11" onClick={onCerrar} disabled={ocupado}>Volver</Button>
            <Button type="submit" className="min-h-11" disabled={ocupado || !metodo}>
              {ocupado ? "Registrando…" : "Confirmar devolución"}
            </Button>
          </div>
        </form>
      </div>
    </DialogoModal>
  );
}

function FormularioAnularDevolucion({
  folio, currency, devolucion, metodos, onCerrar, onEnviar, alExito,
}: {
  folio: string;
  currency: string;
  devolucion: DevolucionRegistrada;
  metodos: readonly MetodoDeDevolucion[];
  onCerrar: () => void;
  onEnviar: (motivo: string) => Promise<ResultadoOperacionDevolucion>;
  alExito: (mensaje: string) => void;
}) {
  const id = useId();
  const tituloId = `${id}-titulo`;
  const errorId = `${id}-error`;
  const panel = useRef<HTMLDivElement>(null);
  const enVuelo = useRef(false);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState("");
  const [errorCampo, setErrorCampo] = useState<CampoDeError | undefined>();
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!error) return;
    const selector = errorCampo === "motivo" ? "[data-campo-motivo]" : "[data-alerta-error]";
    requestAnimationFrame(() => {
      panel.current?.querySelector<HTMLElement>(selector)?.focus();
    });
  }, [error, errorCampo]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (enVuelo.current) return;
    const validacion = validarAnulacionDevolucionDesdeFormulario({ motivo, devolucion });
    if (!validacion.ok) {
      setError(validacion.error);
      setErrorCampo(validacion.campo);
      return;
    }
    enVuelo.current = true;
    setOcupado(true);
    setError("");
    setErrorCampo(undefined);
    try {
      const resultado = await onEnviar(validacion.reason);
      if (!resultado.ok) {
        setError(resultado.error);
        setErrorCampo(resultado.campo ?? "general");
        return;
      }
      alExito(resultado.mensaje ?? "Devolución anulada.");
    } catch {
      setError("No se pudo anular la devolución. Revisa tu conexión e inténtalo de nuevo.");
      setErrorCampo("general");
    } finally {
      enVuelo.current = false;
      setOcupado(false);
    }
  }

  return (
    <DialogoModal
      etiquetadoPor={tituloId}
      className="max-w-md p-5"
      focoInicial="[data-foco-devolucion]"
      cerrarConFondo={false}
      onCerrar={() => { if (!enVuelo.current) onCerrar(); }}
    >
      <div ref={panel}>
        <h4 id={tituloId} className="text-base font-semibold">Anular devolución</h4>
        <p className="mt-1 break-all font-mono text-xs text-text-2">{folio}</p>
        <p className="mt-2 text-[13px] text-text-2">
          <strong className="tabular-nums">{dinero(devolucion.amountMinor, currency)}</strong>
          {" · "}{etiquetaDeMetodo(devolucion.method, metodos)}
        </p>
        <p className="mt-2 text-[13px] text-text-2">
          El registro se conserva como anulado y deja de contar en lo devuelto. No se borra la fila,
          no se anula el abono y no cambia el cobro.
        </p>
        <form className="mt-4 space-y-3" onSubmit={(e) => void enviar(e)} aria-busy={ocupado || undefined}>
          <div>
            <label htmlFor={`${id}-motivo`} className="block text-sm font-medium">Motivo de la anulación</label>
            <Textarea
              id={`${id}-motivo`}
              data-foco-devolucion
              data-campo-motivo
              className="mt-1 min-h-11"
              required
              maxLength={300}
              value={motivo}
              disabled={ocupado}
              aria-invalid={errorCampo === "motivo" || undefined}
              aria-describedby={errorCampo === "motivo" ? errorId : undefined}
              onChange={(e) => {
                setMotivo(e.target.value);
                if (error) setError("");
                if (errorCampo) setErrorCampo(undefined);
              }}
            />
          </div>
          {error && (
            <p id={errorId} role="alert" tabIndex={-1} data-alerta-error className="text-sm text-danger-text">
              {error}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" className="min-h-11" onClick={onCerrar} disabled={ocupado}>Volver</Button>
            <Button type="submit" variant="destructive" className="min-h-11" disabled={ocupado}>
              {ocupado ? "Anulando…" : "Anular devolución"}
            </Button>
          </div>
        </form>
      </div>
    </DialogoModal>
  );
}
