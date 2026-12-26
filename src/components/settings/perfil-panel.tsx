"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Pestanas } from "@/components/ui/pestanas";
import { CajonDetalle } from "@/components/lista/cajon-detalle";
import { AvatarPersona } from "@/components/settings/avatar-persona";
import { CabeceraDetalle } from "@/components/settings/cabecera-detalle";
import { mensajeDeError, pedir, type MiembroPermisos, type PerfilGuardado, type PerfilSistema } from "@/components/settings/equipo-api";
import { ExploradorPermisos } from "@/components/settings/explorador-permisos";
import { CLASE_FILA } from "@/components/settings/filas";
import { concesionesDe } from "@/components/settings/perfil-comun";
import { useEdicionPerfil } from "@/components/settings/perfil-edicion";
import type { CopiaPerfil } from "@/components/settings/perfil-nuevo";
import type { Guardia } from "@/components/settings/proteccion-cambios";
import { VistaMenu } from "@/components/settings/vista-menu";
import {
  contarEntradas, copiaDePerfil, excepcionAplica, personasDePerfil, plural, tonoPerfil, vistaDePerfil,
} from "@/lib/equipo-vista";
import type { ModulosDelMenu } from "@/lib/nav";
import { ETIQUETA_PERFIL_SISTEMA } from "@/lib/permisos/etiquetas";

type Pestana = "permisos" | "personas" | "menu";

/** 123 — Detalle de un perfil, fijo o personalizado. */
export function PerfilPanel({
  detalle, miembros, nombres, delegables, modulos, guardia, onCambio, onDuplicar, onPersona,
  abierto, onCerrar, onSalida, retorno,
}: {
  detalle: { tipo: "sistema"; perfil: PerfilSistema } | { tipo: "personalizado"; perfil: PerfilGuardado };
  miembros: MiembroPermisos[];
  /** Nombres ya usados, para proponer el de la copia. */
  nombres: string[];
  delegables: string[];
  modulos: ModulosDelMenu;
  guardia: Guardia;
  onCambio: () => Promise<void>;
  onDuplicar: (copia: CopiaPerfil) => void;
  onPersona: (miembroId: string) => void;
  abierto: boolean;
  onCerrar: () => void;
  onSalida: () => void;
  retorno: React.RefObject<HTMLElement | null>;
}) {
  const [pestana, setPestana] = useState<Pestana>("permisos");
  const [borrando, setBorrando] = useState<"no" | "confirmar" | "en_uso" | "ocupado">("no");
  const [errorBorrar, setErrorBorrar] = useState<string | null>(null);

  const fijo = detalle.tipo === "sistema";
  const propio = detalle.tipo === "personalizado" ? detalle.perfil : null;
  const nombre = detalle.tipo === "sistema" ? ETIQUETA_PERFIL_SISTEMA[detalle.perfil.clave] : detalle.perfil.nombre;
  const personas = personasDePerfil(miembros, detalle.tipo === "sistema" ? detalle.perfil.clave : detalle.perfil.id);
  const ed = useEdicionPerfil({ perfil: propio, delegables, modulos, personas: personas.length, guardia, onCambio });

  const perfilVisto = detalle.tipo === "sistema"
    ? { tipo: "sistema" as const, clave: detalle.perfil.clave }
    : { tipo: "personalizado" as const, concesiones: concesionesDe(ed.permisos) };
  const vista = vistaDePerfil(modulos, perfilVisto);

  function duplicar() {
    const copia = copiaDePerfil(
      nombre,
      detalle.tipo === "sistema"
        ? { tipo: "sistema", clave: detalle.perfil.clave, permisos: detalle.perfil.permisos }
        : { tipo: "personalizado", permisos: detalle.perfil.permisos },
      nombres
    );
    onDuplicar(copia);
  }

  async function borrar() {
    setBorrando("ocupado");
    setErrorBorrar(null);
    const res = await pedir(`/api/settings/team/permisos/perfiles/${propio!.id}`, "DELETE");
    if (!res?.ok) {
      setErrorBorrar(await mensajeDeError(res));
      await onCambio();
    } else {
      onCerrar();
      await onCambio();
    }
    setBorrando("no");
  }

  const permisos = ed.editando ? ed.editor() : (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {propio && <Button size="sm" variant="outline" onClick={() => { setBorrando("no"); ed.editar(); }}>Editar perfil</Button>}
        <Button size="sm" variant="outline" onClick={duplicar}>Duplicar para personalizar</Button>
        {propio && (
          <Button size="sm" variant="ghost" className="text-danger-text" onClick={() => setBorrando(personas.length ? "en_uso" : "confirmar")}>
            Eliminar perfil
          </Button>
        )}
      </div>
      {borrando === "en_uso" && (
        <p role="alert" className="text-xs text-destructive">El perfil tiene personas asignadas; reasígnalas antes de borrarlo.</p>
      )}
      {(errorBorrar || ed.error) && <p role="alert" className="text-xs text-destructive">{errorBorrar || ed.error}</p>}
      <ExploradorPermisos permitidos={vista.permitidos} motivos={vista.motivos} modulos={vista.modulos} />
    </div>
  );

  const lista = personas.length === 0 ? (
    <p className="text-muted-foreground">Nadie tiene este perfil.</p>
  ) : (
    <ul className="divide-y overflow-hidden rounded-lg border" aria-label={`Personas con ${nombre}`}>
      {personas.map((m) => {
        const excepciones = m.excepciones.filter((e) => excepcionAplica(perfilVisto, e)).length;
        return (
          <li key={m.id}>
            <button type="button" className={CLASE_FILA} onClick={() => onPersona(m.id)}>
              <AvatarPersona pequeno nombre={m.nombre} tono={tonoPerfil(m.rolBase, m.perfil)} />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{m.nombre}</span>
              {excepciones > 0 && <Chip marca="ninguna">{plural(excepciones, "excepción", "excepciones")}</Chip>}
              <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-text-3" />
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      <CajonDetalle
        abierto={abierto}
        kicker=""
        titulo={<CabeceraDetalle nombre={nombre} detalle={`Perfil ${fijo ? "fijo" : "personalizado"} · ${plural(personas.length, "persona", "personas")}`} />}
        pie={ed.proteccion.pendiente || (ed.editando && pestana === "permisos") ? ed.pie() : undefined}
        onCerrar={() => ed.proteccion.cerrar(onCerrar)}
        onSalida={onSalida}
        retorno={retorno}
      >
        <div className="text-sm">
          <Pestanas<Pestana>
            etiqueta="Detalle del perfil"
            variante="subrayada"
            activa={pestana}
            onCambio={setPestana}
            pestanas={[
              { id: "permisos", etiqueta: "Permisos", contenido: permisos },
              { id: "personas", etiqueta: `Personas ${personas.length}`, contenido: lista },
              { id: "menu", etiqueta: `Menú ${contarEntradas(vista.menu)}`, contenido: <VistaMenu menu={vista.menu} /> },
            ]}
          />
        </div>
      </CajonDetalle>
      {/* Fuera del cajón: su contenedor recortaría un diálogo fijo. */}
      {(borrando === "confirmar" || borrando === "ocupado") && (
        <ConfirmDialog
          titulo="Borrar perfil"
          etiquetaConfirmar="Borrar"
          etiquetaOcupado="Borrando…"
          destructivo
          ocupado={borrando === "ocupado"}
          onCancelar={() => setBorrando("no")}
          onConfirmar={() => void borrar()}
        >
          ¿Borrar el perfil «{nombre}»?
        </ConfirmDialog>
      )}
      {ed.aviso}
    </>
  );
}
