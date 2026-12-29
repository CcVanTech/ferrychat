"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight, UserPlus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Pestanas } from "@/components/ui/pestanas";
import { AltaPersona } from "@/components/settings/alta-persona";
import { PersonaPanel } from "@/components/settings/persona-panel";
import { NuevoPerfilDialogo, type CopiaPerfil } from "@/components/settings/perfil-nuevo";
import { PerfilPanel } from "@/components/settings/perfil-panel";
import { CLASE_FILA, CLASE_FILA_ABIERTA } from "@/components/settings/filas";
import { LineaActividad } from "@/components/actividad/linea-actividad";
import { AvisoPermisos, PerfilesTab } from "@/components/settings/team-permisos-client";
import type { EstadoPermisos, OpcionesDeAlta } from "@/components/settings/equipo-api";
import type { Guardia } from "@/components/settings/proteccion-cambios";
import type { ModulosDelMenu } from "@/lib/nav";
import { ETIQUETA_PERFIL_SISTEMA } from "@/lib/permisos/etiquetas";
import { resumenPerfilEquipo, type PerfilComercial } from "@/lib/equipo-perfil";
import { CLASE_TONO, resumenEquipo, tonoPerfil } from "@/lib/equipo-vista";
import { cn, initials } from "@/lib/utils";

type Member = {
  id: string;
  role: string;
  name: string;
  email: string;
  createdAt: string;
  perfil?: PerfilComercial | null;
};

type Pestana = "personas" | "perfiles" | "actividad";

