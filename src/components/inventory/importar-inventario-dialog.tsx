"use client";

import { useEffect, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { textoIva } from "@/lib/inventario-iva";
import { formatMoneyCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  IMPORT_INVENTARIO_MAX_BYTES, type Accion, type Cambio, type FilaPlan, type ResumenPlan,
} from "@/lib/inventario-csv";

type Fase =
  | { tipo: "inicio" }
  | { tipo: "leyendo" }
  | { tipo: "vista"; resumen: ResumenPlan; filas: FilaPlan[]; csv: string }
  | { tipo: "aplicado"; resumen: ResumenPlan; backupId: string | null };

const ETIQUETA_ACCION: Record<Accion, string> = {
  crear: "Nuevo", actualizar: "Actualiza", omitir: "Omitida", error: "Error",
};
const VARIANTE: Record<Accion, "success" | "warning" | "secondary" | "destructive"> = {
  crear: "success", actualizar: "warning", omitir: "secondary", error: "destructive",
};

/** «12 filas: 8 nuevas, 3 actualizan, 1 con error» */
export function textoResumen(r: ResumenPlan): string {
  const partes = [
    `${r.nuevas} ${r.nuevas === 1 ? "nueva" : "nuevas"}`,
    `${r.actualizan} ${r.actualizan === 1 ? "actualiza" : "actualizan"}`,
  ];
  if (r.omitidas) partes.push(`${r.omitidas} ${r.omitidas === 1 ? "omitida" : "omitidas"}`);
  if (r.invalidas) partes.push(`${r.invalidas} con error`);
  return `${r.filas} ${r.filas === 1 ? "fila" : "filas"}: ${partes.join(", ")}`;
}

function valor(campo: string, v: Cambio["actual"], moneda: string): string {
  if (campo === "iva") return textoIva(v as number | null);
  if (v === null) return "—";
  if (campo === "precio" && typeof v === "number") return formatMoneyCents(v, moneda) ?? String(v);
  if (typeof v === "boolean") return v ? "sí" : "no";
  return String(v);
}

export function ImportarInventarioDialog({ currency, onClose, onImported }: {
  currency: string; onClose: () => void; onImported: () => void;
}) {
  const [fase, setFase] = useState<Fase>({ tipo: "inicio" });
  const [archivo, setArchivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [actualizar, setActualizar] = useState(false);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [onClose]);

  async function leer(file: File | undefined) {
    setError(null);
    setActualizar(false);
    setFase({ tipo: "inicio" });
    if (!file) return;
    setArchivo(file.name);
    if (file.size === 0) { setError("El archivo está vacío."); return; }
    if (file.size > IMPORT_INVENTARIO_MAX_BYTES) {
      setError(`El archivo pesa ${(file.size / 1_000_000).toFixed(1)} MB; el máximo es 1 MB.`);
      return;
    }
    setFase({ tipo: "leyendo" });
    const csv = await file.text().catch(() => null);
    if (csv === null || !csv.trim()) {
      setFase({ tipo: "inicio" });
      setError(csv === null ? "No se pudo leer el archivo." : "El archivo está vacío.");
      return;
    }
    const res = await fetch("/api/inventory/import/preview", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ csv }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null) as
      | { resumen?: ResumenPlan; filas?: FilaPlan[]; error?: { message?: string } } | null;
    if (!res?.ok || !data?.resumen || !data.filas) {
      setFase({ tipo: "inicio" });
      setError(data?.error?.message ?? "No se pudo revisar el archivo. Revisa tu conexión.");
      return;
    }
    setFase({ tipo: "vista", resumen: data.resumen, filas: data.filas, csv });
  }

  async function aplicar() {
    if (fase.tipo !== "vista") return;
    setGuardando(true);
    setError(null);
    const res = await fetch("/api/inventory/import/apply", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ csv: fase.csv, actualizarExistentes: actualizar }),
    }).catch(() => null);
    setGuardando(false);
    const data = await res?.json().catch(() => null) as
      | { backupId?: string | null; resumen?: ResumenPlan; error?: { message?: string } } | null;
    if (!res?.ok || !data?.resumen) {
      setError(data?.error?.message ?? "No se pudo importar; no se aplicó nada. Revisa tu conexión.");
      return;
    }
    setFase({ tipo: "aplicado", resumen: data.resumen, backupId: data.backupId ?? null });
    onImported();
  }

  const vista = fase.tipo === "vista" ? fase : null;
  const nuevas = vista?.resumen.nuevas ?? 0;
  const existentes = vista?.resumen.actualizan ?? 0;
  const porAplicar = nuevas + (actualizar ? existentes : 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-overlay p-4" onClick={onClose}>
      <div role="dialog" aria-label="Importar inventario"
        className="max-h-[85dvh] w-full max-w-2xl overflow-y-auto rounded-lg border bg-card p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}>
        <h3 className="mb-1 font-semibold">Importar inventario</h3>
        <p className="mb-4 text-xs text-text-3">
          Un CSV con las columnas <strong>sku</strong>, <strong>nombre</strong> y <strong>precio</strong>; opcionales:
          unidad, iva_puntos_base, existencia, minimo y activo (el mismo formato de «Exportar»).
          El IVA puede ir en porcentaje en una columna iva o impuesto (15 = 15 %), o en puntos base en iva_puntos_base (1500 = 15 %); no en ambas.
          La existencia solo se toma como inicial en los SKU nuevos y no crea movimientos; en los que ya existen se ignora.
        </p>

        {fase.tipo === "aplicado" ? (
          <div className="space-y-2 rounded-md border border-success-soft bg-success-tint px-3 py-2.5 text-[13px] text-success-text">
            <p><strong>Listo.</strong> {fase.resumen.nuevas} {fase.resumen.nuevas === 1 ? "artículo nuevo" : "artículos nuevos"}
              {" "}· {fase.resumen.actualizan} {fase.resumen.actualizan === 1 ? "actualizado" : "actualizados"}
              {fase.resumen.omitidas > 0 && <> · {fase.resumen.omitidas} omitidas</>}
              {fase.resumen.invalidas > 0 && <> · {fase.resumen.invalidas} con error (no se importaron)</>}.
            </p>
            {fase.backupId ? (
              <p>
                Guardamos un respaldo del catálogo anterior:{" "}
                <a className="font-semibold underline" href={`/api/inventory/imports/${fase.backupId}/backup.csv`}>
                  descargar respaldo
                </a>.
              </p>
            ) : <p>No hubo nada que aplicar, así que no se guardó respaldo.</p>}
          </div>
        ) : (
          <>
            <input type="file" accept=".csv,text/csv,text/plain" aria-label="Archivo CSV de inventario"
              onChange={(e) => void leer(e.target.files?.[0])}
              className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-input file:bg-card file:px-3 file:py-1.5 file:text-sm" />
            {fase.tipo === "leyendo" && <p role="status" className="mt-3 text-sm text-text-3">Revisando el archivo…</p>}
            {vista && (
              <div className="mt-4 space-y-3">
                <p role="status" className="text-sm">
                  <strong>{textoResumen(vista.resumen)}</strong> <span className="text-text-3">({archivo})</span>
                </p>
                <div className="max-h-64 overflow-auto rounded-md border">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-muted text-text-3">
                      <tr><th className="px-2 py-1.5">Fila</th><th className="px-2 py-1.5">SKU</th><th className="px-2 py-1.5">Acción</th><th className="px-2 py-1.5">Detalle</th></tr>
                    </thead>
                    <tbody>
                      {vista.filas.slice(0, 200).map((f) => (
                        <tr key={f.linea} className="border-t align-top">
                          <td className="px-2 py-1.5 tabular-nums text-text-3">{f.linea}</td>
                          <td className="px-2 py-1.5 font-mono break-all">{f.sku || "—"}</td>
                          <td className="px-2 py-1.5"><Badge variant={VARIANTE[f.accion]}>{ETIQUETA_ACCION[f.accion]}</Badge></td>
                          <td className="px-2 py-1.5">
                            {f.error ? <span className="text-danger-text">{f.error}</span> : f.accion === "actualizar" || (f.accion === "omitir" && f.cambios.length > 0)
                              ? <ul>{f.cambios.map((c) => (
                                <li key={c.campo}>{c.campo}: <span className="text-text-3">{valor(c.campo, c.actual, currency)}</span> → <strong>{valor(c.campo, c.nuevo, currency)}</strong></li>
                              ))}</ul>
                              : f.accion === "crear" ? <span>{f.datos?.name} · {formatMoneyCents(f.datos?.priceMinor ?? 0, currency)} · IVA {textoIva(f.datos?.taxRateBps ?? null).toLowerCase()} · existencia inicial {f.datos?.stock}</span>
                              : null}
                            {f.aviso && <p className="text-text-3">{f.aviso}</p>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {vista.filas.length > 200 && <p className="px-2 py-1.5 text-xs text-text-3">… y {vista.filas.length - 200} filas más (se aplican igual).</p>}
                </div>
                {existentes > 0 && (
                  <label className="flex items-start gap-2 rounded-md border border-warning-soft bg-warning-tint px-3 py-2 text-sm text-warning-text">
                    <input type="checkbox" checked={actualizar} onChange={(e) => setActualizar(e.target.checked)} className="mt-0.5 accent-primary" />
                    <span>
                      Actualizar los {existentes} SKU existentes
                      <span className="block text-[11px]">
                        Sobrescribe nombre, unidad, precio, IVA, mínimo y activo con lo del archivo. Antes se guarda un respaldo
                        del catálogo; la existencia no cambia. Sin marcar, esos SKU se omiten.
                      </span>
                    </span>
                  </label>
                )}
              </div>
            )}
          </>
        )}

        {error && <p role="alert" className="mt-3 text-xs text-danger-text">{error}</p>}

        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{fase.tipo === "aplicado" ? "Cerrar" : "Cancelar"}</Button>
          {fase.tipo !== "aplicado" && (
            <Button disabled={!vista || porAplicar === 0 || guardando} onClick={() => void aplicar()}>
              {guardando ? "Importando…" : porAplicar > 0 ? `Importar ${porAplicar}` : "Importar"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Enlace de descarga con el aspecto de un botón. */
export function EnlaceDescarga({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return <a href={href} download className={cn(buttonVariants({ variant: "outline", size: "sm" }), className)}>{children}</a>;
}
