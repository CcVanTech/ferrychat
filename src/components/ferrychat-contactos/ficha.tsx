"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Pencil, Trash2, TriangleAlert, X } from "lucide-react";
import { StartConversation } from "@/components/contacts/start-conversation";
import { chip, enviar } from "@/components/ferrychat-inventario/comunes";
import { leerExtra, type DireccionGuardada, type ExtraContacto } from "@/components/inbox/direcciones-cliente";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { componerDireccion, ETIQUETA_ORIGEN, ORIGENES } from "@/lib/direccion";
import { formatTotales } from "@/lib/money";
import { saldoDeContacto, type SaldoPendiente } from "@/lib/saldos";
import type { Cliente } from "./contactos";

const ETIQUETA = "block text-xs font-semibold text-text-2";
const VACIA = { label: "", city: "", street: "", crossStreet: "", houseNumber: "", sector: "", province: "", reference: "", isPrimary: false };
const CAMPOS = [
  ["label", "Etiqueta *"], ["city", "Ciudad *"], ["street", "Calle principal *"], ["crossStreet", "Calle secundaria"],
  ["houseNumber", "Nº / Lote"], ["sector", "Sector / Barrio"], ["province", "Provincia"], ["reference", "Referencia"],
] as const;

/** Ficha del cliente (nuevo o editar), en un panel a la derecha. */
export function Ficha({
  cliente, saldos, onCerrar, onCambio,
}: {
  cliente: Cliente | null;
  saldos: SaldoPendiente[];
  onCerrar: () => void;
  onCambio: (id?: string) => Promise<void>;
}) {
  const [v, setV] = useState({
    name: cliente?.name ?? "", taxId: cliente?.taxId ?? "", phone: cliente?.phone ?? "", email: cliente?.email ?? "",
    city: cliente?.city ?? "", company: cliente?.company ?? "", notes: cliente?.notes ?? "", origin: cliente?.origin ?? null,
  });
  const [extra, setExtra] = useState<ExtraContacto | null>(null);
  const [edicion, setEdicion] = useState<{ id: string | null; campos: typeof VACIA } | null>(null);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const id = cliente?.id;
  useEffect(() => { if (id) void leerExtra(id).then(setExtra); }, [id]);
  const debe = cliente ? saldoDeContacto(saldos, cliente.id) : null;

  async function guardar() {
    setOcupado(true); setError(""); setAviso("");
    const datos = { origin: v.origin, taxId: v.taxId.trim() || null, email: v.email.trim() || null, city: v.city.trim() || null, company: v.company.trim() || null };
    let destino = id;
    let fallo: string | null = null;
    if (!destino) {
      const r = await fetch("/api/contacts", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: v.name.trim(), phone: v.phone.replace(/\D/g, ""), ...(v.notes.trim() ? { notes: v.notes } : {}) }),
      }).catch(() => null);
      const d = (await r?.json().catch(() => null)) as { contact?: { id: string }; error?: { message?: string } } | null;
      destino = d?.contact?.id;
      if (!destino) fallo = d?.error?.message ?? "No se pudo crear el contacto. Revisa el teléfono con código de país.";
    } else {
      fallo = await enviar(`/api/contacts/${destino}`, "PATCH", { name: v.name.trim(), notes: v.notes.trim() || null });
    }
    if (!fallo && destino) fallo = await enviar(`/api/contacts/${destino}/extra`, "PATCH", datos);
    setOcupado(false);
    if (fallo) { setError(fallo); return; }
    setAviso("Guardado.");
    await onCambio(destino);
  }

  async function archivar() {
    const fallo = await enviar(`/api/contacts/${id}`, "PATCH", { archived: !cliente!.archivedAt });
    if (fallo) { setError(fallo); return; }
    await onCambio();
    onCerrar();
  }

  async function direccion(url: string, method: string, body?: unknown) {
    setError("");
    const fallo = await enviar(url, method, body);
    if (fallo) { setError(fallo); return false; }
    setExtra(await leerExtra(id!));
    return true;
  }
  const base = `/api/contacts/${id}/addresses`;
  async function guardarDireccion() {
    const ok = await direccion(edicion!.id ? `${base}/${edicion!.id}` : base, edicion!.id ? "PATCH" : "POST", edicion!.campos);
    if (ok) setEdicion(null);
  }
  const editar = (d: DireccionGuardada) =>
    setEdicion({
      id: d.id,
      campos: {
        label: d.label, city: d.city, street: d.street, crossStreet: d.crossStreet ?? "", houseNumber: d.houseNumber ?? "",
        sector: d.sector ?? "", province: d.province ?? "", reference: d.reference ?? "", isPrimary: Boolean(d.isPrimary),
      },
    });

  const campo = (etiqueta: string, clave: "name" | "taxId" | "phone" | "email" | "city" | "company", extraProps: object = {}) => (
    <label className={ETIQUETA}>{etiqueta}
      <Input className="mt-1" value={v[clave]} onChange={(e) => setV({ ...v, [clave]: e.target.value })} {...extraProps} />
    </label>
  );
  const completo = v.name.trim() && (id || v.phone.replace(/\D/g, "").length >= 7);
  const listaDirecciones = extra?.addresses ?? [];

  return (
    <aside aria-label="Ficha del cliente" className="w-[380px] shrink-0 space-y-3 overflow-y-auto border-l p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-base font-bold">{cliente ? cliente.name : "Nuevo contacto"}</h2>
          {cliente && (
            <p className="truncate text-xs text-text-2">
              {cliente.company ? `${cliente.company} · ` : ""}cliente desde {new Date(cliente.createdAt).toLocaleDateString("es-EC", { day: "numeric", month: "short", year: "numeric" }).replace(/\./g, "")}
            </p>
          )}
        </div>
        <button type="button" aria-label="Cerrar la ficha" onClick={onCerrar} className="rounded-md p-2 text-text-2 hover:bg-accent"><X className="h-4 w-4" /></button>
      </div>
      {cliente && (
        <div className="flex flex-wrap items-center gap-2">
          {cliente.hasChat && (
            <Link href={`/inbox?contact=${cliente.id}`} className="inline-flex h-9 items-center rounded-md bg-brand px-3 text-[13px] font-semibold text-brand-fg">Abrir chat</Link>
          )}
          {debe && (
            <Link href={`/orders#pedido=${debe.pedidos[0]!.orderId}`} className="inline-flex h-9 items-center rounded-md border px-3 text-[13px] font-semibold hover:bg-accent">
              Cobrar {formatTotales(debe.totales)}
            </Link>
          )}
          <Button variant="outline" className="h-9" onClick={() => void archivar()}>{cliente.archivedAt ? "Desarchivar" : "Archivar"}</Button>
          {!cliente.hasChat && <StartConversation contactId={cliente.id} onStarted={(cv) => window.location.assign(`/inbox?conversation=${cv}`)} />}
        </div>
      )}
      {debe && (
        <p className="flex items-center gap-2 rounded-md border border-danger-soft bg-danger-tint px-3 py-2 text-[13px] font-semibold text-danger-text">
          <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden />
          Saldo pendiente {formatTotales(debe.totales)} · {debe.pedidos.length} {debe.pedidos.length === 1 ? "pedido" : "pedidos"}
        </p>
      )}
      <h3 className="kicker text-text-2">Datos</h3>
      <div className="grid grid-cols-2 gap-2">
        {campo("Nombre *", "name", { maxLength: 120 })}
        {campo("Cédula / RUC", "taxId", { maxLength: 20, inputMode: "numeric" })}
        {campo(cliente ? "Teléfono WhatsApp" : "Teléfono (con código) *", "phone", { disabled: Boolean(cliente), inputMode: "tel", placeholder: "593…" })}
        {campo("Correo", "email", { maxLength: 160, type: "email" })}
        {campo("Ciudad", "city", { maxLength: 120 })}
        {campo("Empresa", "company", { maxLength: 160 })}
      </div>
      <h3 className="kicker text-text-2">Origen del cliente</h3>
      <div role="group" aria-label="Origen del cliente" className="flex flex-wrap gap-1.5">
        {ORIGENES.map((o) => (
          <button key={o} type="button" aria-pressed={v.origin === o} className={chip(v.origin === o)} onClick={() => setV({ ...v, origin: v.origin === o ? null : o })}>
            {ETIQUETA_ORIGEN[o]}
          </button>
        ))}
      </div>
      {cliente && (
        <>
          <h3 className="kicker text-text-2">Direcciones</h3>
          {listaDirecciones.map((d) => (
            <div key={d.id} className="flex items-start justify-between gap-2 border-b border-dashed pb-2">
              <div className="min-w-0 text-[13px]">
                <span className="font-bold">{d.label}</span>
                {d.isPrimary && <span className="ml-2 rounded-full border border-success-soft bg-success-tint px-2 text-xs font-semibold text-success-text">Principal</span>}
                <p className="text-xs text-text-2">{componerDireccion(d)}</p>
              </div>
              <span className="flex shrink-0">
                <button type="button" aria-label={`Editar dirección ${d.label}`} onClick={() => editar(d)} className="rounded p-1.5 text-text-2 hover:bg-accent"><Pencil className="h-4 w-4" /></button>
                <button type="button" aria-label={`Eliminar dirección ${d.label}`} onClick={() => void direccion(`${base}/${d.id}`, "DELETE")} className="rounded p-1.5 text-text-2 hover:bg-accent"><Trash2 className="h-4 w-4" /></button>
              </span>
            </div>
          ))}
          {!edicion ? (
            <Button variant="outline" className="h-9" onClick={() => setEdicion({ id: null, campos: VACIA })}>+ Agregar otra dirección</Button>
          ) : (
            <div className="space-y-2 rounded-lg border p-3">
              <h4 className="kicker text-text-2">{edicion.id ? "Editar dirección" : "Nueva dirección"}</h4>
              <div className="grid grid-cols-2 gap-2">
                {CAMPOS.map(([clave, etiqueta]) => (
                  <label key={clave} className={`${ETIQUETA} ${clave === "reference" ? "col-span-2" : ""}`}>{etiqueta}
                    <Input className="mt-1" maxLength={clave === "reference" ? 300 : 120} value={edicion.campos[clave]}
                      onChange={(e) => setEdicion({ ...edicion, campos: { ...edicion.campos, [clave]: e.target.value } })} />
                  </label>
                ))}
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={edicion.campos.isPrimary} onChange={(e) => setEdicion({ ...edicion, campos: { ...edicion.campos, isPrimary: e.target.checked } })} />
                Dirección principal
              </label>
              <div className="flex gap-2">
                <Button className="h-9" disabled={!edicion.campos.label.trim() || !edicion.campos.street.trim() || !edicion.campos.city.trim()} onClick={() => void guardarDireccion()}>Guardar dirección</Button>
                <Button variant="ghost" className="h-9" onClick={() => setEdicion(null)}>Cancelar</Button>
              </div>
            </div>
          )}
        </>
      )}
      <h3 className="kicker text-text-2">Notas</h3>
      <Textarea aria-label="Notas" rows={3} maxLength={4000} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} />
      {error && <p role="alert" className="text-[13px] text-danger-text">{error}</p>}
      {aviso && <p role="status" className="text-[13px] font-semibold text-success-text">{aviso}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" className="h-9" onClick={onCerrar}>Cancelar</Button>
        <Button className="h-9" disabled={!completo || ocupado} onClick={() => void guardar()}>{ocupado ? "Guardando…" : "Guardar"}</Button>
      </div>
    </aside>
  );
}
