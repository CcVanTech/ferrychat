"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { definicionDe, PERMISOS } from "@/lib/permisos/catalogo";
import type { ClavePerfil } from "@/lib/permisos/perfiles";
import { ETIQUETA_PERFIL_SISTEMA, ETIQUETA_PERMISO } from "@/lib/permisos/etiquetas";
import { AvisoPreparatorioPermisos } from "@/components/settings/aviso-permisos-preparatorio";

type PerfilSistema = { clave: ClavePerfil; permisos: string[] };
type PerfilGuardado = { id: string; nombre: string; origen: "personalizado" | "migracion"; permisos: string[] };
type Miembro = {
  id: string;
  userId: string;
  nombre: string;
  correo: string;
  rolBase: string;
  esPropietario: boolean;
  perfil:
    | { tipo: "sistema"; clave: ClavePerfil }
    | { tipo: "personalizado"; id: string }
    | { tipo: "sin_asignar"; motivo: string | null };
  version: number;
  excepciones: { permiso: string; efecto: string }[];
};
type Revision = {
  migrada: boolean;
  confirmada: boolean;
  migradaEn: string;
  confirmadaEn: string | null;
};
type Estado = {
  politicaActiva: boolean;
  perfilesSistema: PerfilSistema[];
  perfiles: PerfilGuardado[];
  permisosDelegables: string[];
  miembros: Miembro[];
  revision: Revision | null;
};
type EventoAuditoria = {
  id: string;
  createdAt: string;
  actorTipo: string;
  actorId: string | null;
  accion: string;
  permiso: string | null;
  resultado: string;
  objetivoTipo: string | null;
  objetivoId: string | null;
  antes: Record<string, unknown> | null;
  despues: Record<string, unknown> | null;
};
type Auditoria = { eventos: EventoAuditoria[]; pagina: number; limite: number; hayMas: boolean };
type Efectivos = {
  perfil: string;
  rolBase: string | null;
  modulos: Record<string, boolean>;
  permitidos: string[];
};

const PERMISOS_EXCEPCION = PERMISOS.filter((p) => !definicionDe(p).protegido);

const ETIQUETA_PERFIL_EFECTIVO: Record<string, string> = {
  propietario: "Propietario",
  admin: "Admin",
  supervisor: "Supervisor",
  vendedor: "Vendedor",
  bodega: "Bodega",
  personalizado: "Personalizado",
  sin_asignar: "Sin asignar",
  desconocido: "Desconocido",
  sin_membresia: "Sin membresía",
};

async function mensajeDeError(res: Response | null): Promise<string> {
  if (!res) return "No se pudo conectar con el servidor";
  const data = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  return data?.error?.message ?? "No se pudo completar la operación";
}

async function pedir(url: string, method: string, body?: unknown): Promise<Response | null> {
  return fetch(url, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => null);
}

function claveMiembro(m: Miembro): string {
  const perfil =
    m.perfil.tipo === "sistema"
      ? `s:${m.perfil.clave}`
      : m.perfil.tipo === "personalizado"
        ? `p:${m.perfil.id}`
        : "n";
  const excepciones = m.excepciones.map((e) => `${e.permiso}=${e.efecto}`).join(",");
  return `${m.id}:${m.version}:${perfil}:${excepciones}`;
}