export function TeamClient({ modulos }: { modulos?: ModulosDelMenu }) {
  const [members, setMembers] = useState<Member[]>([]);
  const [politicaActiva, setPoliticaActiva] = useState(true);
  const [puedeGestionarPermisos, setPuedeGestionarPermisos] = useState(false);
  const [estado, setEstado] = useState<EstadoPermisos | null>(null);
  const [opciones, setOpciones] = useState<OpcionesDeAlta | null>(null);
  const [pestana, setPestana] = useState<Pestana>("personas");
  // Un solo detalle a la vez; `abierto` en falso deja ver la salida del cajón.
  const [detalle, setDetalle] = useState<string | null>(null);
  const [abierto, setAbierto] = useState(false);
  const retorno = useRef<HTMLElement | null>(null);

  // Con excepciones sin guardar, salir de la persona pregunta primero.
  const guardia: Guardia = useRef(null);
  const proteger = (accion: () => void) => (guardia.current ? guardia.current(accion) : accion());

  function abrirDetalle(id: string, disparador: HTMLElement) {
    const abrir = () => {
      retorno.current = disparador;
      setDetalle(id);
      setAbierto(true);
    };
    if (abierto && id === detalle) abrir();
    else proteger(abrir);
  }
  const [alta, setAlta] = useState(false);
  const [quitada, setQuitada] = useState<string | null>(null);
  const [copia, setCopia] = useState<CopiaPerfil | null>(null);

  const cargarPermisos = useCallback(async () => {
    const res = await fetch("/api/settings/team/permisos").catch(() => null);
    setEstado(res?.ok ? ((await res.json()) as EstadoPermisos) : null);
  }, []);

  const refetch = useCallback(async () => {
    const res = await fetch("/api/settings/team").catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json()) as {
      members: Member[];
      puedeGestionarPermisos?: boolean;
      politicaActiva?: boolean;
      alta?: OpcionesDeAlta | null;
    };
    setMembers(data.members);
    setOpciones(data.alta ?? null);
    setPuedeGestionarPermisos(data.puedeGestionarPermisos === true);
    setPoliticaActiva(data.politicaActiva !== false);
    if (data.puedeGestionarPermisos === true) await cargarPermisos();
  }, [cargarPermisos]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  const gestion = puedeGestionarPermisos ? estado : null;
  const resumenes = members.map((m) => ({
    miembro: m,
    resumen: resumenPerfilEquipo({ rolBase: m.role, perfil: m.perfil }, politicaActiva),
  }));
  const abiertoId = abierto ? detalle : null;
  const [tipo, clave] = detalle?.split(/:(.*)/s) ?? [];
  const persona = tipo === "persona" ? gestion?.miembros.find((m) => m.id === clave) : undefined;
  const sistema = tipo === "sistema" ? gestion?.perfilesSistema.find((p) => p.clave === clave) : undefined;
  const perfil = tipo === "perfil" ? gestion?.perfiles.find((p) => p.id === clave) : undefined;
  const cajon = {
    abierto,
    retorno,
    onCerrar: () => setAbierto(false),
    onSalida: () => setDetalle(null),
  };

  const personas = (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-base font-bold tracking-tight">Personas del equipo</h4>
          <p className="mt-1 text-sm text-muted-foreground">
            {resumenEquipo(members.length, resumenes.filter((r) => r.resumen.sinPerfil).length)}
          </p>
        </div>
        {/* Solo se ofrece a quien el servidor deja crear cuentas (`POST /api/settings/team`). */}
        {opciones && (
          <Button onClick={() => proteger(() => setAlta(true))}>
            <UserPlus className="h-4 w-4" />
            Añadir persona
          </Button>
        )}
      </div>

      {!gestion && !politicaActiva && resumenes.some((r) => r.resumen.pendienteDeAplicar) && (
        <p role="status" className="text-xs text-warning-text">
          Los perfiles asignados están pendientes de aplicar: todavía no controlan los accesos.
        </p>
      )}

      <ul className="divide-y overflow-hidden rounded-lg border" aria-label="Personas">
        {resumenes.map(({ miembro: m, resumen }) => {
          const tono = CLASE_TONO[tonoPerfil(m.role, m.perfil)];
          const contenido = (
            <>
              <span
                aria-hidden
                className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold", tono)}
              >
                {initials(m.name)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{m.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{m.email}</span>
              </span>
              <span className="flex max-w-[45%] shrink-0 flex-col items-end gap-1">
                <Badge variant="outline" className={tono}>{resumen.texto}</Badge>
                {resumen.pendienteDeAplicar && <Badge variant="outline">Pendiente de aplicar</Badge>}
                {resumen.rolTecnico && (
                  <span className="text-[11px] leading-none text-muted-foreground">
                    Rol técnico: {resumen.rolTecnico}
                  </span>
                )}
              </span>
            </>
          );
          const detalleId = `persona:${m.id}`;
          const abierta = abiertoId === detalleId;
          return (
            <li key={m.id}>
              {gestion ? (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  data-detalle-id={detalleId}
                  data-abierta={abierta || undefined}
                  aria-current={abierta ? "true" : undefined}
                  onClick={(e) => abrirDetalle(detalleId, e.currentTarget)}
                  className={cn(CLASE_FILA, abierta && CLASE_FILA_ABIERTA)}
                >
                  {contenido}
                  <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-text-3" />
                </button>
              ) : (
                <div className="flex min-h-[66px] w-full items-center gap-3 px-4 py-3.5 text-left">{contenido}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );

  return (
    <div className="max-w-2xl space-y-4">
      {gestion && <AvisoPermisos estado={gestion} onCambio={refetch} />}
      {quitada && <p role="status" className="text-sm">{quitada} ya no está en el equipo.</p>}

      {gestion ? (
        <Pestanas<Pestana>
          etiqueta="Secciones de Equipo"
          variante="subrayada"
          activa={pestana}
          onCambio={(id) => proteger(() => {
            setPestana(id);
            setDetalle(null);
            setAbierto(false);
          })}
          pestanas={[
            { id: "personas", etiqueta: "Personas", contenido: personas },
            {
              id: "perfiles",
              etiqueta: "Perfiles",
              contenido: <PerfilesTab estado={gestion} onCambio={refetch} abiertoId={abiertoId} onAbrir={abrirDetalle} />,
            },
            { id: "actividad", etiqueta: "Actividad", contenido: <LineaActividad areaFija="equipo" recargar={estado} /> },
          ]}
        />
      ) : (
        personas
      )}

      {persona && gestion && modulos && (
        <PersonaPanel key={detalle} {...cajon}
          otros={gestion.miembros.filter((m) => m.id !== persona.id)}
          onQuitada={(nombre) => { setQuitada(nombre); setAbierto(false); setDetalle(null); }} modulos={modulos} guardia={guardia} miembro={persona} perfiles={gestion.perfiles} onCambio={refetch} />
      )}
      {gestion && modulos && (sistema || perfil) && (
        <PerfilPanel
          key={detalle}
          {...cajon}
          detalle={sistema ? { tipo: "sistema", perfil: sistema } : { tipo: "personalizado", perfil: perfil! }}
          miembros={gestion.miembros}
          nombres={[...Object.values(ETIQUETA_PERFIL_SISTEMA), ...gestion.perfiles.map((p) => p.nombre)]}
          delegables={gestion.permisosDelegables}
          modulos={modulos}
          guardia={guardia}
          onCambio={refetch}
          onDuplicar={(c) => proteger(() => { setAbierto(false); setCopia(c); })}
          // El foco sigue volviendo a la fila del perfil, que no desaparece.
          onPersona={(id) => retorno.current && abrirDetalle(`persona:${id}`, retorno.current)}
        />
      )}
      {copia && gestion && (
        <NuevoPerfilDialogo copia={copia} delegables={gestion.permisosDelegables} onCambio={refetch} onCerrar={() => setCopia(null)} />
      )}
      {alta && opciones && <AltaPersona opciones={opciones} onCreada={() => void refetch()} onCerrar={() => setAlta(false)} />}
    </div>
  );
}
