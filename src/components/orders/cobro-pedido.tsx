"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { CampoFecha } from "@/components/ui/campo-fecha";
import { Chip } from "@/components/ui/chip";
import { DialogoModal } from "@/components/ui/dialogo-modal";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useZonaNegocio } from "@/components/zona-negocio";
import { ETIQUETA_COBRO, importeDeAbono, type AbonoDto, type EstadoDeCobro, type ResumenDeCobro } from "@/lib/cobro";
import { formatearFechaYHora } from "@/lib/fechas";
import { formatMoneyCents } from "@/lib/money";
import type { AjustesDePagos } from "@/lib/negocio-ajustes";
import { esFechaValida, etiquetaDeFecha, fechaDeHoy } from "@/lib/pedidos-entrega";
import { cobroPorRevisar, ETIQUETA_COBRO_POR_REVISAR, seguimientoCobroElegible, MAX_NOTA_SEGUIMIENTO } from "@/lib/seguimiento-cobro";
import { type ModalidadDeCobro } from "@/lib/modalidades-cobro";
import { SelectorModalidadCobro } from "@/components/orders/selector-modalidad-cobro";
import {
  SeccionDevoluciones,
  type CampoDeError,
  type DevolucionRegistrada,
  type ResultadoOperacionDevolucion,
  type SolicitudAnulacionDevolucion,
  type SolicitudRegistroDevolucion,
} from "@/components/orders/devoluciones";
import type { ResumenDeDevolucion } from "@/lib/devoluciones";

export function ChipCobro({ estado }: { estado: EstadoDeCobro }) {
  return <Chip tono={estado === "pagado" ? "success" : estado === "abonado" ? "info" : "warning"}>{ETIQUETA_COBRO[estado]}</Chip>;
}

type Props = {
  orderId: string; folio: string; currency: string; total: number; cobro: ResumenDeCobro;
  /** 095 — estado del pedido y fecha de seguimiento de cobro. */
  estado: string; paymentFollowUpDate: string | null;
  /** 133 — nota interna del seguimiento. */
  paymentFollowUpNote?: string | null;
  /** 111 — modalidad copiada del pedido, estado de envío y responsable del aviso de crédito. */
  modalidad?: ModalidadDeCobro | null;
  shipmentState?: string | null;
  responsableMiembroId?: string | null;
  abonos: AbonoDto[]; metodos: AjustesDePagos["methods"]; puedeAnular: boolean;
  /** Por qué no se puede abonar ahora (null si se puede); lo calcula `causaSinAbono`. */
  causaSinAbono: string | null;
  registroAbierto: boolean; cerrarRegistro: () => void;
  alCambiar: (r: Response, aviso: string) => Promise<void>;
  /** 109 — datos y permisos de devoluciones; ausentes con backend sin migrar: la sección no se pinta. */
  devolucion?: ResumenDeDevolucion;
  refunds?: readonly DevolucionRegistrada[];
  puedeRegistrarDevolucion?: boolean;
  puedeAnularDevolucion?: boolean;
};

