"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CasillaSeleccion } from "@/components/ui/casilla";
import { SeccionPlegable } from "@/components/ui/seccion-plegable";
import type { GrupoDeOpciones, OpcionDeOperacion } from "@/lib/permisos/operaciones";

/** Lo que «en bloque» puede marcar: nunca lo sensible ni lo que no se puede delegar. */
export const enBloque = (opciones: readonly OpcionDeOperacion[]) =>
  opciones.filter((o) => !o.sensible && !o.motivo).map((o) => o.id as string);

/**
 * Estado de una casilla de grupo (o la global) y lo que queda al pulsarla. Con
 * todo lo de bloque marcado, desmarca también las sensibles del conjunto.
 */
export function casillaDeConjunto(opciones: readonly OpcionDeOperacion[], seleccion: readonly string[]) {
  const masivas = enBloque(opciones);
  const marcadas = opciones.filter((o) => seleccion.includes(o.id)).length;
  const llena = masivas.length > 0 && masivas.every((id) => seleccion.includes(id));
  const propias = new Set<string>(opciones.map((o) => o.id));
  return {
    marcada: llena,
    parcial: !llena && marcadas > 0,
    marcadas,
    total: opciones.filter((o) => !o.motivo).length,
    deshabilitada: masivas.length === 0,
    alternar: () => llena
      ? seleccion.filter((id) => !propias.has(id))
      : [...new Set([...seleccion, ...masivas])],
  };
}

/**
 * 143 — Elegir qué operaciones se delegan, por grupos. La usan el
 * consentimiento OAuth y la creación de llaves. Nada viene marcado. Con
 * `nombre`, las casillas viajan en el formulario que la contiene.
 */
export function SelectorOperaciones({
  grupos, seleccion, onCambiar, nombre,
}: {
  grupos: GrupoDeOpciones[];
  /** Sin ella, el selector guarda la suya (formularios de servidor). */
  seleccion?: readonly string[];
  onCambiar?: (seleccion: string[]) => void;
  nombre?: string;
}) {
  const [propia, setPropia] = useState<string[]>([]);
  const [abiertos, setAbiertos] = useState<ReadonlySet<string>>(new Set());
  const elegidas = seleccion ?? propia;
  const cambiar = (nueva: string[]) => {
    setPropia(nueva);
    onCambiar?.(nueva);
  };
  const todas = grupos.flatMap((g) => g.opciones);
  const global = casillaDeConjunto(todas, elegidas);
  const todoAbierto = grupos.every((g) => abiertos.has(g.id));

  return (
    <div className="space-y-2" data-testid="selector-operaciones">
      <div className="flex flex-wrap items-center gap-x-3">
        <label className="flex min-h-11 cursor-pointer items-center gap-2 px-3 text-sm font-medium">
          <CasillaSeleccion
            etiqueta="Seleccionar todo lo no sensible"
            checked={global.marcada}
            indeterminada={global.parcial}
            deshabilitada={global.deshabilitada}
            onChange={() => cambiar(global.alternar())}
          />
          Seleccionar todo
        </label>
        <span className="text-xs text-muted-foreground" aria-live="polite">{global.marcadas} de {global.total}</span>
        <Button
          type="button" size="sm" variant="ghost" className="ml-auto"
          onClick={() => setAbiertos(todoAbierto ? new Set() : new Set(grupos.map((g) => g.id)))}
        >
          {todoAbierto ? "Contraer todo" : "Expandir todo"}
        </Button>
      </div>
      {todas.some((o) => o.sensible) && (
        <p className="px-3 text-xs text-muted-foreground">
          Las marcadas como <Badge variant="warning">Sensible</Badge> no se seleccionan en bloque: márcalas una por una.
        </p>
      )}
      <div className="divide-y rounded-lg border">
        {grupos.map((g) => {
          const conjunto = casillaDeConjunto(g.opciones, elegidas);
          const sensibles = g.opciones.filter((o) => o.sensible && elegidas.includes(o.id)).length;
          return (
            <div key={g.id} className="flex items-start gap-1 px-2" data-grupo={g.id}>
              <label className="grid h-11 w-8 shrink-0 cursor-pointer place-items-center">
                <CasillaSeleccion
                  etiqueta={`Seleccionar ${g.titulo}`}
                  checked={conjunto.marcada}
                  indeterminada={conjunto.parcial}
                  deshabilitada={conjunto.deshabilitada}
                  onChange={() => cambiar(conjunto.alternar())}
                />
              </label>
              <SeccionPlegable
                className="min-w-0 flex-1"
                titulo={g.titulo}
                resumen={`${conjunto.marcadas}/${conjunto.total}${sensibles ? ` · ${sensibles} sensible${sensibles > 1 ? "s" : ""}` : ""}`}
                abierto={abiertos.has(g.id)}
                onAlternar={(abierto) => setAbiertos((antes) => {
                  const nuevo = new Set(antes);
                  if (abierto) nuevo.add(g.id);
                  else nuevo.delete(g.id);
                  return nuevo;
                })}
              >
                <ul className="grid gap-x-4 pb-2 sm:grid-cols-2">
                  {g.opciones.map((o) => (
                    <li key={o.id} className="min-w-0">
                      <label className="flex min-h-11 cursor-pointer items-start gap-2 py-1.5 text-sm">
                        <CasillaSeleccion
                          className="mt-0.5"
                          nombre={nombre}
                          valor={o.id}
                          etiqueta={o.sensible ? `${o.titulo} (sensible)` : o.titulo}
                          checked={elegidas.includes(o.id)}
                          deshabilitada={o.motivo !== null}
                          onChange={() => cambiar(elegidas.includes(o.id)
                            ? elegidas.filter((id) => id !== o.id)
                            : [...elegidas, o.id])}
                        />
                        <span className="min-w-0">
                          <span className="font-semibold">{o.titulo}</span>{" "}
                          {o.sensible && <Badge variant="warning">Sensible</Badge>}
                          <span className="block text-xs text-muted-foreground">{o.motivo ?? o.detalle}</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </SeccionPlegable>
            </div>
          );
        })}
      </div>
    </div>
  );
}
