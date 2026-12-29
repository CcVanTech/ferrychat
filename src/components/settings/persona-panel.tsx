"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Pestanas } from "@/components/ui/pestanas";
import { Select } from "@/components/ui/select";
import { CajonDetalle } from "@/components/lista/cajon-detalle";
import { AvatarPersona } from "@/components/settings/avatar-persona";
import { CabeceraDetalle } from "@/components/settings/cabecera-detalle";
import { ExploradorPermisos } from "@/components/settings/explorador-permisos";
import { useCuentaDePersona } from "@/components/settings/persona-cuenta";
import { useExcepciones } from "@/components/settings/persona-excepciones";
import { PieGuardado } from "@/components/settings/pie-guardado";
import { useProteccionCambios, type Guardia } from "@/components/settings/proteccion-cambios";
import { VistaMenu } from "@/components/settings/vista-menu";
import {
  mensajeDeError, pedir, type MiembroPermisos, type PerfilGuardado,
} from "@/components/settings/equipo-api";
import {
  contarEntradas, diferenciaMenu, diferenciaPermisos, etiquetaPermiso,
  excepcionAplica, menuDePersona, motivosDe, permisosPrevistos, tonoPerfil,
} from "@/lib/equipo-vista";
import type { ModulosDelMenu } from "@/lib/nav";
import { cn } from "@/lib/utils";
import type { Modulo, Permiso } from "@/lib/permisos/catalogo";
import type { ClavePerfil, Perfil } from "@/lib/permisos/perfiles";
import { ETIQUETA_PERFIL_SISTEMA } from "@/lib/permisos/etiquetas";

type Efectivos = { modulos: Record<Modulo, boolean>; permitidos: Permiso[] };
type Pestana = "permisos" | "excepciones" | "menu";

function destinoDe(miembro: MiembroPermisos): string {
  if (miembro.perfil.tipo === "sistema") return `sistema:${miembro.perfil.clave}`;
  if (miembro.perfil.tipo === "personalizado") return `personalizado:${miembro.perfil.id}`;
  return "sin_asignar";
}

function perfilDe(destino: string, perfiles: PerfilGuardado[]): Perfil | null {
  const [tipo, valor] = destino.split(/:(.*)/s);
  if (tipo === "sistema") return { tipo, clave: valor as ClavePerfil };
  if (tipo !== "personalizado") return null;
  const permisos = perfiles.find((p) => p.id === valor)?.permisos ?? [];
  return { tipo, concesiones: permisos.map((permiso) => ({ permiso, alcance: "todos" })) };
}

