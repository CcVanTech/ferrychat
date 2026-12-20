"use client";

import { useCallback, useEffect, useState } from "react";
import { MapPin, Pencil, Plus, Star, Trash2 } from "lucide-react";
import type { DireccionGuardada } from "@/lib/pedidos-entrega";
import { lineaDeDireccion, nombreDeDireccion } from "@/lib/pedidos-entrega";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DialogoModal } from "@/components/ui/dialogo-modal";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/utils";

/**
 * 091 — Direcciones de entrega de un contacto en su ficha (panel de Contactos).
 * Usa las mismas rutas que T1 (`/api/contacts/[id]/addresses`): crear, editar,
 * eliminar y «Marcar como principal». No duplica la lógica del servidor: solo
 * llama a las rutas y muestra sus errores tal como llegan.
 */

type Campos = { label: string; street: string; city: string; sector: string; reference: string };
const CAMPOS_VACIOS: Campos = { label: "", street: "", city: "", sector: "", reference: "" };

function aCampos(d: DireccionGuardada): Campos {
  return {
    label: d.label ?? "", street: d.street, city: d.city ?? "",
    sector: d.sector ?? "", reference: d.reference ?? "",
  };
}

export function DireccionesContacto({ contactId }: { contactId: string }) {
  const [lista, setLista] = useState<DireccionGuardada[] | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [form, setForm] = useState<{ modo: "crear" | "editar"; direccion?: DireccionGuardada } | null>(null);
  const [borrando, setBorrando] = useState<DireccionGuardada | null>(null);

  const cargar = useCallback(async () => {
    setFallo(null);
    const r = await fetch(`/api/contacts/${encodeURIComponent(contactId)}/addresses`, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) {
      setFallo("No se pudieron cargar las direcciones.");
      setLista(null);
      return;
    }
    const data = (await r.json()) as { addresses: DireccionGuardada[] };
    setLista(data.addresses);
  }, [contactId]);

  useEffect(() => { void cargar(); }, [cargar]);

  async function guardar(campos: Campos, modo: "crear" | "editar", direccionId?: string) {
    setOcupado(modo);
    setFallo(null);
    const ruta = `/api/contacts/${encodeURIComponent(contactId)}/addresses${direccionId ? `/${encodeURIComponent(direccionId)}` : ""}`;
    const r = await fetch(ruta, {
      method: direccionId ? "PATCH" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        label: campos.label, street: campos.street, city: campos.city,
        sector: campos.sector, reference: campos.reference,
      }),
    }).catch(() => null);
    setOcupado(null);
    if (!r?.ok) {
      const data = (await r?.json().catch(() => null)) as { error?: { message?: string } } | null;
      setFallo(data?.error?.message ?? "No se pudo guardar la dirección.");
      return false;
    }
    setForm(null);
    await cargar();
    return true;
  }

  async function marcarPrincipal(d: DireccionGuardada) {
    setOcupado(`principal:${d.id}`);
    setFallo(null);
    const r = await fetch(`/api/contacts/${encodeURIComponent(contactId)}/addresses/${encodeURIComponent(d.id)}`, {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ isPrimary: true }),
    }).catch(() => null);
    setOcupado(null);
    if (!r?.ok) {
      const data = (await r?.json().catch(() => null)) as { error?: { message?: string } } | null;
      setFallo(data?.error?.message ?? "No se pudo marcar la dirección como principal.");
      return;
    }
    await cargar();
  }

  async function eliminar(d: DireccionGuardada) {
    setOcupado(`eliminar:${d.id}`);
    setFallo(null);
    const r = await fetch(`/api/contacts/${encodeURIComponent(contactId)}/addresses/${encodeURIComponent(d.id)}`, {
      method: "DELETE",
    }).catch(() => null);
    setOcupado(null);
    setBorrando(null);
    if (!r?.ok) {
      const data = (await r?.json().catch(() => null)) as { error?: { message?: string } } | null;
      setFallo(data?.error?.message ?? "No se pudo eliminar la dirección.");
      return;
    }
    await cargar();
  }

  if (lista === null && !fallo) {
    return <p className="text-sm text-text-3" role="status">Cargando direcciones…</p>;
  }

  return (
    <section aria-label="Direcciones" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold tracking-tight">Direcciones</h3>
        <Button type="button" variant="outline" size="sm" className="h-8 rounded-full" onClick={() => setForm({ modo: "crear" })}>
          <Plus className="h-4 w-4" aria-hidden /> Agregar
        </Button>
      </div>

      {fallo && <p role="alert" className="rounded-md border border-danger-soft bg-danger-tint px-3 py-2 text-xs text-danger-text">{fallo}</p>}

      {lista !== null && lista.length === 0 && (
        <div className="rounded-xl border border-dashed px-3 py-4 text-center">
          <MapPin aria-hidden className="mx-auto h-5 w-5 text-text-3" />
          <p className="mt-1.5 text-sm font-medium">Sin direcciones</p>
          <p className="mx-auto mt-0.5 max-w-xs text-xs text-text-2">
            Guarda una dirección de entrega para este cliente y reutilízala en sus pedidos.
          </p>
          <Button type="button" variant="outline" size="sm" className="mt-3 h-8 rounded-full" onClick={() => setForm({ modo: "crear" })}>
            <Plus className="h-4 w-4" aria-hidden /> Agregar dirección
          </Button>
        </div>
      )}

      {lista !== null && lista.length > 0 && (
        <ul className="space-y-1.5">
          {lista.map((d) => {
            const principal = d.isPrimary;
            const nombre = nombreDeDireccion(d);
            const detalle = d.label?.trim() ? lineaDeDireccion(d) : lineaDeDireccion({ ...d, street: "" });
            return (
              <li key={d.id} className="rounded-xl border px-3 py-2.5">
                <div className="flex items-start gap-2">
                  <MapPin aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-text-2" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[13px] font-semibold text-foreground [overflow-wrap:anywhere]">{nombre}</span>
                      {principal && <Chip tono="info">Principal</Chip>}
                    </div>
                    {detalle && <p className="text-xs text-text-2 [overflow-wrap:anywhere]">{detalle}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    {!principal && (
                      <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-xs"
                        disabled={ocupado !== null} title="Marcar como principal"
                        onClick={() => void marcarPrincipal(d)}>
                        <Star className="h-3.5 w-3.5" aria-hidden /> Principal
                      </Button>
                    )}
                    <Button type="button" variant="ghost" size="icon" aria-label={`Editar ${nombre}`} title="Editar"
                      disabled={ocupado !== null} onClick={() => setForm({ modo: "editar", direccion: d })}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" aria-label={`Eliminar ${nombre}`} title="Eliminar"
                      disabled={ocupado !== null} onClick={() => setBorrando(d)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {form && (
        <FormularioDireccion
          inicial={form.modo === "editar" && form.direccion ? aCampos(form.direccion) : CAMPOS_VACIOS}
          titulo={form.modo === "editar" ? "Editar dirección" : "Nueva dirección"}
          ocupado={ocupado === form.modo}
          onCerrar={() => setForm(null)}
          onGuardar={async (campos) => {
            if (form.modo === "editar" && form.direccion) {
              return guardar(campos, "editar", form.direccion.id);
            }
            return guardar(campos, "crear");
          }}
        />
      )}

      {borrando && (
        <DialogoModal role="alertdialog" etiqueta="Eliminar dirección" onCerrar={() => setBorrando(null)}>
          <div className="max-w-sm p-5">
            <h3 className="font-semibold">¿Eliminar esta dirección?</h3>
            <p className="mt-1 text-sm text-text-2">
              Los pedidos que ya la usan conservan su texto; solo se quita de la lista del cliente.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setBorrando(null)} disabled={ocupado !== null}>Cancelar</Button>
              <Button variant="destructive" onClick={() => void eliminar(borrando)} disabled={ocupado !== null}>
                {ocupado === `eliminar:${borrando.id}` ? "Eliminando…" : "Eliminar"}
              </Button>
            </div>
          </div>
        </DialogoModal>
      )}
    </section>
  );
}

function FormularioDireccion({
  inicial, titulo, ocupado, onCerrar, onGuardar,
}: {
  inicial: Campos; titulo: string; ocupado: boolean;
  onCerrar: () => void; onGuardar: (c: Campos) => Promise<boolean>;
}) {
  const [campos, setCampos] = useState<Campos>(inicial);
  const [error, setError] = useState<string | null>(null);
  const listo = campos.street.trim().length > 0;

  const set = (k: keyof Campos) => (v: string) => setCampos((c) => ({ ...c, [k]: v }));

  async function enviar() {
    setError(null);
    if (!listo) { setError("La calle y número son obligatorios."); return; }
    const ok = await onGuardar(campos);
    if (!ok) return;
  }

  return (
    <DialogoModal etiqueta={titulo} onCerrar={onCerrar}>
      <form className="w-full max-w-md space-y-3 p-5" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
        <h3 className="font-semibold">{titulo}</h3>
        <Campo etiqueta="Alias (opcional)">
          <Input maxLength={60} value={campos.label} onChange={(e) => set("label")(e.target.value)} placeholder="Casa, oficina…" />
        </Campo>
        <Campo etiqueta="Calle y número">
          <Input required maxLength={200} value={campos.street} onChange={(e) => set("street")(e.target.value)} placeholder="Av. 9 de Octubre 123" />
        </Campo>
        <div className="grid grid-cols-2 gap-2">
          <Campo etiqueta="Sector">
            <Input maxLength={100} value={campos.sector} onChange={(e) => set("sector")(e.target.value)} />
          </Campo>
          <Campo etiqueta="Ciudad">
            <Input maxLength={100} value={campos.city} onChange={(e) => set("city")(e.target.value)} />
          </Campo>
        </div>
        <Campo etiqueta="Referencia">
          <Input maxLength={300} value={campos.reference} onChange={(e) => set("reference")(e.target.value)} placeholder="Portón azul, junto a la farmacia…" />
        </Campo>
        {error && <p role="alert" className="text-xs text-danger-text">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onCerrar} disabled={ocupado}>Cancelar</Button>
          <Button type="submit" disabled={!listo || ocupado}>{ocupado ? "Guardando…" : "Guardar"}</Button>
        </div>
      </form>
    </DialogoModal>
  );
}

function Campo({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm font-medium">
      <span className={cn("text-[13px]")}>{etiqueta}</span>
      <span className="mt-1 block">{children}</span>
    </label>
  );
}