function MiembroPermisos({
  miembro,
  perfiles,
  onCambio,
}: {
  miembro: Miembro;
  perfiles: PerfilGuardado[];
  onCambio: () => Promise<void>;
}) {
  const destinoInicial = miembro.esPropietario
    ? "propietario"
    : miembro.perfil.tipo === "sistema"
      ? `sistema:${miembro.perfil.clave}`
      : miembro.perfil.tipo === "personalizado"
        ? `personalizado:${miembro.perfil.id}`
        : "sin_asignar";
  const [destino, setDestino] = useState(destinoInicial);
  const [permiso, setPermiso] = useState<string>(PERMISOS_EXCEPCION[0] ?? "conversaciones.ver");
  const [efecto, setEfecto] = useState("permitir");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [efectivos, setEfectivos] = useState<Efectivos | null>(null);
  const [evaluacionPrevista, setEvaluacionPrevista] = useState(true);
  const [cargandoEfectivos, setCargandoEfectivos] = useState(false);

  const excepcionesDisponibles = PERMISOS_EXCEPCION.filter(
    (p) => !miembro.excepciones.some((e) => e.permiso === p)
  );

  async function guardarPerfil() {
    if (destino === "propietario") return;
    setOcupado(true);
    setError(null);
    const cuerpo =
      destino === "sin_asignar"
        ? { destino: { tipo: "sin_asignar" } }
        : destino.startsWith("sistema:")
          ? { destino: { tipo: "sistema", clave: destino.slice("sistema:".length) } }
          : { destino: { tipo: "personalizado", id: destino.slice("personalizado:".length) } };
    const res = await pedir(`/api/settings/team/permisos/miembros/${miembro.id}`, "PUT", cuerpo);
    setOcupado(false);
    if (!res?.ok) {
      setError(await mensajeDeError(res));
      return;
    }
    await onCambio();
  }

  async function guardarExcepcion(permisoElegido: string, efectoElegido: string) {
    setOcupado(true);
    setError(null);
    const res = await pedir(`/api/settings/team/permisos/miembros/${miembro.id}/excepciones`, "PUT", {
      permiso: permisoElegido,
      efecto: efectoElegido,
    });
    setOcupado(false);
    if (!res?.ok) {
      setError(await mensajeDeError(res));
      return;
    }
    await onCambio();
  }

  async function verEfectivos() {
    if (efectivos) {
      setEfectivos(null);
      return;
    }
    setCargandoEfectivos(true);
    setError(null);
    const res = await fetch(`/api/settings/team/permisos/miembros/${miembro.id}/efectivos`).catch(() => null);
    setCargandoEfectivos(false);
    if (!res?.ok) {
      setError(await mensajeDeError(res));
      return;
    }
    const data = (await res.json()) as { prevista: boolean; controlaOperaciones: boolean; efectivos: Efectivos };
    setEvaluacionPrevista(data.prevista);
    setEfectivos(data.efectivos);
  }

  return (
    <div className="space-y-3 border-t px-4 py-3 first:border-t-0">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{miembro.nombre}</p>
          <p className="truncate text-xs text-muted-foreground">{miembro.correo}</p>
        </div>
        {miembro.esPropietario ? (
          <Badge>Propietario (protegido por rol)</Badge>
        ) : (
          <>
            <Label htmlFor={`perfil-${miembro.id}`} className="sr-only">
              Perfil de {miembro.nombre}
            </Label>
            <Select
              id={`perfil-${miembro.id}`}
              className="w-48"
              size="sm"
              value={destino}
              onChange={(e) => setDestino(e.target.value)}
              disabled={ocupado}
            >
              <option value="sin_asignar">Sin asignar</option>
              {(["admin", "supervisor", "vendedor", "bodega"] as ClavePerfil[]).map((clave) => (
                <option key={clave} value={`sistema:${clave}`}>
                  {ETIQUETA_PERFIL_SISTEMA[clave]}
                </option>
              ))}
              {perfiles.map((p) => (
                <option key={p.id} value={`personalizado:${p.id}`}>
                  {p.nombre}
                </option>
              ))}
            </Select>
            <Button size="sm" variant="outline" disabled={ocupado} onClick={() => void guardarPerfil()}>
              Guardar perfil
            </Button>
          </>
        )}
      </div>

      {!miembro.esPropietario && (
        <div className="space-y-2 pl-0 sm:pl-1">
          {miembro.excepciones.length > 0 && (
            <ul className="space-y-1" aria-label={`Excepciones de ${miembro.nombre}`}>
              {miembro.excepciones.map((e) => (
                <li key={e.permiso} className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-medium">{ETIQUETA_PERMISO[e.permiso as keyof typeof ETIQUETA_PERMISO] ?? e.permiso}</span>
                  <Badge variant={e.efecto === "denegar" ? "destructive" : "secondary"}>
                    {e.efecto === "denegar" ? "Denegar" : "Permitir"}
                  </Badge>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={ocupado}
                    onClick={() => void guardarExcepcion(e.permiso, "heredar")}
                  >
                    Retirar
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[180px] flex-1 space-y-1">
              <Label htmlFor={`exc-permiso-${miembro.id}`} className="text-xs">
                Excepción individual
              </Label>
              <Select
                id={`exc-permiso-${miembro.id}`}
                size="xs"
                value={permiso}
                onChange={(e) => setPermiso(e.target.value)}
                disabled={ocupado}
              >
                {(excepcionesDisponibles.length > 0 ? excepcionesDisponibles : PERMISOS_EXCEPCION).map((p) => (
                  <option key={p} value={p}>
                    {ETIQUETA_PERMISO[p as keyof typeof ETIQUETA_PERMISO] ?? p}
                  </option>
                ))}
              </Select>
            </div>
            <div className="w-32 space-y-1">
              <Label htmlFor={`exc-efecto-${miembro.id}`} className="text-xs">
                Efecto
              </Label>
              <Select
                id={`exc-efecto-${miembro.id}`}
                size="xs"
                value={efecto}
                onChange={(e) => setEfecto(e.target.value)}
                disabled={ocupado}
              >
                <option value="permitir">Permitir</option>
                <option value="denegar">Denegar</option>
              </Select>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={ocupado || excepcionesDisponibles.length === 0}
              onClick={() => void guardarExcepcion(permiso, efecto)}
            >
              Fijar excepción
            </Button>
          </div>
        </div>
      )}
      {!miembro.esPropietario && (
        <div className="space-y-2 border-t border-dashed pt-2">
          <Button size="sm" variant="outline" disabled={cargandoEfectivos} onClick={() => void verEfectivos()}>
            {cargandoEfectivos
              ? "Calculando vista previa…"
              : efectivos
                ? "Ocultar permisos efectivos"
                : "Ver permisos efectivos"}
          </Button>
          {efectivos && (
            <div className="rounded-md border border-dashed bg-card p-2 text-xs">
              <p className="font-medium">
                {evaluacionPrevista ? "Vista previa · todavía no controla operaciones comerciales" : "Política aplicada"}
              </p>
              <p className="mt-1 text-muted-foreground">
                Perfil evaluado: {ETIQUETA_PERFIL_EFECTIVO[efectivos.perfil] ?? efectivos.perfil} ·{" "}
                {efectivos.permitidos.length} permiso(s) permitido(s)
              </p>
              <ul className="mt-2 flex flex-wrap gap-1" aria-label="Permisos efectivos previstos">
                {efectivos.permitidos.length > 0 ? (
                  efectivos.permitidos.map((permiso) => (
                    <li key={permiso}>
                      <Badge variant="secondary">
                        {ETIQUETA_PERMISO[permiso as keyof typeof ETIQUETA_PERMISO] ?? permiso}
                      </Badge>
                    </li>
                  ))
                ) : (
                  <li className="text-muted-foreground">Ninguno con los módulos actuales.</li>
                )}
              </ul>
            </div>
          )}
        </div>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

export function TeamPermisosPanel() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [nombrePerfil, setNombrePerfil] = useState("");
  const [seleccion, setSeleccion] = useState<string[]>([]);
  const [auditoria, setAuditoria] = useState<Auditoria | null>(null);

  const cargar = useCallback(async () => {
    const res = await fetch("/api/settings/team/permisos").catch(() => null);
    if (!res?.ok) {
      setEstado(null);
      return;
    }
    setEstado((await res.json()) as Estado);
  }, []);

  const cargarAuditoria = useCallback(async (pagina = 1) => {
    const res = await fetch(`/api/settings/team/permisos/auditoria?pagina=${pagina}&limite=20`).catch(() => null);
    if (!res?.ok) return;
    setAuditoria((await res.json()) as Auditoria);
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    if (estado) void cargarAuditoria(1);
  }, [estado, cargarAuditoria]);

  function limpiarFormulario() {
    setEditandoId(null);
    setNombrePerfil("");
    setSeleccion([]);
  }

  function editar(p: PerfilGuardado) {
    setEditandoId(p.id);
    setNombrePerfil(p.nombre);
    setSeleccion([...p.permisos]);
  }

  async function guardarPerfilForm() {
    setOcupado(true);
    setError(null);
    const cuerpo = {
      nombre: nombrePerfil,
      concesiones: seleccion.map((permiso) => ({ permiso, alcance: "todos" })),
    };
    const res = await pedir(
      editandoId
        ? `/api/settings/team/permisos/perfiles/${editandoId}`
        : "/api/settings/team/permisos/perfiles",
      editandoId ? "PATCH" : "POST",
      cuerpo
    );
    setOcupado(false);
    if (!res?.ok) {
      setError(await mensajeDeError(res));
      return;
    }
    limpiarFormulario();
    await cargar();
  }

  async function borrar(p: PerfilGuardado) {
    if (!window.confirm(`¿Borrar el perfil «${p.nombre}»?`)) return;
    setOcupado(true);
    setError(null);
    const res = await pedir(`/api/settings/team/permisos/perfiles/${p.id}`, "DELETE");
    setOcupado(false);
    if (!res?.ok) {
      setError(await mensajeDeError(res));
      return;
    }
    if (editandoId === p.id) limpiarFormulario();
    await cargar();
  }

  async function confirmarRevision() {
    if (!window.confirm("¿Aplicar estos perfiles a todo el negocio? Los accesos cambiarán en la siguiente petición.")) return;
    setOcupado(true);
    setError(null);
    const res = await pedir("/api/settings/team/permisos/revision", "POST", { aplicar: true });
    setOcupado(false);
    if (!res?.ok) {
      setError(await mensajeDeError(res));
      return;
    }
    await cargar();
  }

  if (!estado) return null;

  const transitorios = estado.miembros.filter((m) => {
    const perfil = m.perfil;
    return (
      perfil.tipo === "personalizado" &&
      estado.perfiles.find((p) => p.id === perfil.id)?.origen === "migracion"
    );
  }).length;
  const sinAsignar = estado.miembros.filter((m) => !m.esPropietario && m.perfil.tipo === "sin_asignar").length;

  return (
    <div className="max-w-2xl space-y-6">
      {!estado.politicaActiva && <AvisoPreparatorioPermisos />}

      {estado.politicaActiva ? <p role="status" className="text-sm">Los perfiles controlan los accesos de este negocio.</p>
        : contextoRevision(estado.revision, transitorios, sinAsignar, ocupado, () => void confirmarRevision())}

      {error && <p className="text-sm text-destructive">{error}</p>}

      <Card>
        <CardHeader>
          <CardTitle>Perfiles personalizados</CardTitle>
          <CardDescription>
            Solo el propietario crea, edita y asigna perfiles. Los predefinidos se clonan; los
            protegidos y lo reservado a predefinidos no se pueden añadir.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {estado.perfilesSistema.map((p) => (
              <Badge key={p.clave} variant="secondary">
                {ETIQUETA_PERFIL_SISTEMA[p.clave]} · {p.permisos.length}
              </Badge>
            ))}
          </div>

          <ul className="space-y-2" aria-label="Perfiles personalizados">
            {estado.perfiles.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{p.nombre}</p>
                  <p className="text-xs text-muted-foreground">
                    {p.origen === "migracion" ? "Migración" : "Personalizado"} · {p.permisos.length} permisos
                  </p>
                </div>
                <Button size="sm" variant="outline" disabled={ocupado} onClick={() => editar(p)}>
                  Editar
                </Button>
                <Button size="sm" variant="destructive" disabled={ocupado} onClick={() => void borrar(p)}>
                  Borrar
                </Button>
              </li>
            ))}
            {estado.perfiles.length === 0 && (
              <li className="text-sm text-muted-foreground">Todavía no hay perfiles personalizados.</li>
            )}
          </ul>

          <div className="space-y-3 rounded-md border p-3">
            <p className="text-sm font-medium">
              {editandoId ? "Editar perfil" : "Nuevo perfil personalizado"}
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="permisos-nombre-perfil">Nombre</Label>
              <Input
                id="permisos-nombre-perfil"
                value={nombrePerfil}
                onChange={(e) => setNombrePerfil(e.target.value)}
                maxLength={80}
              />
            </div>
            <fieldset className="space-y-2">
              <legend className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Permisos
              </legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {estado.permisosDelegables.map((permiso) => {
                  const marcado = seleccion.includes(permiso);
                  return (
                    <label key={permiso} className="flex items-start gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={marcado}
                        onChange={() =>
                          setSeleccion((actual) =>
                            marcado ? actual.filter((p) => p !== permiso) : [...actual, permiso]
                          )
                        }
                      />
                      <span>{ETIQUETA_PERMISO[permiso as keyof typeof ETIQUETA_PERMISO] ?? permiso}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={ocupado || !nombrePerfil.trim()}
                onClick={() => void guardarPerfilForm()}
              >
                {editandoId ? "Guardar cambios" : "Crear perfil"}
              </Button>
              {editandoId && (
                <Button size="sm" variant="ghost" disabled={ocupado} onClick={limpiarFormulario}>
                  Cancelar
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Perfiles y excepciones del equipo</CardTitle>
          <CardDescription>
            Asigna un perfil a cada persona y ajusta excepciones heredar/permitir/denegar. El
            propietario está protegido por su rol.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {estado.miembros.map((m) => (
            <MiembroPermisos
              key={claveMiembro(m)}
              miembro={m}
              perfiles={estado.perfiles}
              onCambio={cargar}
            />
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Auditoría</CardTitle>
          <CardDescription>
            Solo inserciones, sin nombres ni datos personales. Consulta paginada del negocio.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {auditoria ? (
            <>
              <ul className="space-y-1.5" aria-label="Registro de auditoría">
                {auditoria.eventos.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono text-muted-foreground">
                      {new Date(e.createdAt).toLocaleString("es-MX")}
                    </span>
                    <span className="font-medium">{e.accion}</span>
                    {e.permiso && <Badge variant="outline">{e.permiso}</Badge>}
                    <Badge variant={e.resultado === "denegado" ? "destructive" : "success"}>
                      {e.resultado}
                    </Badge>
                  </li>
                ))}
                {auditoria.eventos.length === 0 && (
                  <li className="text-xs text-muted-foreground">Sin eventos todavía.</li>
                )}
              </ul>
              {auditoria.hayMas && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void cargarAuditoria(auditoria.pagina + 1)}
                >
                  Ver más
                </Button>
              )}
            </>
          ) : (
            <p className="text-xs text-muted-foreground">Cargando auditoría…</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function contextoRevision(
  revision: Revision | null,
  transitorios: number,
  sinAsignar: number,
  ocupado: boolean,
  confirmar: () => void
) {
  if (!revision) {
    return (
      <div className="rounded-md border bg-card p-3 text-sm text-muted-foreground">
        La migración de perfiles aún no se ha aplicado en este negocio.
      </div>
    );
  }
  return (
    <div className="rounded-md border border-warning-soft bg-warning-tint p-3 text-sm text-warning-text">
      <p className="font-medium">{revision.confirmada ? "Revisión anterior registrada" : "Revisión pendiente tras actualizar"}</p>
      <p className="mt-1">
        {transitorios} personas quedaron con el perfil de migración «Equipo (transitorio)» y{" "}
        {sinAsignar} sin asignar. Revisa antes de aplicar; una confirmación anterior no activaba los perfiles.
      </p>
      <Button size="sm" variant="outline" className="mt-2" disabled={ocupado} onClick={confirmar}>
        Aplicar permisos revisados
      </Button>
    </div>
  );
}
