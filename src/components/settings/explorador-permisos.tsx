import { useState } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { SeccionPlegable } from "@/components/ui/seccion-plegable";
import { Select } from "@/components/ui/select";
import { AREAS_PERMISOS, etiquetaPermiso, moduloApagado, normalizar, requisitoQueFalta, type Motivos } from "@/lib/equipo-vista";
import type { Permiso } from "@/lib/permisos/catalogo";
import { cn } from "@/lib/utils";

type Filtro = "todos" | "permitidos" | "restringidos";

/** 123 — Todos los permisos de una persona o un perfil, con buscador y filtro. */
export function ExploradorPermisos({
  permitidos, motivos, modulos, conExcepcion = new Set(),
}: {
  permitidos: readonly Permiso[];
  motivos: Motivos;
  modulos: Record<string, boolean>;
  conExcepcion?: ReadonlySet<string>;
}) {
  const [consulta, setConsulta] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const si = new Set(permitidos);
  const total = AREAS_PERMISOS.reduce((n, a) => n + a.permisos.length, 0);
  const q = normalizar(consulta.trim());
  const areas = AREAS_PERMISOS.map((a) => ({
    ...a,
    vistos: a.permisos.filter(
      (p) =>
        (filtro === "todos" || (filtro === "permitidos") === si.has(p)) &&
        (!q || normalizar(`${etiquetaPermiso(p)} ${a.area}`).includes(q))
    ),
  })).filter((a) => a.vistos.length > 0);
  // Al buscar o filtrar las áreas se muestran abiertas: el resultado se ve sin un clic más.
  const filtrando = q !== "" || filtro !== "todos";

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Input type="search" aria-label="Buscar permiso" placeholder="Buscar permiso…" className="min-w-0 flex-1" value={consulta} onChange={(e) => setConsulta(e.target.value)} />
        <Select aria-label="Filtrar permisos" className="shrink-0" value={filtro} onChange={(e) => setFiltro(e.target.value as Filtro)}>
          <option value="todos">Todos {total}</option>
          <option value="permitidos">Permitidos {si.size}</option>
          <option value="restringidos">Restringidos {total - si.size}</option>
        </Select>
      </div>
      {areas.length === 0 ? (
        <div className="space-y-1 py-3 text-center">
          <p className="text-muted-foreground">Sin resultados.</p>
          <Button size="sm" variant="ghost" onClick={() => { setConsulta(""); setFiltro("todos"); }}>Limpiar</Button>
        </div>
      ) : (
        <div className="divide-y">
          {areas.map(({ area, permisos, vistos }) => (
            <SeccionPlegable
              key={`${area}:${filtrando}`}
              titulo={area}
              defaultOpen={filtrando}
              resumen={`${permisos.filter((p) => si.has(p)).length}/${permisos.length}`}
            >
              <ul className="pb-2 pl-1">
                {vistos.map((p) => {
                  const permitido = si.has(p);
                  const Marca = permitido ? Check : X;
                  const falta = !permitido && motivos[p] === "requisito_ausente" ? requisitoQueFalta(p, motivos) : null;
                  return (
                    <li key={p} className="flex min-h-8 items-center gap-2.5">
                      <Marca aria-hidden strokeWidth={2.75} className={cn("h-4 w-4 shrink-0", permitido ? "text-success-text" : "text-danger-text")} />
                      <span className="min-w-0 flex-1">
                        <span className="sr-only">{permitido ? "Permitido: " : "Restringido: "}</span>
                        {etiquetaPermiso(p)}
                        {falta && <span className="block text-xs text-muted-foreground">Necesita «{etiquetaPermiso(falta)}»</span>}
                      </span>
                      {conExcepcion.has(p) && <Chip marca="ninguna">Excepción</Chip>}
                      {moduloApagado(p, modulos) && <span className="text-xs text-muted-foreground">Módulo apagado</span>}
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
