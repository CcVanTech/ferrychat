"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { chip, enviar, SELECT } from "@/components/ferrychat-inventario/comunes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PERMISOS_MIEMBRO, type ClavePermiso } from "@/lib/permisos";
import { MAX_POR_HOJA, MIN_POR_HOJA, cuadricula } from "@/lib/envios";
import type { AjustesNegocio } from "@/server/business";

const ETIQUETA = "block text-xs font-semibold text-text-2";

/** Lee y guarda los ajustes del negocio; solo el propietario guarda. */
export function useNegocio() {
  const [datos, setDatos] = useState<AjustesNegocio | null>(null);
  const [error, setError] = useState("");
  const cargar = useCallback(async () => {
    const r = await fetch("/api/settings/business").catch(() => null);
    if (!r?.ok) { setError("No se pudieron cargar los ajustes."); return; }
    setDatos((await r.json()) as AjustesNegocio);
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);
  const guardar = async (cambios: Partial<AjustesNegocio>): Promise<string | null> => {
    const fallo = await enviar("/api/settings/business", "PUT", cambios);
    if (!fallo) await cargar();
    return fallo;
  };
  return { datos, error, guardar };
}

function Tarjeta({ titulo, children, pie }: { titulo: string; children: ReactNode; pie?: ReactNode }) {
  return (
    <section className="max-w-2xl space-y-3 rounded-lg border p-4">
      <h3 className="text-sm font-bold">{titulo}</h3>
      {children}
      {pie}
    </section>
  );
}

function Guardar({ onGuardar, deshabilitado }: { onGuardar: () => Promise<string | null>; deshabilitado?: boolean }) {
  const [estado, setEstado] = useState("");
  const [ocupado, setOcupado] = useState(false);
  return (
    <div className="flex items-center gap-3">
      <Button className="h-9" disabled={deshabilitado || ocupado} onClick={async () => { setOcupado(true); setEstado(""); const f = await onGuardar(); setOcupado(false); setEstado(f ?? "Guardado ✓"); }}>Guardar</Button>
      {estado && <p role="status" className={`text-[13px] ${estado.startsWith("Guardado") ? "font-semibold text-success-text" : "text-danger-text"}`}>{estado}</p>}
    </div>
  );
}

/** Empresa: lo que sale como remitente de las etiquetas. */
export function EmpresaCard({ puedeEditar, nombre }: { puedeEditar: boolean; nombre: string }) {
  const { datos, error, guardar } = useNegocio();
  const [v, setV] = useState({ taxId: "", phone: "", city: "", address: "" });
  useEffect(() => { if (datos) setV({ taxId: datos.taxId ?? "", phone: datos.phone ?? "", city: datos.city ?? "", address: datos.address ?? "" }); }, [datos]);
  if (error) return <p role="alert" className="text-sm text-danger-text">{error}</p>;
  if (!datos) return <p role="status" className="text-sm text-text-3">Cargando…</p>;
  const campo = (e: string, k: keyof typeof v, extra: object = {}) => (
    <label className={ETIQUETA}>{e}<Input className="mt-1" disabled={!puedeEditar} value={v[k]} onChange={(ev) => setV({ ...v, [k]: ev.target.value })} {...extra} /></label>
  );
  return (
    <Tarjeta titulo={`Datos de ${nombre} (salen en las etiquetas de envío)`} pie={puedeEditar ? <Guardar onGuardar={() => guardar(v)} /> : <p className="text-xs text-text-3">Solo el propietario cambia estos datos.</p>}>
      <div className="grid grid-cols-2 gap-3">
        {campo("RUC", "taxId", { maxLength: 20, inputMode: "numeric" })}
        {campo("Teléfono", "phone", { maxLength: 40, inputMode: "tel" })}
        {campo("Ciudad", "city", { maxLength: 120 })}
        {campo("Dirección (sale como remitente)", "address", { maxLength: 200 })}
      </div>
    </Tarjeta>
  );
}

/** Qué puede hacer un Miembro; el servidor lo aplica en cada acción. */
export function PermisosCard({ puedeEditar }: { puedeEditar: boolean }) {
  const { datos, error, guardar } = useNegocio();
  const [permisos, setPermisos] = useState<Record<ClavePermiso, boolean> | null>(null);
  useEffect(() => { if (datos) setPermisos(datos.memberPerms); }, [datos]);
  if (error) return <p role="alert" className="text-sm text-danger-text">{error}</p>;
  if (!permisos) return <p role="status" className="text-sm text-text-3">Cargando permisos…</p>;
  return (
    <Tarjeta titulo="Qué puede hacer un Miembro" pie={puedeEditar ? <Guardar onGuardar={() => guardar({ memberPerms: permisos })} /> : <p className="text-xs text-text-3">Solo el propietario cambia los permisos.</p>}>
      <table className="w-full border-collapse text-[13px]">
        <thead><tr><th className="border-b py-1 text-left text-xs text-text-2">Permiso</th><th className="border-b py-1 text-xs text-text-2">Propietario</th><th className="border-b py-1 text-xs text-text-2">Miembro</th></tr></thead>
        <tbody>
          <tr><td className="border-b py-1.5">Responder chats, crear pedidos y registrar abonos</td><td className="border-b text-center">✔</td><td className="border-b text-center">✔</td></tr>
          {PERMISOS_MIEMBRO.map(([k, etiqueta]) => (
            <tr key={k}>
              <td className="border-b py-1.5">{etiqueta}</td>
              <td className="border-b text-center">✔</td>
              <td className="border-b text-center"><input type="checkbox" aria-label={`${etiqueta} (Miembro)`} disabled={!puedeEditar} checked={permisos[k]} onChange={(e) => setPermisos({ ...permisos, [k]: e.target.checked })} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Tarjeta>
  );
}

const METODOS = [["efectivo", "Efectivo"], ["transferencia", "Transferencia"], ["tarjeta", "Tarjeta"]] as const;

/** Pagos e impuestos: formas de pago, IVA por defecto y recordatorio de cobro. */
export function PagosCard({ puedeEditar }: { puedeEditar: boolean }) {
  const { datos, error, guardar } = useNegocio();
  const [v, setV] = useState({ metodos: ["efectivo"] as string[], iva: "15", transfer: "", dias: "" });
  useEffect(() => { if (datos) setV({ metodos: datos.paymentMethods, iva: String(datos.defaultTaxBps / 100), transfer: datos.transferInfo ?? "", dias: datos.reminderDays === null ? "" : String(datos.reminderDays) }); }, [datos]);
  if (error) return <p role="alert" className="text-sm text-danger-text">{error}</p>;
  if (!datos) return <p role="status" className="text-sm text-text-3">Cargando…</p>;
  const iva = Math.round(Number(v.iva.replace(",", ".")) * 100);
  return (
    <Tarjeta titulo="Pagos e impuestos" pie={puedeEditar ? <Guardar deshabilitado={v.metodos.length === 0 || !(iva >= 0 && iva <= 10000)} onGuardar={() => guardar({ paymentMethods: v.metodos as AjustesNegocio["paymentMethods"], defaultTaxBps: iva, transferInfo: v.transfer, reminderDays: v.dias ? Number(v.dias) : null })} /> : <p className="text-xs text-text-3">Solo el propietario cambia estos datos.</p>}>
      <div><span className={ETIQUETA}>Formas de pago que se aceptan</span>
        <div className="mt-1 flex gap-1.5">
          {METODOS.map(([k, n]) => <button key={k} type="button" disabled={!puedeEditar} aria-pressed={v.metodos.includes(k)} className={chip(v.metodos.includes(k))} onClick={() => setV({ ...v, metodos: v.metodos.includes(k) ? v.metodos.filter((x) => x !== k) : [...v.metodos, k] })}>{n}</button>)}
        </div>
      </div>
      <label className={ETIQUETA}>IVA por defecto (%) — se propone al crear un producto<Input className="mt-1 w-32" disabled={!puedeEditar} inputMode="decimal" value={v.iva} onChange={(e) => setV({ ...v, iva: e.target.value })} /></label>
      <label className={ETIQUETA}>Datos para transferencia (se muestran al cobrar)<Textarea className="mt-1" rows={2} maxLength={300} disabled={!puedeEditar} value={v.transfer} onChange={(e) => setV({ ...v, transfer: e.target.value })} /></label>
      <label className={ETIQUETA}>Recordatorio de cobro sugerido (días, vacío = no sugerir)<Input className="mt-1 w-32" disabled={!puedeEditar} inputMode="numeric" value={v.dias} onChange={(e) => setV({ ...v, dias: e.target.value.replace(/\D/g, "") })} /></label>
      <p className="text-xs text-text-3">Los precios se escriben sin IVA. No se guardan tarjetas ni claves bancarias: la app solo registra el abono.</p>
    </Tarjeta>
  );
}

/** Impresión y etiquetas: formato por defecto y qué datos salen. */
export function EtiquetasCard({ puedeEditar }: { puedeEditar: boolean }) {
  const { datos, error, guardar } = useNegocio();
  const [v, setV] = useState({ formato: "a4" as "a4" | "termica", porHoja: 8, telefono: true, saldo: true });
  useEffect(() => { if (datos) setV({ formato: datos.labelFormat, porHoja: datos.labelPerSheet, telefono: datos.labelShowPhone, saldo: datos.labelShowBalance }); }, [datos]);
  if (error) return <p role="alert" className="text-sm text-danger-text">{error}</p>;
  if (!datos) return <p role="status" className="text-sm text-text-3">Cargando…</p>;
  return (
    <Tarjeta titulo="Impresión y etiquetas" pie={puedeEditar ? <Guardar onGuardar={() => guardar({ labelFormat: v.formato, labelPerSheet: v.porHoja, labelShowPhone: v.telefono, labelShowBalance: v.saldo })} /> : <p className="text-xs text-text-3">Solo el propietario cambia estos datos.</p>}>
      <div><span className={ETIQUETA}>Formato por defecto</span>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <button type="button" disabled={!puedeEditar} aria-pressed={v.formato === "a4"} className={chip(v.formato === "a4")} onClick={() => setV({ ...v, formato: "a4" })}>Hoja A4</button>
          <button type="button" disabled={!puedeEditar} aria-pressed={v.formato === "termica"} className={chip(v.formato === "termica")} onClick={() => setV({ ...v, formato: "termica" })}>Térmica 10 × 15 cm</button>
          {v.formato === "a4" && (
            <select aria-label="Etiquetas por hoja" className={SELECT} disabled={!puedeEditar} value={v.porHoja} onChange={(e) => setV({ ...v, porHoja: Number(e.target.value) })}>
              {Array.from({ length: MAX_POR_HOJA - MIN_POR_HOJA + 1 }, (_, i) => MIN_POR_HOJA + i).map((n) => { const c = cuadricula(n); return <option key={n} value={n}>{n} por hoja ({c.columnas}×{c.filas})</option>; })}
            </select>
          )}
        </div>
      </div>
      <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" disabled={!puedeEditar} checked={v.telefono} onChange={(e) => setV({ ...v, telefono: e.target.checked })} /> Mostrar el teléfono del cliente</label>
      <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" disabled={!puedeEditar} checked={v.saldo} onChange={(e) => setV({ ...v, saldo: e.target.checked })} /> Mostrar el saldo a cobrar</label>
      <p className="text-xs text-text-3">El remitente sale de Empresa y marca. Se imprime con el diálogo de la computadora; no se buscan impresoras desde la app.</p>
    </Tarjeta>
  );
}
