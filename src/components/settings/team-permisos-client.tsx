"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DialogoModal } from "@/components/ui/dialogo-modal";
import { AvisoPreparatorioPermisos } from "@/components/settings/aviso-permisos-preparatorio";
import { NuevoPerfilDialogo } from "@/components/settings/perfil-nuevo";
import { mensajeDeError, pedir, type EstadoPermisos } from "@/components/settings/equipo-api";
import { CLASE_FILA, CLASE_FILA_ABIERTA } from "@/components/settings/filas";
import { agruparActividad, fraseDeGrupo, personasDePerfil, plural, type EventoActividad } from "@/lib/equipo-vista";
import { ETIQUETA_PERFIL_SISTEMA } from "@/lib/permisos/etiquetas";
import { cn } from "@/lib/utils";

/** 123 — Aviso de una línea y pestañas «Perfiles» y «Actividad» (solo quien gestiona permisos). */

export function AvisoPermisos({ estado, onCambio }: { estado: EstadoPermisos; onCambio: () => Promise<void> }) {
  const [abierto, setAbierto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (estado.politicaActiva) {
    return <p role="status" className="text-sm">Los perfiles controlan los accesos de este negocio.</p>;
  }

  const transitorios = estado.miembros.filter((m) => {
    const perfil = m.perfil;
    return perfil.tipo === "personalizado" && estado.perfiles.find((p) => p.id === perfil.id)?.origen === "migracion";
  }).length;
  const sinAsignar = estado.miembros.filter((m) => !m.esPropietario && m.perfil.tipo === "sin_asignar").length;

  async function confirmarRevision() {
    setOcupado(true);
    setError(null);
    const res = await pedir("/api/settings/team/permisos/revision", "POST", { aplicar: true });
    if (!res?.ok) setError(await mensajeDeError(res));
    else await onCambio();
    setConfirmando(false);
    setOcupado(false);
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-warning-soft bg-warning-tint px-3 py-1.5 text-sm text-warning-text">
      <p role="status" className="min-w-0 truncate">Los perfiles todavía no controlan los accesos</p>
      <Button size="sm" variant="outline" className="shrink-0" onClick={() => setAbierto(true)}>Ver detalle</Button>
      {abierto && (
        <DialogoModal etiqueta="Estado de los permisos" onCerrar={() => setAbierto(false)} className="max-w-md">
          <div className="space-y-3 p-5 text-sm text-foreground">
            <AvisoPreparatorioPermisos />
            {estado.revision ? (
              <div>
                <p className="font-medium">
                  {estado.revision.confirmada ? "Revisión anterior registrada" : "Revisión pendiente tras actualizar"}
                </p>
                <p className="mt-1 text-muted-foreground">
                  {transitorios} personas quedaron con el perfil de migración «Equipo (transitorio)» y {sinAsignar} sin
                  asignar. Revisa antes de aplicar; una confirmación anterior no activaba los perfiles.
                </p>
              </div>
            ) : (
              <p className="text-muted-foreground">La migración de perfiles aún no se ha aplicado en este negocio.</p>
            )}
            {error && <p role="alert" className="text-destructive">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setAbierto(false)}>Cerrar</Button>
              {estado.revision && (
                <Button size="sm" disabled={ocupado} onClick={() => setConfirmando(true)}>
                  Aplicar permisos revisados
                </Button>
              )}
            </div>
          </div>
          {confirmando && (
            <ConfirmDialog
              capa="z-[90]"
              titulo="Aplicar permisos revisados"
              etiquetaConfirmar="Aplicar"
              etiquetaOcupado="Aplicando…"
              ocupado={ocupado}
              onCancelar={() => setConfirmando(false)}
              onConfirmar={() => void confirmarRevision()}
            >
              ¿Aplicar estos perfiles a todo el negocio? Los accesos cambiarán en la siguiente petición.
            </ConfirmDialog>
          )}
        </DialogoModal>
      )}
    </div>
  );
}

export function PerfilesTab({
  estado, onCambio, abiertoId, onAbrir,
}: {
  estado: EstadoPermisos;
  onCambio: () => Promise<void>;
  /** `sistema:<clave>` o `perfil:<id>` del detalle abierto. */
  abiertoId: string | null;
  onAbrir: (detalleId: string, disparador: HTMLElement) => void;
}) {
  const [creando, setCreando] = useState(false);

  const cuenta = (permisos: string[], id: string) =>
    `${plural(permisos.length, "permiso", "permisos")} · ${plural(personasDePerfil(estado.miembros, id).length, "persona", "personas")}`;

  const fila = (detalleId: string, titulo: string, detalle: string) => {
    const abierta = abiertoId === detalleId;
    return (
      <li key={detalleId}>
        <button
          type="button"
          data-detalle-id={detalleId}
          data-abierta={abierta || undefined}
          aria-current={abierta ? "true" : undefined}
          className={cn(CLASE_FILA, abierta && CLASE_FILA_ABIERTA)}
          onClick={(e) => onAbrir(detalleId, e.currentTarget)}
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{titulo}</span>
            <span className="block text-xs text-muted-foreground">{detalle}</span>
          </span>
          <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-text-3" />
        </button>
      </li>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h4 className="text-base font-bold tracking-tight">Perfiles de acceso</h4>
        <Button onClick={() => setCreando(true)}>
          <Plus className="h-4 w-4" />
          Nuevo perfil
        </Button>
      </div>

      <div className="space-y-1.5">
        <p className="kicker">Predefinidos</p>
        <ul className="divide-y overflow-hidden rounded-lg border" aria-label="Perfiles predefinidos">
          {estado.perfilesSistema.map((p) =>
            fila(`sistema:${p.clave}`, ETIQUETA_PERFIL_SISTEMA[p.clave], cuenta(p.permisos, p.clave))
          )}
        </ul>
      </div>

      <div className="space-y-1.5">
        <p className="kicker">Personalizados</p>
        {estado.perfiles.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay perfiles personalizados.</p>
        ) : (
          <ul className="divide-y overflow-hidden rounded-lg border" aria-label="Perfiles personalizados">
            {estado.perfiles.map((p) =>
              fila(
                `perfil:${p.id}`,
                p.nombre,
                `${p.origen === "migracion" ? "Migración" : "Personalizado"} · ${cuenta(p.permisos, p.id)}`
              )
            )}
          </ul>
        )}
      </div>

      {creando && (
        <NuevoPerfilDialogo
          delegables={estado.permisosDelegables}
          onCambio={onCambio}
          onCerrar={() => setCreando(false)}
        />
      )}
    </div>
  );
}

type Evento = EventoActividad & { id: string; createdAt: string };
type Auditoria = { eventos: Evento[]; pagina: number; hayMas: boolean };

export function ActividadTab({ estado }: { estado: EstadoPermisos }) {
  const [auditoria, setAuditoria] = useState<Auditoria | null>(null);
  const [cargando, setCargando] = useState(true);
  const [fallida, setFallida] = useState<number | null>(null);
  const turno = useRef(0);

  // La primera página sustituye; las siguientes se añaden sin repetir (entran eventos nuevos arriba).
  const cargar = useCallback(async (pagina: number) => {
    const mio = ++turno.current;
    setCargando(true);
    setFallida(null);
    const res = await fetch(`/api/settings/team/permisos/auditoria?pagina=${pagina}&limite=20`).catch(() => null);
    const data = res?.ok ? ((await res.json().catch(() => null)) as Auditoria | null) : null;
    if (mio !== turno.current) return;
    setCargando(false);
    if (!data) return setFallida(pagina);
    setAuditoria((antes) => {
      if (pagina === 1 || !antes) return data;
      const vistos = new Set(antes.eventos.map((e) => e.id));
      return { ...data, eventos: [...antes.eventos, ...data.eventos.filter((e) => !vistos.has(e.id))] };
    });
  }, []);

  // Cada cambio de permisos vuelve a traer el estado, y con él la primera página.
  useEffect(() => {
    void cargar(1);
  }, [estado, cargar]);

  return (
    <div className="space-y-3">
      <h4 className="text-base font-bold tracking-tight">Actividad de permisos</h4>
      {auditoria && (
        <ol className="divide-y overflow-hidden rounded-lg border" aria-label="Registro de auditoría">
          {agruparActividad(auditoria.eventos).map((grupo) => {
            const e = grupo[0]!;
            return (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div className="min-w-0">
                  <p className="break-words text-sm">{fraseDeGrupo(grupo, estado.perfiles)}</p>
                  <time dateTime={e.createdAt} className="text-xs text-muted-foreground">
                    {new Date(e.createdAt).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" })}
                  </time>
                </div>
                {e.resultado === "denegado" && <Badge variant="destructive">Rechazado</Badge>}
              </li>
            );
          })}
          {auditoria.eventos.length === 0 && (
            <li className="px-4 py-3 text-sm text-muted-foreground">Sin eventos todavía.</li>
          )}
        </ol>
      )}
      {cargando && <p role="status" className="text-xs text-muted-foreground">Cargando actividad…</p>}
      {fallida !== null && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
          No se pudo cargar la actividad.
          <Button size="sm" variant="outline" onClick={() => void cargar(fallida)}>Reintentar</Button>
        </div>
      )}
      {auditoria?.hayMas && fallida === null && (
        <Button size="sm" variant="outline" disabled={cargando} onClick={() => void cargar(auditoria.pagina + 1)}>Ver más</Button>
      )}
    </div>
  );
}
