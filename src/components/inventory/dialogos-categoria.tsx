"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { SelectorIcono } from "@/components/inventory/selector-icono";
import { actualizarCategoria, crearCategoria, eliminarCategoria } from "@/components/inventory/acciones-categoria";
import { esClaveIcono } from "@/lib/inventario-iconos";
import { NOMBRE_CATEGORIA_MAX, validarNombreCategoria } from "@/lib/inventario-categorias";
import {
  destinosDeEliminacion, mensajeErrorCategoria, moveToParaApi, puedeConfirmarEliminar, textoEliminar,
  type CategoriaDto,
} from "@/lib/inventario-categorias-ui";

/**
 * 081 — Diálogos de la pestaña Categorías: crear/editar (nombre + ícono) y
 * eliminar (con destino obligatorio si tiene artículos). Portal a `body`,
 * Escape y clic fuera cierran (salvo mientras se guarda), el foco vuelve al
 * disparador al cerrar.
 */

function Modal({
  titulo, tituloId, ocupado, onCerrar, children, ancho = "max-w-md",
}: {
  titulo: string; tituloId: string; ocupado: boolean; onCerrar: () => void; children: ReactNode; ancho?: string;
}) {
  const alCerrar = useRef(onCerrar);
  alCerrar.current = onCerrar;
  const ocupadoRef = useRef(ocupado);
  ocupadoRef.current = ocupado;

  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null;
    return () => previo?.focus?.();
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div aria-hidden className="absolute inset-0 bg-overlay" onClick={() => { if (!ocupado) onCerrar(); }} />
      <div
        role="dialog" aria-modal="true" aria-labelledby={tituloId}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            if (!ocupadoRef.current) alCerrar.current();
          }
        }}
        className={`relative max-h-[90dvh] w-full ${ancho} overflow-y-auto rounded-2xl border bg-popover p-5 shadow-pop`}
      >
        <h2 id={tituloId} className="text-[17px] font-semibold text-foreground">{titulo}</h2>
        {children}
      </div>
    </div>,
    document.body
  );
}

/** Crear (`categoria` ausente) o editar nombre e ícono de una categoría. */
export function DialogoCategoria({
  categoria, onCerrar, onGuardada,
}: {
  categoria?: CategoriaDto;
  onCerrar: () => void;
  /** Mensaje de feedback; la pantalla recarga las categorías. */
  onGuardada: (mensaje: string) => void;
}) {
  const [nombre, setNombre] = useState(categoria?.name ?? "");
  const [icono, setIcono] = useState<string | null>(esClaveIcono(categoria?.icon) ? categoria!.icon : null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const tituloId = useId();
  const campoId = useId();
  const iconoId = useId();
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => { campo.current?.focus(); campo.current?.select(); }, []);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    const v = validarNombreCategoria(nombre);
    if (!v.ok) { setError(v.message); campo.current?.focus(); return; }
    setOcupado(true);
    setError("");
    const r = categoria
      ? await actualizarCategoria(categoria.id, { name: v.name, icon: icono })
      : await crearCategoria({ name: v.name, icon: icono });
    setOcupado(false);
    if (r.ok) { onGuardada(categoria ? "Categoría actualizada." : "Categoría creada."); return; }
    setError(mensajeErrorCategoria(r.status, r.code));
  }

  return (
    <Modal titulo={categoria ? "Editar categoría" : "Nueva categoría"} tituloId={tituloId} ocupado={ocupado} onCerrar={onCerrar} ancho="max-w-lg">
      <form onSubmit={guardar} noValidate className="mt-3 space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor={campoId}>Nombre</Label>
          <Input id={campoId} ref={campo} maxLength={NOMBRE_CATEGORIA_MAX} value={nombre} disabled={ocupado}
            aria-invalid={error ? true : undefined} autoComplete="off"
            onChange={(e) => { setNombre(e.target.value); setError(""); }} />
        </div>
        <div className="space-y-1.5">
          <p id={iconoId} className="text-sm font-medium text-foreground">Ícono (opcional)</p>
          <p className="text-xs text-text-3">Los artículos sin foto de esta categoría lo muestran en lugar de sus iniciales.</p>
          <SelectorIcono valor={icono} onCambio={(c) => { setIcono(c); setError(""); }} nombre={nombre}
            deshabilitado={ocupado} ariaLabelledBy={iconoId} />
        </div>
        <p role="alert" className="min-h-[18px] text-sm text-danger-text">{error}</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" disabled={ocupado} onClick={onCerrar}>Cancelar</Button>
          <Button type="submit" disabled={ocupado}>{ocupado ? "Guardando…" : categoria ? "Guardar cambios" : "Crear categoría"}</Button>
        </div>
      </form>
    </Modal>
  );
}

/** Eliminar: sin artículos, directo; con artículos exige elegir el destino. */
export function DialogoEliminarCategoria({
  categoria, categorias, onCerrar, onEliminada, onActualizar,
}: {
  categoria: CategoriaDto;
  categorias: readonly CategoriaDto[];
  onCerrar: () => void;
  onEliminada: (mensaje: string) => void;
  /** Un 404/409 deja la lista desactualizada: la pantalla vuelve a cargarla. */
  onActualizar: () => void;
}) {
  const [destino, setDestino] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const tituloId = useId();
  const destinoId = useId();
  const conArticulos = categoria.itemCount > 0;
  const destinos = destinosDeEliminacion(categorias, categoria.id);
  const listo = puedeConfirmarEliminar(categoria.itemCount, destino);

  async function eliminar() {
    if (!listo) return;
    setOcupado(true);
    setError("");
    const r = await eliminarCategoria(categoria.id, moveToParaApi(categoria.itemCount, destino));
    setOcupado(false);
    if (r.ok) {
      onEliminada(conArticulos ? `Categoría eliminada. Sus ${categoria.itemCount} artículos se movieron.` : "Categoría eliminada.");
      return;
    }
    setError(mensajeErrorCategoria(r.status, r.code));
    if (r.code === "categoria_con_articulos" || r.code === "conflicto" || r.code === "not_found" || r.code === "moveTo_invalido") onActualizar();
  }

  return (
    <Modal titulo={`¿Eliminar ${categoria.name}?`} tituloId={tituloId} ocupado={ocupado} onCerrar={onCerrar}>
      <p className="mt-2 text-sm text-text-2">{textoEliminar(categoria.name, categoria.itemCount)}</p>
      {conArticulos && (
        <div className="mt-3 space-y-1.5">
          <Label htmlFor={destinoId}>Mover los artículos a</Label>
          <Select id={destinoId} value={destino} disabled={ocupado} onChange={(e) => setDestino(e.target.value)}>
            <option value="">Elige un destino…</option>
            {destinos.map((d) => <option key={d.valor} value={d.valor}>{d.etiqueta}</option>)}
          </Select>
        </div>
      )}
      <p role="alert" className="mt-3 min-h-[18px] text-sm text-danger-text">{error}</p>
      <div className="mt-3 flex justify-end gap-2">
        <Button size="sm" variant="outline" disabled={ocupado} onClick={onCerrar}>Cancelar</Button>
        <Button size="sm" variant="destructive" disabled={ocupado || !listo} onClick={() => void eliminar()}>
          {ocupado ? "Eliminando…" : "Eliminar"}
        </Button>
      </div>
    </Modal>
  );
}
