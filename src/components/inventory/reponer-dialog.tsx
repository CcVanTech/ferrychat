"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { CampoFecha } from "@/components/ui/campo-fecha";
import { DialogoModal } from "@/components/ui/dialogo-modal";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { MAX_CANTIDAD_REPOSICION, reposicionSchema, type Reposicion } from "@/lib/inventario-reposicion";
import type { Articulo } from "@/components/inventory/tipos-articulo";

export function ReponerDialog({ item, onCerrar, onGuardado }: {
  item: Pick<Articulo, "id" | "name" | "sku" | "stock" | "unit" | "restockDate">;
  onCerrar: () => void;
  onGuardado: (modo: Reposicion["modo"]) => void;
}) {
  const id = useId();
  const [modo, setModo] = useState<Reposicion["modo"]>("planificar");
  const [fecha, setFecha] = useState(item.restockDate ?? "");
  const [cantidad, setCantidad] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<{ mensaje: string; campo?: "fecha" | "cantidad" } | null>(null);
  const clave = useRef<string | null>(null);

  function cambiar() {
    setError(null);
    clave.current = null;
  }

  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (guardando) return;
    const datos = reposicionSchema.safeParse(modo === "planificar" ? { modo, fecha } : {
      modo, fecha, cantidad: Number(cantidad), idempotencyKey: (clave.current ??= crypto.randomUUID()),
    });
    if (!datos.success) {
      const problema = datos.error.issues[0]!;
      const campo = problema.path[0] === "cantidad" ? "cantidad" : "fecha";
      setError({ mensaje: problema.message, campo });
      e.currentTarget.querySelector<HTMLElement>(`[name="${campo}"]`)?.focus();
      return;
    }

    setGuardando(true);
    setError(null);
    const res = await fetch(`/api/inventory/${encodeURIComponent(item.id)}/restock`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(datos.data),
    }).catch(() => null);
    setGuardando(false);
    if (!res?.ok) {
      const respuesta = await res?.json().catch(() => null);
      const mensaje = respuesta?.error?.message;
      setError({ mensaje: typeof mensaje === "string" ? mensaje : "No se pudo guardar la reposición. Intenta de nuevo." });
      return;
    }
    onGuardado(datos.data.modo);
  }

  const describeError = (campo: "fecha" | "cantidad") => error?.campo === campo ? `${id}-error` : undefined;

  return (
    <DialogoModal etiquetadoPor={`${id}-titulo`} className="max-w-sm" onCerrar={() => { if (!guardando) onCerrar(); }}>
      <form onSubmit={guardar} noValidate className="space-y-4 p-5">
        <div>
          <h2 id={`${id}-titulo`} className="text-base font-bold text-foreground">Reponer artículo</h2>
          <p className="mt-1 break-words text-sm text-text-2">{item.name} · {item.sku}</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-modo`}>Tipo de reposición</Label>
          <Select id={`${id}-modo`} value={modo} disabled={guardando}
            onChange={(e) => { cambiar(); setModo(e.target.value === "llegada" ? "llegada" : "planificar"); }}>
            <option value="planificar">Solo planificar</option>
            <option value="llegada">Registrar una llegada</option>
          </Select>
          <p className="text-xs text-text-3">
            {modo === "planificar" ? "Guarda la fecha sin cambiar la existencia." : "Suma las unidades y registra un movimiento de inventario."}
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-fecha`}>Fecha de reposición</Label>
          <CampoFecha id={`${id}-fecha`} name="fecha" required value={fecha} disabled={guardando}
            aria-invalid={error?.campo === "fecha" || undefined} aria-describedby={describeError("fecha")}
            onChange={(iso) => { cambiar(); setFecha(iso); }} />
        </div>
        {modo === "llegada" && (
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-cantidad`}>Cantidad recibida</Label>
            <Input id={`${id}-cantidad`} name="cantidad" type="number" required min={1} max={MAX_CANTIDAD_REPOSICION}
              step={1} value={cantidad} disabled={guardando}
              aria-invalid={error?.campo === "cantidad" || undefined} aria-describedby={describeError("cantidad")}
              onChange={(e) => { cambiar(); setCantidad(e.target.value); }} />
          </div>
        )}
        {error && <p id={`${id}-error`} role="alert" className="text-sm text-danger-text">{error.mensaje}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" disabled={guardando} onClick={onCerrar}>Cancelar</Button>
          <Button type="submit" disabled={guardando}>
            {guardando ? "Guardando…" : modo === "planificar" ? "Guardar fecha" : "Registrar llegada"}
          </Button>
        </div>
      </form>
    </DialogoModal>
  );
}
