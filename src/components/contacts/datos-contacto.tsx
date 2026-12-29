"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { IdCard } from "lucide-react";
import { avisoDeCedula, leerCedula, sinNombreDeCampo, MAX_CIUDAD, MAX_CORREO } from "@/lib/datos-contacto";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SeccionPlegable } from "@/components/ui/seccion-plegable";

/** 133 — Cédula/RUC, correo y ciudad: los campos y la sección de la Bandeja. */

export type ValoresDatos = { cedula: string; email: string; city: string };
export type Repetida = { id: string; name: string };
type ConDatos = { cedula?: string | null; email?: string | null; city?: string | null };

export const DATOS_VACIOS: ValoresDatos = { cedula: "", email: "", city: "" };
export const valoresDeDatos = (c: ConDatos): ValoresDatos =>
  ({ cedula: c.cedula ?? "", email: c.email ?? "", city: c.city ?? "" });

/** Solo lo que cambió: así no se pisa lo que otra persona haya guardado. */
export const cambiosDeDatos = (antes: ValoresDatos, ahora: ValoresDatos): Partial<ValoresDatos> =>
  Object.fromEntries((Object.keys(ahora) as (keyof ValoresDatos)[])
    .filter((k) => ahora[k].trim() !== antes[k].trim())
    .map((k) => [k, ahora[k].trim()]));

export function CamposDatosContacto({ valores, onCambio, conCedula, deshabilitado = false }: {
  valores: ValoresDatos;
  onCambio: (v: ValoresDatos) => void;
  conCedula: boolean;
  deshabilitado?: boolean;
}) {
  const id = useId();
  const leida = leerCedula(valores.cedula);
  const aviso = leida.ok ? avisoDeCedula(leida.valor) : null;
  const campo = (clave: keyof ValoresDatos, etiqueta: string, extra: React.InputHTMLAttributes<HTMLInputElement>) => (
    <div className="space-y-1.5">
      <label className="text-sm font-medium" htmlFor={`${id}-${clave}`}>{etiqueta}</label>
      <Input id={`${id}-${clave}`} value={valores[clave]} disabled={deshabilitado}
        onChange={(e) => onCambio({ ...valores, [clave]: e.target.value })} {...extra} />
    </div>
  );
  return (
    <div className="space-y-3">
      {conCedula && campo("cedula", "Cédula o RUC (opcional)", { inputMode: "numeric", maxLength: 20 })}
      {conCedula && aviso && <p className="text-xs text-warning-text">{aviso}</p>}
      {campo("email", "Correo (opcional)", { type: "email", maxLength: MAX_CORREO })}
      {campo("city", "Ciudad (opcional)", { maxLength: MAX_CIUDAD })}
    </div>
  );
}

export function AvisoRepetida({ personas }: { personas: Repetida[] }) {
  return (
    <p role="status" className="rounded-md border border-warning-soft bg-warning-tint px-3 py-2 text-[13px] text-warning-text">
      Guardado. Esta cédula también está en:{" "}
      {personas.map((p, i) => (
        <span key={p.id}>
          {i > 0 && ", "}
          <Link href={`/inbox?contact=${p.id}`} className="font-semibold underline underline-offset-2">{p.name}</Link>
        </span>
      ))}
    </p>
  );
}

/**
 * Sección del panel de la Bandeja. La respuesta trae `cedula` solo a quien puede
 * editar contactos: sin esa llave, los datos son de solo lectura.
 */
export function DatosDelCliente({ contactId }: { contactId: string }) {
  const [inicial, setInicial] = useState<ValoresDatos | null>(null);
  const [valores, setValores] = useState<ValoresDatos>(DATOS_VACIOS);
  const [edita, setEdita] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [repetida, setRepetida] = useState<Repetida[]>([]);

  useEffect(() => {
    const ctrl = new AbortController();
    void fetch(`/api/contacts/${contactId}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { contact?: ConDatos } | null) => {
        if (!d?.contact || !("email" in d.contact)) return;
        setEdita("cedula" in d.contact);
        setInicial(valoresDeDatos(d.contact));
        setValores(valoresDeDatos(d.contact));
      })
      .catch(() => null);
    return () => ctrl.abort();
  }, [contactId]);

  if (!inicial) return null;
  const cambios = cambiosDeDatos(inicial, valores);

  async function guardar() {
    setGuardando(true); setError(""); setRepetida([]);
    const r = await fetch(`/api/contacts/${contactId}`, {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(cambios),
    }).catch(() => null);
    const d = await r?.json().catch(() => null) as
      { contact?: ConDatos; cedulaRepetida?: Repetida[]; error?: { message?: string } } | null;
    setGuardando(false);
    if (!r?.ok || !d?.contact) { setError(sinNombreDeCampo(d?.error?.message) ?? "No se pudieron guardar los datos."); return; }
    setInicial(valoresDeDatos(d.contact));
    setValores(valoresDeDatos(d.contact));
    setRepetida(d.cedulaRepetida ?? []);
  }

  const resumen = [inicial.cedula, inicial.city].filter(Boolean).join(" · ") || inicial.email || "Sin datos";

  return (
    <SeccionPlegable titulo="Datos del cliente" icono={<IdCard className="h-4 w-4" />} resumen={resumen}
      clave="detalles-datos" className="px-3 py-1">
      <div className="space-y-2 px-1 pb-2 pt-1">
        {edita ? (
          <>
            <CamposDatosContacto valores={valores} onCambio={setValores} conCedula deshabilitado={guardando} />
            {error && <p role="alert" className="text-xs text-danger-text">{error}</p>}
            {repetida.length > 0 && <AvisoRepetida personas={repetida} />}
            <Button size="sm" variant="secondary" disabled={guardando || Object.keys(cambios).length === 0}
              onClick={() => void guardar()}>
              {guardando ? "Guardando…" : "Guardar datos"}
            </Button>
          </>
        ) : (
          <dl className="space-y-1 text-sm">
            <div><dt className="kicker">Correo</dt><dd className="break-all">{inicial.email || "Sin correo"}</dd></div>
            <div><dt className="kicker">Ciudad</dt><dd>{inicial.city || "Sin ciudad"}</dd></div>
          </dl>
        )}
      </div>
    </SeccionPlegable>
  );
}
