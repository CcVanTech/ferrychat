import { AVISO_PERMISOS_PREPARATORIO } from "@/lib/permisos/etiquetas";

/**
 * 098 — Aviso persistente del panel de equipo: los permisos se guardan en
 * modo preparatorio y todavía no controlan operaciones comerciales. Se
 * renderiza siempre, antes y después de migrar o confirmar la revisión.
 */
export function AvisoPreparatorioPermisos() {
  return (
    <div
      role="status"
      className="rounded-md border border-warning-soft bg-warning-tint p-3 text-sm text-warning-text"
    >
      <p className="font-medium">Permisos en modo preparatorio</p>
      <p className="mt-1">{AVISO_PERMISOS_PREPARATORIO}</p>
    </div>
  );
}