export function PersonaPanel({
  miembro, otros, onQuitada, perfiles, modulos, guardia, onCambio, abierto, onCerrar, onSalida, retorno,
}: {
  miembro: MiembroPermisos;
  otros: MiembroPermisos[];
  onQuitada: (nombre: string) => void;
  perfiles: PerfilGuardado[];
  modulos: ModulosDelMenu;
  guardia: Guardia;
  onCambio: () => Promise<void>;
  abierto: boolean;
  onCerrar: () => void;
  onSalida: () => void;
  retorno: React.RefObject<HTMLElement | null>;
}) {
  const [destino, setDestino] = useState(() => destinoDe(miembro));
  const [pestana, setPestana] = useState<Pestana>("permisos");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [efectivos, setEfectivos] = useState<Efectivos | null>(null);
  const [prevista, setPrevista] = useState(false);
  const [falloCarga, setFalloCarga] = useState<string | null>(null);

  // Solo se pinta la respuesta de la última petición de esta persona.
  const peticion = useRef(0);
  const cargarEfectivos = useCallback(async () => {
    const turno = ++peticion.current;
    setFalloCarga(null);
    const res = await fetch(`/api/settings/team/permisos/miembros/${miembro.id}/efectivos`).catch(() => null);
    if (turno !== peticion.current) return;
    if (!res?.ok) {
      const mensaje = await mensajeDeError(res);
      if (turno !== peticion.current) return;
      setEfectivos(null);
      setFalloCarga(mensaje);
      return;
    }
    setFalloCarga(null);
    const data = (await res.json()) as { prevista: boolean; efectivos: Efectivos };
    if (turno !== peticion.current) return;
    setPrevista(data.prevista);
    setEfectivos(data.efectivos);
  }, [miembro.id]);

  // Se recalcula tras cada cambio de perfil o de excepciones.
  const firma = `${miembro.version}:${destinoDe(miembro)}:${miembro.excepciones.map((e) => `${e.permiso}=${e.efecto}`).join(",")}`;
  useEffect(() => {
    void cargarEfectivos();
  }, [cargarEfectivos, firma]);

  async function enviar(url: string, cuerpo: unknown) {
    setOcupado(true);
    setError(null);
    const res = await pedir(url, "PUT", cuerpo);
    if (!res?.ok) setError(await mensajeDeError(res));
    else await onCambio();
    setOcupado(false);
  }

  function guardarPerfil() {
    // Si había una pregunta abierta, guardar la responde.
    perfilSinGuardar.olvidar();
    const [tipo, valor] = destino.split(/:(.*)/s);
    const cuerpo =
      tipo === "sistema" ? { tipo, clave: valor }
      : tipo === "personalizado" ? { tipo, id: valor }
      : { tipo: "sin_asignar" };
    void enviar(`/api/settings/team/permisos/miembros/${miembro.id}`, { destino: cuerpo });
  }

  const propietario = miembro.esPropietario;
  const cuenta = useCuentaDePersona({ miembro, otros, onCambio, onQuitada });
  const guardado = destinoDe(miembro);
  const cambiado = !propietario && destino !== guardado;
  const perfilElegido = perfilDe(destino, perfiles);

  // Con el perfil guardado manda el servidor; con uno sin guardar, el evaluador compartido.
  let vista = null;
  if (efectivos) {
    const antes = efectivos.permitidos;
    const ahora = cambiado ? permisosPrevistos(miembro, perfilElegido, efectivos.modulos) : antes;
    const menuCon = (dest: string, permisos: Permiso[]) =>
      menuDePersona(modulos, {
        rolBase: miembro.rolBase, entra: propietario || dest !== "sin_asignar", permisos,
        perfil: dest.startsWith("sistema:") ? dest.slice("sistema:".length) : dest,
      });
    const menu = menuCon(destino, ahora);
    vista = {
      motivos: motivosDe(miembro, perfilElegido, miembro.excepciones, efectivos.modulos),
      permitidos: ahora,
      menu,
      cambio: cambiado
        ? { ...diferenciaPermisos(antes, ahora), menu: diferenciaMenu(menuCon(guardado, antes), menu) }
        : null,
    };
  }
  const vigentes = miembro.excepciones.filter((e) => excepcionAplica(perfilElegido, e));

  const nombrePerfil =
    miembro.perfil.tipo === "sistema" ? ETIQUETA_PERFIL_SISTEMA[miembro.perfil.clave]
    : miembro.perfil.tipo === "personalizado" ? perfiles.find((p) => p.id === (miembro.perfil as { id: string }).id)?.nombre ?? ""
    : "";
  const exc = useExcepciones({
    miembro, perfil: perfilElegido, perfilNombre: nombrePerfil, modulos: efectivos?.modulos ?? null,
    sinPerfil: guardado === "sin_asignar", sinGuardarPerfil: cambiado, onCambio, guardia,
  });
  // Un perfil elegido sin guardar se protege igual que las excepciones; nunca se editan a la vez.
  const perfilSinGuardar = useProteccionCambios(cambiado, guardia);
  const descartarPerfil = () => {
    perfilSinGuardar.olvidar();
    setDestino(guardado);
  };
  const cerrar = () => (cambiado ? perfilSinGuardar : exc.proteccion).cerrar(onCerrar);
  const pie = cambiado && perfilSinGuardar.pendiente
    ? (
      <PieGuardado
        proteccion={perfilSinGuardar} cambios={1} delicados={[]} error={null} ocupado={ocupado}
        etiqueta="Guardar" bloqueado={false} onCancelar={descartarPerfil} onGuardar={guardarPerfil}
        onDescartar={descartarPerfil}
      >
        {null}
      </PieGuardado>
    )
    : exc.proteccion.pendiente || (exc.editando && pestana === "excepciones") ? exc.pie() : undefined;

  const cargando = <p className="text-xs text-muted-foreground">{falloCarga ? "Sin permisos que mostrar." : "Calculando permisos…"}</p>;

  return (
    <>
    <CajonDetalle
      abierto={abierto}
      pie={pie}
      kicker=""
      titulo={
        <CabeceraDetalle
          avatar={<AvatarPersona nombre={miembro.nombre} tono={tonoPerfil(miembro.rolBase, miembro.perfil)} />}
          nombre={miembro.nombre}
          detalle={miembro.correo}
        />
      }
      onCerrar={cerrar}
      onSalida={onSalida}
      retorno={retorno}
    >
      <div className="space-y-4 text-sm">
        {propietario ? (
          <p className="text-muted-foreground">Propietario: acceso completo, protegido por el rol; no se puede editar.</p>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="persona-perfil">Perfil</Label>
            <Select id="persona-perfil" value={destino} disabled={ocupado || exc.editando} onChange={(e) => setDestino(e.target.value)}>
              <option value="sin_asignar">Sin asignar</option>
              {(["admin", "supervisor", "vendedor", "bodega"] as ClavePerfil[]).map((clave) => (
                <option key={clave} value={`sistema:${clave}`}>{ETIQUETA_PERFIL_SISTEMA[clave]}</option>
              ))}
              {perfiles.map((p) => (
                <option key={p.id} value={`personalizado:${p.id}`}>{p.nombre}</option>
              ))}
            </Select>
          </div>
        )}

        {cambiado && (
          <div className="space-y-2">
            {vista?.cambio && (
              <>
                <p role="status" className="font-semibold">{vista.cambio.resumen}</p>
                {vista.cambio.menu && <p className="text-text-2">{vista.cambio.menu}</p>}
                {vista.cambio.gana.length + vista.cambio.pierde.length > 0 && (
                  <details className="group">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 font-semibold text-brand-text sm:min-h-8">
                      Ver cambios <ChevronDown aria-hidden className="h-4 w-4 transition-transform group-open:rotate-180" />
                    </summary>
                    <ul>
                      {([["Gana", vista.cambio.gana, Check, "text-success-text"], ["Pierde", vista.cambio.pierde, X, "text-danger-text"]] as const).flatMap(
                        ([verbo, lista, Marca, color]) => lista.map((p) => (
                          <li key={p} className="flex min-h-7 items-center gap-2.5">
                            <Marca aria-hidden strokeWidth={2.75} className={cn("h-4 w-4 shrink-0", color)} />
                            <span><span className="sr-only">{verbo}: </span>{etiquetaPermiso(p)}</span>
                          </li>
                        ))
                      )}
                    </ul>
                  </details>
                )}
              </>
            )}
            <div className="flex gap-2">
              <Button size="sm" disabled={ocupado} onClick={guardarPerfil}>Guardar</Button>
              <Button size="sm" variant="ghost" disabled={ocupado} onClick={descartarPerfil}>Cancelar</Button>
            </div>
          </div>
        )}

        {prevista && !propietario && (
          <p className="text-xs text-muted-foreground">Vista previa: no cambia los accesos actuales.</p>
        )}
        {(error || exc.error) && <p role="alert" className="text-xs text-destructive">{error || exc.error}</p>}
        {falloCarga && (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-destructive">
            <span>{falloCarga}</span>
            <Button size="sm" variant="outline" onClick={() => void cargarEfectivos()}>Reintentar</Button>
          </div>
        )}

        <Pestanas<Pestana>
          etiqueta="Detalle de la persona"
          variante="subrayada"
          activa={pestana}
          onCambio={setPestana}
          pestanas={[
            {
              id: "permisos",
              etiqueta: "Permisos",
              contenido: vista && efectivos ? (
                <ExploradorPermisos permitidos={vista.permitidos} motivos={vista.motivos} modulos={efectivos.modulos} conExcepcion={new Set(vigentes.map((e) => e.permiso))} />
              ) : cargando,
            },
            ...(propietario ? [] : [{ id: "excepciones" as const, etiqueta: `Excepciones ${vigentes.length}`, contenido: exc.contenido }]),
            {
              id: "menu",
              etiqueta: vista
                ? `Menú ${contarEntradas(vista.menu)}`
                : "Menú",
              contenido: vista ? <VistaMenu menu={vista.menu} /> : cargando,
            },
          ]}
        />
        {!propietario && cuenta.acciones}
      </div>
    </CajonDetalle>
    {cuenta.dialogos}
    {exc.aviso}
    </>
  );
}