export function CobroPedido(p: Props) {
  const [anular, setAnular] = useState<AbonoDto | null>(null);
  // Conserva la clave al reintentar el mismo importe/método/referencia tras un fallo de red.
  const intento = useRef<{ huella: string; clave: string } | null>(null);
  const tituloResumen = useRef<HTMLHeadingElement>(null);
  const restaurarSiHaceFalta = () => {
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) tituloResumen.current?.focus();
    });
  };
  const dinero = (n: number) => formatMoneyCents(n, p.currency);
  const zona = useZonaNegocio();
  const errorDeDevolucion = async (r: Response | null, fallback: string): Promise<ResultadoOperacionDevolucion> => {
    if (!r) return { ok: false, error: fallback };
    const data = await r.json().catch(() => null) as { error?: { code?: string; message?: string } } | null;
    const code = data?.error?.code;
    const mensaje = code === "invalid_body"
      ? "Revisa el importe, el método y el motivo."
      : data?.error?.message ?? fallback;
    const campo: CampoDeError | undefined = code === "supera_por_devolver" || code === "importe_invalido"
      ? "importe" : code === "metodo_inactivo" ? "metodo" : undefined;
    return { ok: false, error: mensaje, ...(campo ? { campo } : {}) };
  };
  const registrarDevolucion = async (s: SolicitudRegistroDevolucion): Promise<ResultadoOperacionDevolucion> => {
    const r = await fetch(`/api/orders/${encodeURIComponent(p.orderId)}/refunds`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": s.idempotencyKey },
      body: JSON.stringify({
        amountMinor: s.amountMinor, method: s.method, reason: s.reason,
        ...(s.reference ? { reference: s.reference } : {}),
      }),
    }).catch(() => null);
    if (!r?.ok) return errorDeDevolucion(r, "No se pudo registrar la devolución. Revisa tu conexión e inténtalo de nuevo.");
    await p.alCambiar(r, "Devolución registrada.");
    return { ok: true, mensaje: "Devolución registrada." };
  };
  const anularDevolucion = async (s: SolicitudAnulacionDevolucion): Promise<ResultadoOperacionDevolucion> => {
    const r = await fetch(
      `/api/orders/${encodeURIComponent(p.orderId)}/refunds/${encodeURIComponent(s.refundId)}/void`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": s.idempotencyKey },
        body: JSON.stringify({ reason: s.reason }),
      },
    ).catch(() => null);
    if (!r?.ok) return errorDeDevolucion(r, "No se pudo anular la devolución. Revisa tu conexión e inténtalo de nuevo.");
    await p.alCambiar(r, "Devolución anulada.");
    return { ok: true, mensaje: "Devolución anulada." };
  };
  return (
    <div className="space-y-4">
      <section aria-label="Resumen del cobro" className="rounded-2xl border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h4 ref={tituloResumen} tabIndex={-1} className="text-sm font-semibold">Estado de pago</h4>
          <ChipCobro estado={p.cobro.estado} />
        </div>
        <dl className="grid grid-cols-3 gap-2 tabular-nums">
          {[["Total", p.total], ["Pagado", p.cobro.pagadoMinor], ["Saldo", p.cobro.saldoMinor]].map(([label, amount]) => (
            <div key={label} className="min-w-0 [overflow-wrap:anywhere]">
              <dt className="text-xs text-text-2">{label}</dt>
              <dd className="mt-1 text-sm font-semibold">{dinero(Number(amount))}</dd>
            </div>
          ))}
        </dl>
        {p.causaSinAbono && <p className="mt-3 text-sm text-text-2">{p.causaSinAbono}</p>}
      </section>
      <ModalidadDeCobroDelPedido
        orderId={p.orderId} modalidad={p.modalidad ?? null} estado={p.estado}
        shipmentState={p.shipmentState ?? null} alCambiar={p.alCambiar}
      />
      {(p.modalidad ?? null) === "credito" && (
        <ResponsableCobro
          orderId={p.orderId} responsableMiembroId={p.responsableMiembroId ?? null} alCambiar={p.alCambiar}
        />
      )}
      <SeguimientoDeCobro
        orderId={p.orderId} estado={p.estado} cobro={p.cobro}
        paymentFollowUpDate={p.paymentFollowUpDate} paymentFollowUpNote={p.paymentFollowUpNote ?? null}
        alCambiar={p.alCambiar}
      />
      <section aria-label="Historial de abonos">
        <h4 className="mb-2 text-sm font-semibold">Abonos</h4>
        {p.abonos.length === 0 ? <p className="text-sm text-text-2">Aún no hay abonos registrados.</p> : (
          <ul className="divide-y rounded-2xl border bg-card">
            {p.abonos.map((a) => (
              <li key={a.id} className="flex flex-wrap items-start justify-between gap-2 p-3">
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <div className={a.voidedAt ? "text-text-2 line-through" : undefined}>
                    <p className="text-sm font-semibold tabular-nums">{dinero(a.amountMinor)} · {p.metodos.find((m) => m.key === a.method)?.label ?? a.method}</p>
                    <time className="text-xs text-text-2" dateTime={a.paidAt}>{formatearFechaYHora(a.paidAt, { zona })}</time>
                    {a.reference && <p className="text-xs text-text-2">Referencia: {a.reference}</p>}
                  </div>
                  {a.voidedAt && <p className="mt-1 text-xs text-text-2"><strong>Anulado:</strong> {a.voidReason}</p>}
                </div>
                {/* PROVISIONAL PROV-02 */}
                {p.puedeAnular && !a.voidedAt && <Button size="sm" variant="outline" className="min-h-11" onClick={() => setAnular(a)}>Anular</Button>}
              </li>
            ))}
          </ul>
        )}
      </section>
      {p.devolucion && (
        <SeccionDevoluciones
          folio={p.folio}
          estadoPedido={p.estado}
          currency={p.currency}
          abonos={p.abonos}
          devoluciones={p.refunds ?? []}
          resumen={p.devolucion}
          metodos={p.metodos}
          puedeRegistrar={p.puedeRegistrarDevolucion}
          puedeAnular={p.puedeAnularDevolucion}
          onRegistrar={registrarDevolucion}
          onAnular={anularDevolucion}
        />
      )}
      {p.registroAbierto && (
        <FormularioAbono
          folio={p.folio} currency={p.currency} saldo={p.cobro.saldoMinor}
          metodos={p.metodos.filter((m) => m.active)} cerrar={() => { p.cerrarRegistro(); restaurarSiHaceFalta(); }}
          alEnviar={async ({ monto, metodo, referencia }) => {
            const payload = { amountMinor: monto, method: metodo, reference: referencia };
            const huella = JSON.stringify(payload);
            if (intento.current?.huella !== huella) intento.current = { huella, clave: crypto.randomUUID() };
            const r = await enviar(`/api/orders/${encodeURIComponent(p.orderId)}/payments`, payload, intento.current.clave);
            if (typeof r === "string") return r;
            intento.current = null;
            await p.alCambiar(r, "Abono registrado.");
          }}
        />
      )}
      {anular && (
        <FormularioAbono folio={p.folio} currency={p.currency} anular cerrar={() => { setAnular(null); restaurarSiHaceFalta(); }}
          alEnviar={async ({ motivo }) => {
            const r = await enviar(`/api/orders/${encodeURIComponent(p.orderId)}/payments/${encodeURIComponent(anular.id)}/void`, { reason: motivo });
            if (typeof r === "string") return r;
            await p.alCambiar(r, "Abono anulado.");
          }} />
      )}
    </div>
  );
}

