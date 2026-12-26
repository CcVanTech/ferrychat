import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { alcanceDelicado, plural } from "@/lib/equipo-vista";
import type { Permiso } from "@/lib/permisos/catalogo";
import type { Proteccion } from "@/components/settings/proteccion-cambios";

/** 123 — Pie fijo de una edición: resumen, avisos y guardar; o la pregunta antes de salir. */
export function PieGuardado({
  proteccion, cambios, delicados, error, ocupado, etiqueta, bloqueado, onCancelar, onGuardar, onDescartar, children,
}: {
  proteccion: Proteccion;
  cambios: number;
  /** Permisos que se conceden con este guardado. */
  delicados: Permiso[];
  error: string | null;
  ocupado: boolean;
  etiqueta: string;
  bloqueado: boolean;
  onCancelar: () => void;
  onGuardar: () => void;
  onDescartar: () => void;
  /** Resumen del cambio. */
  children: ReactNode;
}) {
  if (proteccion.pendiente) {
    return (
      <div role="alertdialog" aria-label="Cambios sin guardar" className="w-full space-y-2 text-sm">
        <p className="font-semibold">Hay {plural(cambios, "cambio", "cambios")} sin guardar.</p>
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => proteccion.descartar(onDescartar)}>Descartar</Button>
          <Button size="sm" autoFocus onClick={proteccion.seguir}>Seguir editando</Button>
        </div>
      </div>
    );
  }
  const avisos = delicados.map(alcanceDelicado).filter((t): t is string => t !== null);
  return (
    <div className="w-full space-y-2 text-sm">
      <div role="status">{children}</div>
      {avisos.length > 0 && (
        <ul className="list-disc pl-4 text-xs text-warning-text">{avisos.map((t) => <li key={t}>{t}</li>)}</ul>
      )}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" disabled={ocupado} onClick={onCancelar}>Cancelar</Button>
        <Button size="sm" disabled={ocupado || bloqueado} onClick={onGuardar}>{etiqueta}</Button>
      </div>
    </div>
  );
}
