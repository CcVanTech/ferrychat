"use client";

import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDeshacer } from "@/components/settings/deshacer";
import { EditorPermisos } from "@/components/settings/editor-permisos";
import { mensajeDeError, pedir, type PerfilGuardado } from "@/components/settings/equipo-api";
import { AvisoSinRequisito, concesionesDe } from "@/components/settings/perfil-comun";
import { PieGuardado } from "@/components/settings/pie-guardado";
import { useProteccionCambios, type Guardia } from "@/components/settings/proteccion-cambios";
import {
  alternarEnPerfil, diferenciaMenu, etiquetaPermiso, plural, resumenCambioPerfil, senalDeFila,
  sinRequisito, vistaDePerfil, type EdicionPerfil,
} from "@/lib/equipo-vista";
import type { ModulosDelMenu } from "@/lib/nav";
import { definicionDe } from "@/lib/permisos/catalogo";

type Version = { nombre: string; permisos: string[] };

const igual = (a: Version, b: Version) =>
  a.nombre === b.nombre && [...a.permisos].sort().join() === [...b.permisos].sort().join();

const perfilCon = (permisos: string[]) => ({ tipo: "personalizado" as const, concesiones: concesionesDe(permisos) });

/** 123 — Editar un perfil personalizado en el mismo cajón, con Deshacer. */
export function useEdicionPerfil({
  perfil, delegables, modulos, personas, guardia, onCambio,
}: {
  /** null en un perfil fijo: no hay nada que editar. */
  perfil: PerfilGuardado | null;
  delegables: string[];
  modulos: ModulosDelMenu;
  personas: number;
  guardia: Guardia;
  onCambio: () => Promise<void>;
}) {
  const [borrador, setBorrador] = useState<(EdicionPerfil & { nombre: string }) | null>(null);
  const [base, setBase] = useState<Version | null>(null);
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardado, setGuardado] = useState<Version | null>(null);
  const montado = useRef(true);
  useEffect(() => {
    montado.current = true;
    return () => { montado.current = false; };
  }, []);

  const resumen = base && borrador ? resumenCambioPerfil(base.permisos, borrador.seleccion) : null;
  const cambios = resumen && base && borrador
    ? resumen.anade.length + resumen.quita.length + (borrador.nombre.trim() === base.nombre ? 0 : 1)
    : 0;
  const proteccion = useProteccionCambios(cambios > 0, guardia);
  const deshacer = useDeshacer(ocupado);

  const salir = () => { setBorrador(null); setBase(null); setError(null); setAviso(""); proteccion.olvidar(); };

  function editar() {
    if (!perfil) return;
    deshacer.retirar();
    setBase({ nombre: perfil.nombre, permisos: perfil.permisos });
    setBorrador({ nombre: perfil.nombre, seleccion: perfil.permisos, memoria: {} });
  }

  async function enviar(desde: Version, hasta: Version): Promise<boolean> {
    setOcupado(true);
    setError(null);
    const res = await pedir(`/api/settings/team/permisos/perfiles/${perfil!.id}`, "PATCH", {
      nombre: hasta.nombre, concesiones: concesionesDe(hasta.permisos), base: desde,
    });
    const codigo = res?.ok ? null
      : ((await res?.clone().json().catch(() => null)) as { error?: { code?: string } } | null)?.error?.code;
    const fallo = res?.ok ? null : await mensajeDeError(res);
    // Lo abierto ya no vale: se vuelve a leer y se sale de la edición.
    const cambiado = codigo === "perfil_cambiado";
    if (!fallo || cambiado) await onCambio();
    if (montado.current) {
      if (cambiado) salir();
      setError(fallo);
      setOcupado(false);
    }
    return !fallo;
  }

  async function guardar() {
    if (!base || !borrador) return;
    const antes = base;
    const despues = { nombre: borrador.nombre.trim(), permisos: borrador.seleccion };
    if (!(await enviar(antes, despues)) || !montado.current) return;
    setGuardado(despues);
    // Un perfil que ya venía sin requisitos no se puede restaurar.
    if (sinRequisito(antes.permisos).length === 0) deshacer.ofrecer("Perfil guardado", () => enviar(despues, antes));
    salir();
  }

  function editor() {
    if (!borrador || !base) return null;
    const vista = vistaDePerfil(modulos, perfilCon(borrador.seleccion));
    return (
      <EditorPermisos
        ocupado={ocupado}
        admite={(p) => delegables.includes(p)}
        abiertaAlInicio={() => false}
        encendido={(p) => borrador.seleccion.includes(p)}
        onCambiar={(p) => {
          const { aviso: texto, ...edicion } = alternarEnPerfil(borrador, p);
          setBorrador({ ...edicion, nombre: borrador.nombre });
          setAviso(texto);
        }}
        fila={(p) => {
          if (!delegables.includes(p)) {
            const d = definicionDe(p);
            const motivo = d.protegido ? "Solo propietario" : d.soloPredefinidos ? "Solo en perfiles fijos" : "Solo por excepción";
            return { nota: motivo, marca: null, interruptor: null };
          }
          return {
            nota: vista.motivos[p] === "modulo_apagado" ? "Módulo apagado" : null,
            marca: senalDeFila(base.permisos, borrador, p),
            interruptor: { encendido: borrador.seleccion.includes(p), bloqueado: false, etiqueta: etiquetaPermiso(p) },
          };
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="perfil-nombre">Nombre</Label>
          <Input id="perfil-nombre" value={borrador.nombre} maxLength={80} onChange={(e) => setBorrador({ ...borrador, nombre: e.target.value })} />
        </div>
        <AvisoSinRequisito seleccion={borrador.seleccion} onCompletar={(seleccion) => setBorrador({ ...borrador, seleccion, memoria: {} })} />
        <p role="status" className="sr-only">{aviso}</p>
      </EditorPermisos>
    );
  }

  function pie() {
    if (!base || !borrador || !resumen) return undefined;
    const menu = diferenciaMenu(
      vistaDePerfil(modulos, perfilCon(base.permisos)).menu,
      vistaDePerfil(modulos, perfilCon(borrador.seleccion)).menu
    );
    const nombreCambia = borrador.nombre.trim() !== base.nombre;
    return (
      <PieGuardado
        proteccion={proteccion}
        cambios={cambios}
        delicados={resumen.anade}
        error={error}
        ocupado={ocupado}
        etiqueta="Guardar perfil"
        bloqueado={cambios === 0 || !borrador.nombre.trim()}
        onCancelar={salir}
        onGuardar={() => void guardar()}
        onDescartar={salir}
      >
        <p>
          {resumen.anade.length + resumen.quita.length === 0 && nombreCambia ? "Cambia el nombre" : resumen.texto}
          {personas > 0 && ` · Afecta a ${plural(personas, "persona", "personas")}`}
        </p>
        {menu && <p className="text-text-2">{menu}</p>}
      </PieGuardado>
    );
  }

  return {
    editando: borrador !== null,
    /** Lo que se está viendo, guardado o no. */
    permisos: borrador?.seleccion ?? perfil?.permisos ?? [],
    proteccion,
    editar,
    editor,
    pie,
    error: borrador ? null : error,
    // Si alguien lo cambió después, ya no se ofrece Deshacer.
    aviso: deshacer.nodo(!!perfil && !!guardado && igual(guardado, perfil)),
  };
}