/** 111 — Modalidad de cobro del pedido; solo se cambia antes del despacho (lo valida el servidor). */
function ModalidadDeCobroDelPedido({ orderId, modalidad, estado, shipmentState, alCambiar }: {
  orderId: string; modalidad: ModalidadDeCobro | null; estado: string; shipmentState: string | null;
  alCambiar: (r: Response, aviso: string) => Promise<void>;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const enVuelo = useRef(false);
  const soloLectura = ["entregado", "cancelado"].includes(estado);
  const bloqueada = soloLectura || shipmentState === "en_camino";
  async function cambiar(valor: ModalidadDeCobro) {
    if (enVuelo.current || valor === modalidad || bloqueada) return;
    enVuelo.current = true;
    setOcupado(true);
    setError("");
    try {
      const r = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modalidad: valor }),
      }).catch(() => null);
      if (!r) { setError("No se pudo actualizar la modalidad. Revisa tu conexión."); return; }
      if (!r.ok) {
        const json = await r.json().catch(() => null) as { error?: { code?: string; message?: string } } | null;
        setError(json?.error?.code === "field_locked"
          ? "El envío ya salió: la modalidad ya no se puede cambiar."
          : json?.error?.message ?? "No se pudo actualizar la modalidad.");
        return;
      }
      await alCambiar(r, "Modalidad de cobro actualizada.");
    } catch {
      setError("No se pudo actualizar el detalle. Vuelve a cargar el pedido.");
    } finally {
      enVuelo.current = false;
      setOcupado(false);
    }
  }
  return (
    <section aria-label="Modalidad de cobro" className="rounded-2xl border bg-card p-4">
      <SelectorModalidadCobro alcance="pedido" valor={modalidad} deshabilitado={bloqueada || ocupado}
        ayudaDeDespachoVigente={!bloqueada}
        alCambiar={(valor) => void cambiar(valor)} />
      {bloqueada && (
        <p className="mt-2 text-xs text-text-3">
          {soloLectura ? "El pedido es de solo lectura." : "El envío ya salió: la modalidad ya no se puede cambiar."}
        </p>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-danger-text">{error}</p>}
    </section>
  );
}

type MiembroDeCobro = { id: string; name: string };

/** 111 — Responsable explícito del aviso interno de crédito; nunca se infiere. */
function ResponsableCobro({ orderId, responsableMiembroId, alCambiar }: {
  orderId: string; responsableMiembroId: string | null;
  alCambiar: (r: Response, aviso: string) => Promise<void>;
}) {
  const id = useId();
  const [miembros, setMiembros] = useState<MiembroDeCobro[]>([]);
  const [sinEquipo, setSinEquipo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const enVuelo = useRef(false);
  useEffect(() => {
    let vivo = true;
    void fetch("/api/settings/team", { cache: "no-store" })
      .then((r) => {
        // Sin permiso para ver el equipo no hay entre quién elegir.
        if (r.status === 403 && vivo) setSinEquipo(true);
        return r.ok ? r.json() : null;
      })
      .then((data: { members?: Array<{ id: string; name: string }> } | null) => {
        if (!vivo || !data || !Array.isArray(data.members)) return;
        setMiembros(data.members.map((m) => ({ id: m.id, name: m.name })));
      })
      .catch(() => {});
    return () => { vivo = false; };
  }, []);
  async function cambiar(valor: string) {
    if (enVuelo.current) return;
    const responsableMiembroIdNuevo = valor || null;
    enVuelo.current = true;
    setOcupado(true);
    setError("");
    try {
      const r = await fetch(`/api/orders/${encodeURIComponent(orderId)}/collection-responsible`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ responsableMiembroId: responsableMiembroIdNuevo }),
      }).catch(() => null);
      if (!r) { setError("No se pudo guardar el responsable. Revisa tu conexión."); return; }
      if (!r.ok) {
        const json = await r.json().catch(() => null) as { error?: { message?: string } } | null;
        setError(json?.error?.message ?? "No se pudo guardar el responsable.");
        return;
      }
      await alCambiar(r, responsableMiembroIdNuevo ? "Responsable de cobro guardado." : "Responsable de cobro quitado.");
    } catch {
      setError("No se pudo actualizar el detalle. Vuelve a cargar el pedido.");
    } finally {
      enVuelo.current = false;
      setOcupado(false);
    }
  }
  if (sinEquipo) return null;
  return (
    <section aria-label="Responsable del aviso de crédito" className="rounded-2xl border bg-card p-4">
      <label htmlFor={`${id}-responsable`} className="block text-sm font-medium">Responsable del aviso «Cobro por revisar»</label>
      <select
        id={`${id}-responsable`}
        className="mt-2 min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
        value={responsableMiembroId ?? ""}
        disabled={ocupado}
        onChange={(e) => void cambiar(e.currentTarget.value)}
      >
        <option value="">Sin responsable</option>
        {miembros.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      <p className="mt-2 text-xs text-text-3">
        Solo esta persona ve el pendiente interno al vencer la fecha de seguimiento. No se envía ningún mensaje al cliente.
      </p>
      {error && <p role="alert" className="mt-2 text-sm text-danger-text">{error}</p>}
    </section>
  );
}

