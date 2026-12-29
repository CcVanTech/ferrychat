import { Button } from "@/components/ui/button";
import { completarRequisitos, etiquetaPermiso, sinRequisito } from "@/lib/equipo-vista";

export const concesionesDe = (permisos: readonly string[]) =>
  permisos.map((permiso) => ({ permiso, alcance: "todos" }));

/** Un perfil guardado sin requisitos se corrige de una vez. */
export function AvisoSinRequisito({ seleccion, onCompletar }: { seleccion: string[]; onCompletar: (s: string[]) => void }) {
  const incompletos = sinRequisito(seleccion);
  if (incompletos.length === 0) return null;
  return (
    <div role="alert" className="space-y-2 rounded-md border border-warning-soft bg-warning-tint p-3 text-xs text-warning-text">
      <p>No surten efecto porque les falta un requisito: {incompletos.map(etiquetaPermiso).join(", ")}.</p>
      <Button size="sm" variant="outline" onClick={() => onCompletar(completarRequisitos(seleccion))}>Marcar requisitos</Button>
    </div>
  );
}
