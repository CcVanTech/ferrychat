"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { componerDireccion, type CamposDireccion } from "@/lib/direccion";
import { cn } from "@/lib/utils";

export type DireccionGuardada = CamposDireccion & { id: string };
export type ExtraContacto = { origin: string | null; createdAt: string; addresses: DireccionGuardada[] };

const CAMPOS = [
  ["label", "Etiqueta *", "Obra, Oficina, Casa…"],
  ["street", "Calle principal *", ""],
  ["crossStreet", "Calle secundaria", ""],
  ["houseNumber", "Nº / Lote", ""],
  ["sector", "Sector / Barrio", ""],
  ["city", "Ciudad *", ""],
  ["reference", "Referencia de entrega", ""],
] as const;

const VACIA = { label: "", street: "", crossStreet: "", houseNumber: "", sector: "", city: "", reference: "" };

/**
 * Direcciones guardadas del cliente y el formulario por campos para agregar otra.
 * Con `onElegir` (pestaña Entrega) pulsar una la pone en el pedido.
 */
export function DireccionesCliente({
  contactId, direcciones, onGuardada, onElegir, actual,
}: {
  contactId: string;
  direcciones: DireccionGuardada[];
  onGuardada: (extra: ExtraContacto) => void;
  onElegir?: (texto: string) => void;
  actual?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const [campos, setCampos] = useState(VACIA);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const completa = campos.label.trim() && campos.street.trim() && campos.city.trim();

  async function guardar() {
    setOcupado(true); setError("");
    const r = await fetch(`/api/contacts/${encodeURIComponent(contactId)}/addresses`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(campos),
    }).catch(() => null);
    setOcupado(false);
    if (!r?.ok) { setError("No se pudo guardar la dirección. Vuelve a intentar."); return; }
    onGuardada((await r.json()) as ExtraContacto);
    onElegir?.(componerDireccion(campos));
    setCampos(VACIA); setAbierto(false);
  }

  return (
    <div className="space-y-2">
      {direcciones.map((d) => {
        const texto = componerDireccion(d);
        const contenido = (
          <>
            <span className="block text-[13px] font-semibold">{d.label}</span>
            <span className="block text-xs text-text-2">{texto}</span>
          </>
        );
        return onElegir ? (
          <button
            key={d.id} type="button" aria-pressed={actual === texto} onClick={() => onElegir(texto)}
            className={cn(
              "block w-full rounded-md border p-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              actual === texto ? "border-brand bg-brand-tint" : "hover:bg-accent"
            )}
          >
            {contenido}
          </button>
        ) : (
          <div key={d.id}>{contenido}</div>
        );
      })}
      {!abierto ? (
        <Button type="button" variant="outline" className="h-9 px-3" onClick={() => setAbierto(true)}>+ Agregar dirección</Button>
      ) : (
        <div className="space-y-2 rounded-xl border p-3">
          {CAMPOS.map(([clave, etiqueta, ejemplo]) => (
            <label key={clave} className="block text-xs font-semibold text-text-2">
              {etiqueta}
              <Input
                className="mt-1" maxLength={clave === "reference" ? 300 : 120} placeholder={ejemplo}
                value={campos[clave]} onChange={(e) => setCampos({ ...campos, [clave]: e.target.value })}
              />
            </label>
          ))}
          {error && <p role="alert" className="text-xs text-danger-text">{error}</p>}
          <div className="flex gap-2">
            <Button type="button" className="h-9 px-3" disabled={!completa || ocupado} onClick={() => void guardar()}>
              {ocupado ? "Guardando…" : "Guardar dirección"}
            </Button>
            <Button type="button" variant="ghost" className="h-9 px-3" onClick={() => setAbierto(false)}>Cancelar</Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Carga el origen y las direcciones; `null` mientras llegan o si fallan. */
export async function leerExtra(contactId: string): Promise<ExtraContacto | null> {
  const r = await fetch(`/api/contacts/${encodeURIComponent(contactId)}/extra`).catch(() => null);
  return r?.ok ? ((await r.json()) as ExtraContacto) : null;
}