/**
 * 095 — Fecha de seguimiento interno de cobro. Solo se dibuja para pedidos
 * elegibles con saldo pendiente; el servidor vuelve a comprobarlo al guardar.
 */
function SeguimientoDeCobro({ orderId, estado, cobro, paymentFollowUpDate, paymentFollowUpNote, alCambiar }: {
  orderId: string; estado: string; cobro: ResumenDeCobro; paymentFollowUpDate: string | null;
  paymentFollowUpNote: string | null;
  alCambiar: (r: Response, aviso: string) => Promise<void>;
}) {
  const id = useId();
  const zona = useZonaNegocio();
  const [fecha, setFecha] = useState(paymentFollowUpDate ?? "");
  const [nota, setNota] = useState(paymentFollowUpNote ?? "");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const enVuelo = useRef(false);
  useEffect(() => { setFecha(paymentFollowUpDate ?? ""); }, [paymentFollowUpDate]);
  useEffect(() => { setNota(paymentFollowUpNote ?? ""); }, [paymentFollowUpNote]);

  if (!seguimientoCobroElegible(estado, cobro)) return null;
  const ahora = new Date();
  const hoy = fechaDeHoy(ahora, zona);
  const revisar = cobroPorRevisar({ status: estado, cobro, paymentFollowUpDate }, hoy);
  const fechaValida = esFechaValida(fecha);
  const cambioFecha = fecha !== (paymentFollowUpDate ?? "");
  const cambio = fechaValida && (cambioFecha || nota.trim() !== (paymentFollowUpNote ?? ""));

  async function guardar(valor: string | null) {
    if (enVuelo.current) return;
    if (valor !== null && !esFechaValida(valor)) { setError("Escribe una fecha válida (AAAA-MM-DD)."); return; }
    enVuelo.current = true;
    setOcupado(true);
    setError("");
    try {
      const r = await fetch(`/api/orders/${encodeURIComponent(orderId)}/payment-follow-up`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentFollowUpDate: valor, ...(valor ? { note: nota.trim() } : {}) }),
      }).catch(() => null);
      if (!r) { setError("No se pudo guardar el seguimiento. Revisa tu conexión."); return; }
      if (!r.ok) {
        const json = await r.json().catch(() => null) as { error?: { message?: string } } | null;
        setError(json?.error?.message ?? "No se pudo guardar el seguimiento.");
        return;
      }
      await alCambiar(r, valor ? "Seguimiento de cobro guardado." : "Fecha de seguimiento quitada.");
    } catch {
      setError("No se pudo actualizar el detalle. Vuelve a cargar el pedido.");
    } finally {
      enVuelo.current = false;
      setOcupado(false);
    }
  }

  return (
    <section aria-label="Seguimiento de cobro" className="rounded-2xl border bg-card p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">Seguimiento de cobro</h4>
        {revisar && <Chip tono="warning">{ETIQUETA_COBRO_POR_REVISAR}</Chip>}
      </div>
      <p className="text-sm text-text-2">
        {paymentFollowUpDate ? (
          <>Fecha de seguimiento: <time dateTime={paymentFollowUpDate}>{etiquetaDeFecha(paymentFollowUpDate, ahora, zona)}</time></>
        ) : "Sin fecha de seguimiento."}
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div className="min-w-0">
          <label htmlFor={`${id}-fecha`} className="block text-xs font-semibold text-text-2">Fecha de seguimiento</label>
          <CampoFecha id={`${id}-fecha`} className="mt-1 w-auto" value={fecha} disabled={ocupado}
            onChange={setFecha} />
        </div>
        <Button type="button" size="sm" className="min-h-11" disabled={ocupado || !cambio}
          onClick={() => void guardar(fecha)}>{cambioFecha || !paymentFollowUpDate ? "Guardar fecha" : "Guardar nota"}</Button>
        {paymentFollowUpDate && (
          <Button type="button" size="sm" variant="outline" className="min-h-11" disabled={ocupado}
            onClick={() => void guardar(null)}>Quitar fecha</Button>
        )}
      </div>
      <div className="mt-3">
        <label htmlFor={`${id}-nota`} className="block text-xs font-semibold text-text-2">Nota (opcional)</label>
        <Textarea id={`${id}-nota`} rows={2} className="mt-1" maxLength={MAX_NOTA_SEGUIMIENTO} value={nota}
          disabled={ocupado} onChange={(e) => setNota(e.target.value)} aria-describedby={`${id}-ayuda`} />
        <p id={`${id}-ayuda`} className="mt-1 text-xs text-text-3">
          Nota interna del equipo: no se envía ningún mensaje al cliente. {nota.length}/{MAX_NOTA_SEGUIMIENTO}.
          {paymentFollowUpDate ? " Quitar la fecha también la borra." : " Se guarda junto con la fecha."}
        </p>
      </div>
      <p className="mt-2 text-xs text-text-3">En Pedidos → Con saldo se marca «Cobro por revisar» desde esa fecha (hoy inclusive).</p>
      {error && <p role="alert" className="mt-2 text-sm text-danger-text">{error}</p>}
    </section>
  );
}

