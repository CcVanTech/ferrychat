import { useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { SeccionPlegable } from "@/components/ui/seccion-plegable";
import { Switch } from "@/components/ui/switch";
import { AREAS_PERMISOS, etiquetaPermiso, normalizar } from "@/lib/equipo-vista";
import type { Permiso } from "@/lib/permisos/catalogo";
import { cn } from "@/lib/utils";

export type FilaEditor = {
  /** Motivo o requisito, bajo el nombre. */
  nota: string | null;
  /** Señal de que la fila difiere de lo que hereda o tenía. */
  marca: string | null;
  /** null = no se puede cambiar (fila en gris). */
  interruptor: { encendido: boolean; bloqueado: boolean; etiqueta: string } | null;
};

/** 123 — Buscador e interruptores por área; lo usan las excepciones y los perfiles. */
export function EditorPermisos({
  admite, abiertaAlInicio, encendido, fila, onCambiar, ocupado, children,
}: {
  /** Sin buscar solo aparece lo que se puede cambiar. */
  admite: (permiso: Permiso) => boolean;
  abiertaAlInicio: (permiso: Permiso) => boolean;
  encendido: (permiso: Permiso) => boolean;
  fila: (permiso: Permiso) => FilaEditor;
  onCambiar: (permiso: Permiso, quiere: boolean) => void;
  ocupado: boolean;
  /** Encabezado propio de cada editor, antes del buscador. */
  children?: ReactNode;
}) {
  const [consulta, setConsulta] = useState("");
  const q = normalizar(consulta.trim());
  const areas = AREAS_PERMISOS.map((a) => ({
    area: a.area,
    filas: a.permisos.filter((p) => (q ? normalizar(`${etiquetaPermiso(p)} ${a.area}`).includes(q) : admite(p))),
  })).filter((a) => a.filas.length > 0);

  return (
    <div className="space-y-2">
      {children}
      <Input type="search" aria-label="Buscar permiso" placeholder="Buscar permiso…" value={consulta} onChange={(e) => setConsulta(e.target.value)} />
      {areas.length === 0 ? (
        <p className="text-muted-foreground">Sin resultados.</p>
      ) : (
        <div className="divide-y">
          {areas.map(({ area, filas }) => (
            <SeccionPlegable
              key={`${area}:${q !== ""}`}
              titulo={area}
              defaultOpen={q !== "" || filas.some(abiertaAlInicio)}
              resumen={`${filas.filter(encendido).length}/${filas.length}`}
            >
              <ul className="pb-2 pl-1">
                {filas.map((p) => {
                  const { nota, marca, interruptor } = fila(p);
                  return (
                    <li key={p} className="flex min-h-11 items-center gap-3 py-1">
                      <span className={cn("min-w-0 flex-1", !interruptor && "text-muted-foreground")}>
                        {etiquetaPermiso(p)}
                        {nota && <span className="block text-xs text-muted-foreground">{nota}</span>}
                        {marca && <span className="block text-xs font-semibold text-brand-text">{marca}</span>}
                      </span>
                      {interruptor && (
                        <Switch
                          size="sm"
                          label={interruptor.etiqueta}
                          checked={interruptor.encendido}
                          disabled={ocupado || interruptor.bloqueado}
                          onCheckedChange={(quiere) => onCambiar(p, quiere)}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </SeccionPlegable>
          ))}
        </div>
      )}
    </div>
  );
}
