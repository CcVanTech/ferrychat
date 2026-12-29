"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CasillaSeleccion } from "@/components/ui/casilla";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DialogoEquipo } from "@/components/settings/dialogo-equipo";
import { AvisoSinRequisito, concesionesDe } from "@/components/settings/perfil-comun";
import { mensajeDeError, pedir } from "@/components/settings/equipo-api";
import { alternarEnPerfil, AREAS_PERMISOS, etiquetaPermiso, plural, type EdicionPerfil } from "@/lib/equipo-vista";
import type { Permiso } from "@/lib/permisos/catalogo";

export type CopiaPerfil = { nombre: string; permisos: string[]; omitidos: string[] };

/** 123 — Crear un perfil, desde cero o a partir de una copia. */
export function NuevoPerfilDialogo({
  copia, delegables, onCambio, onCerrar,
}: {
  copia?: CopiaPerfil;
  delegables: string[];
  onCambio: () => Promise<void>;
  onCerrar: () => void;
}) {
  const [nombre, setNombre] = useState(copia?.nombre ?? "");
  const [edicion, setEdicion] = useState<EdicionPerfil>({ seleccion: copia?.permisos ?? [], memoria: {} });
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function crear() {
    setOcupado(true);
    setError(null);
    const res = await pedir("/api/settings/team/permisos/perfiles", "POST", { nombre, concesiones: concesionesDe(edicion.seleccion) });
    if (!res?.ok) setError(await mensajeDeError(res));
    else {
      await onCambio();
      onCerrar();
    }
    setOcupado(false);
  }

  return (
    <DialogoEquipo
      titulo="Nuevo perfil"
      ancho
      ocupado={ocupado}
      cerrable={!ocupado}
      onCerrar={onCerrar}
      pie={
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          {error && <p role="alert" className="w-full text-sm text-destructive">{error}</p>}
          <p className="mr-auto text-xs text-muted-foreground" aria-live="polite">
            {plural(edicion.seleccion.length, "permiso", "permisos")}
          </p>
          <Button size="sm" variant="ghost" disabled={ocupado} onClick={onCerrar}>Cancelar</Button>
          <Button size="sm" disabled={ocupado || !nombre.trim()} onClick={() => void crear()}>Crear</Button>
        </div>
      }
    >
      <div className="space-y-1.5">
        <Label htmlFor="permisos-nombre-perfil">Nombre</Label>
        <Input id="permisos-nombre-perfil" value={nombre} maxLength={80} onChange={(e) => setNombre(e.target.value)} />
      </div>
      <p className="text-muted-foreground">
        Los permisos protegidos y los reservados a perfiles predefinidos no se pueden añadir.
      </p>
      {copia && copia.omitidos.length > 0 && (
        <p className="text-xs text-warning-text">No se copian: {copia.omitidos.map(etiquetaPermiso).join(", ")}.</p>
      )}
      <AvisoSinRequisito seleccion={edicion.seleccion} onCompletar={(seleccion) => setEdicion({ seleccion, memoria: {} })} />
      <p role="status" className="text-xs text-muted-foreground empty:hidden">{aviso}</p>
      {AREAS_PERMISOS.map(({ area, permisos }) => {
        const visibles = permisos.filter((p) => delegables.includes(p));
        if (visibles.length === 0) return null;
        return (
          <fieldset key={area} className="min-w-0 rounded-md border px-3 pb-3 pt-2">
            <legend className="px-1 text-xs font-medium">{area}</legend>
            <ul className="grid sm:grid-cols-2 sm:gap-x-4">
              {visibles.map((p: Permiso) => (
                <li key={p}>
                  <label className="flex cursor-pointer items-start gap-2 py-1 text-xs">
                    <CasillaSeleccion
                      className="mt-0.5"
                      etiqueta={etiquetaPermiso(p)}
                      checked={edicion.seleccion.includes(p)}
                      onChange={() => {
                        const { aviso: texto, ...nueva } = alternarEnPerfil(edicion, p);
                        setEdicion(nueva);
                        setAviso(texto);
                      }}
                    />
                    <span>{etiquetaPermiso(p)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        );
      })}
    </DialogoEquipo>
  );
}