async function enviar(ruta: string, datos: object, clave?: string): Promise<Response | string> {
  const respuesta = await fetch(ruta, {
    method: "POST", headers: { "Content-Type": "application/json", ...(clave ? { "Idempotency-Key": clave } : {}) },
    body: JSON.stringify(datos),
  }).catch(() => null);
  if (respuesta?.ok) return respuesta;
  const json = await respuesta?.json().catch(() => null);
  return json?.error?.message ?? "No se pudo confirmar el resultado. Vuelve a intentar.";
}

function FormularioAbono({ folio, currency, saldo = 0, metodos = [], anular = false, cerrar, alEnviar }: {
  folio: string; currency: string; saldo?: number; metodos?: AjustesDePagos["methods"]; anular?: boolean;
  cerrar: () => void;
  alEnviar: (datos: { monto: number; metodo: string; referencia: string; motivo: string }) => Promise<string | void>;
}) {
  const id = useId();
  const [importe, setImporte] = useState(`${Math.trunc(saldo / 100)}.${String(saldo % 100).padStart(2, "0")}`);
  const [metodo, setMetodo] = useState(metodos[0]?.key ?? "");
  const [referencia, setReferencia] = useState("");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const enVuelo = useRef(false);
  const titulo = anular ? "Anular abono" : "Registrar abono";
  async function enviarFormulario(e: FormEvent) {
    e.preventDefault();
    if (enVuelo.current) return;
    const monto = anular ? 0 : importeDeAbono(importe);
    if (monto === null) { setError("Escribe un importe positivo, con hasta dos decimales."); return; }
    if (monto > saldo) { setError("El importe supera el saldo pendiente."); return; }
    if (anular && !motivo.trim()) { setError("Escribe el motivo de la anulación."); return; }
    enVuelo.current = true;
    setOcupado(true);
    setError("");
    try {
      const fallo = await alEnviar({ monto, metodo, referencia: referencia.trim(), motivo: motivo.trim() });
      if (fallo) setError(fallo); else cerrar();
    } catch {
      setError("No se pudo actualizar el detalle. Vuelve a cargar el pedido.");
    } finally {
      enVuelo.current = false;
      setOcupado(false);
    }
  }
  return (
    <DialogoModal etiquetadoPor={`${id}-titulo`} className="max-w-sm p-5"
      focoInicial="[data-foco-abono]" onCerrar={() => { if (!enVuelo.current) cerrar(); }}>
      <h4 id={`${id}-titulo`} className="text-base font-semibold">{titulo}</h4>
      <p className="mt-1 break-all font-mono text-xs text-text-2">{folio}</p>
      <form className="mt-4 space-y-3" onSubmit={(e) => void enviarFormulario(e)}>
        {anular ? (
          <label className="block text-sm font-medium">Motivo de anulación
            <Textarea data-foco-abono className="mt-1" required maxLength={300} value={motivo} disabled={ocupado} onChange={(e) => setMotivo(e.target.value)} />
          </label>
        ) : (
          <>
            <label className="block text-sm font-medium">Importe ({currency})
              <Input data-foco-abono className="mt-1" inputMode="decimal" required maxLength={24} value={importe} disabled={ocupado} onChange={(e) => setImporte(e.target.value)} />
            </label>
            <label className="block text-sm font-medium">Forma de pago
              <select className="mt-1 h-10 w-full rounded-md border bg-background px-3" value={metodo} required disabled={ocupado} onChange={(e) => setMetodo(e.target.value)}>
                {metodos.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium">Referencia (opcional)
              <Input className="mt-1" maxLength={200} value={referencia} disabled={ocupado} onChange={(e) => setReferencia(e.target.value)} />
            </label>
          </>
        )}
        {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={cerrar} disabled={ocupado}>Volver</Button>
          <Button type="submit" variant={anular ? "destructive" : "default"} className="min-h-11" disabled={ocupado || (!anular && !metodo)}>{ocupado ? "Guardando…" : titulo}</Button>
        </div>
      </form>
    </DialogoModal>
  );
}
