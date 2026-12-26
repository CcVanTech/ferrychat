import { useEffect, useRef, useState } from "react";
import { Check, Pencil, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { mensajeDeError, pedir, type MiembroPermisos } from "@/components/settings/equipo-api";
import { useDeshacer } from "@/components/settings/deshacer";
import { EditorPermisos } from "@/components/settings/editor-permisos";
import { PieGuardado } from "@/components/settings/pie-guardado";
import { useProteccionCambios, type Guardia } from "@/components/settings/proteccion-cambios";
import {
  admiteExcepcion, cambiosEntre, conInterruptor, etiquetaPermiso, excepcionAplica, loTiene,
  moduloApagado, motivosDe, plural, requisitoQueFalta,
} from "@/lib/equipo-vista";
import { definicionDe, PERMISOS, type Modulo, type Permiso } from "@/lib/permisos/catalogo";
import type { Perfil } from "@/lib/permisos/perfiles";
import { cn } from "@/lib/utils";

type Mapa = ReadonlyMap<string, string>;

const aMapa = (l: { permiso: string; efecto: string }[]): Mapa => new Map(l.map((e) => [e.permiso, e.efecto]));
const aLista = (m: Mapa) => [...m].map(([permiso, efecto]) => ({ permiso, efecto }));

/** 123 — Excepciones de una persona: lista, edición de varias a la vez y Deshacer. */
export function useExcepciones({
  miembro, perfil, perfilNombre, modulos, sinPerfil, sinGuardarPerfil, onCambio, guardia,
}: {
  miembro: MiembroPermisos;
  perfil: Perfil | null;
  perfilNombre: string;
  modulos: Record<Modulo, boolean> | null;
  sinPerfil: boolean;
  /** Hay un perfil elegido sin guardar: no se editan excepciones sobre él. */
  sinGuardarPerfil: boolean;
  onCambio: () => Promise<void>;
  guardia: Guardia;
}) {
  const [borrador, setBorrador] = useState<Mapa | null>(null);
  const [base, setBase] = useState<{ version: number; excepciones: Mapa } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const montado = useRef(true);
  useEffect(() => {
    montado.current = true;
    return () => { montado.current = false; };
  }, []);

  const guardadas = aMapa(miembro.excepciones);
  const cambios = borrador && base ? cambiosEntre(base.excepciones, borrador) : [];
  const sucio = cambios.length > 0;

  const proteccion = useProteccionCambios(sucio, guardia);
  const deshacer = useDeshacer(ocupado);

  const salir = () => { setBorrador(null); setBase(null); proteccion.olvidar(); setError(null); };

  async function enviar(desde: Mapa, hasta: Mapa, version: number): Promise<boolean> {
    setOcupado(true);
    setError(null);
    const res = await pedir(`/api/settings/team/permisos/miembros/${miembro.id}/excepciones`, "POST", {
      cambios: cambiosEntre(desde, hasta),
      base: { version, excepciones: aLista(desde) },
    });
    const fallo = res?.ok ? null : await mensajeDeError(res);
    // Con 409 lo abierto ya no vale: se vuelve a leer.
    if (!fallo || res?.status === 409) await onCambio();
    if (montado.current) {
      if (res?.status === 409) salir();
      setError(fallo);
      setOcupado(false);
    }
    return !fallo;
  }

  /** Solo se ofrece Deshacer si el servidor aceptaría volver atrás. */
  function ofrecerDeshacer(texto: string, antes: Mapa, despues: Mapa) {
    const vuelta = modulos ? motivosDe(miembro, perfil, aLista(antes), modulos) : null;
    const posible = cambiosEntre(despues, antes).every((c) =>
      c.efecto === "heredar" ||
      (excepcionAplica(perfil, c) && !(c.efecto === "permitir" && vuelta?.[c.permiso as Permiso] === "requisito_ausente"))
    );
    const version = miembro.version;
    if (posible) deshacer.ofrecer(texto, () => enviar(despues, antes, version));
    else deshacer.retirar();
  }

  async function guardar() {
    if (!borrador || !base) return;
    if (!(await enviar(base.excepciones, borrador, base.version)) || !montado.current) return;
    ofrecerDeshacer("Excepciones guardadas", base.excepciones, borrador);
    salir();
  }

  async function quitar(permiso: string) {
    const despues = new Map(guardadas);
    despues.delete(permiso);
    if ((await enviar(guardadas, despues, miembro.version)) && montado.current) {
      ofrecerDeshacer(`${etiquetaPermiso(permiso)}: excepción quitada`, guardadas, despues);
    }
  }

  function editar() {
    deshacer.retirar();
    setError(null);
    setBase({ version: miembro.version, excepciones: guardadas });
    setBorrador(guardadas);
  }

  const motivos = (excepciones: Mapa) => motivosDe(miembro, perfil, aLista(excepciones), modulos!);

  function lista() {
    const actuales = modulos ? motivos(guardadas) : null;
    return (
      <div className="space-y-3">
        {miembro.excepciones.length === 0 ? (
          <p className="text-muted-foreground">Sin excepciones. Tiene lo que da su perfil.</p>
        ) : (
          <ul aria-label={`Excepciones de ${miembro.nombre}`}>
            {miembro.excepciones.map((e) => {
              const permite = e.efecto !== "denegar";
              const Marca = permite ? Check : X;
              const aplica = excepcionAplica(perfil, e);
              const falta = permite && aplica && actuales?.[e.permiso as Permiso] === "requisito_ausente"
                ? requisitoQueFalta(e.permiso as Permiso, actuales) : null;
              return (
                <li key={e.permiso} className="flex min-h-11 items-center gap-2.5">
                  <Marca aria-hidden strokeWidth={2.75} className={cn("h-4 w-4 shrink-0", permite ? "text-success-text" : "text-danger-text")} />
                  <span className="min-w-0 flex-1">
                    <span className="sr-only">{permite ? "Permitido: " : "Restringido: "}</span>
                    {etiquetaPermiso(e.permiso)}
                    {!aplica && <span className="block text-xs text-muted-foreground">No se aplica con este perfil</span>}
                    {falta && <span className="block text-xs text-muted-foreground">Necesita «{etiquetaPermiso(falta)}»</span>}
                  </span>
                  <Button size="sm" variant="ghost" aria-label={`Quitar excepción: ${etiquetaPermiso(e.permiso)}`} disabled={ocupado || sinGuardarPerfil} onClick={() => void quitar(e.permiso)}>
                    Quitar
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        {sinPerfil ? (
          <p className="text-muted-foreground">Guarda un perfil para poder añadir excepciones.</p>
        ) : sinGuardarPerfil ? (
          <p className="text-muted-foreground">Guarda o cancela el cambio de perfil para editar excepciones.</p>
        ) : (
          <Button size="sm" variant="outline" disabled={ocupado || !modulos} onClick={editar}>
            {miembro.excepciones.length ? <Pencil aria-hidden className="h-4 w-4" /> : <Plus aria-hidden className="h-4 w-4" />}
            {miembro.excepciones.length ? "Editar excepciones" : "Añadir excepciones"}
          </Button>
        )}
      </div>
    );
  }

  function editor(draft: Mapa) {
    const ahora = motivos(draft);
    const delPerfil = motivos(new Map());
    const noAdmite = (p: Permiso) =>
      moduloApagado(p, modulos!) ? "Módulo apagado"
      : definicionDe(p).protegido ? "Solo propietario"
      : !admiteExcepcion(perfil, p) ? "No disponible para este perfil"
      : null;

    return (
      <EditorPermisos
        ocupado={ocupado}
        // Lo que no se puede cambiar solo aparece al buscarlo, con su motivo.
        admite={(p) => admiteExcepcion(perfil, p) && !moduloApagado(p, modulos!)}
        abiertaAlInicio={(p) => base!.excepciones.has(p)}
        encendido={(p) => ahora[p] === "concedido"}
        onCambiar={(p, quiere) =>
          setBorrador(conInterruptor(base!.excepciones, draft, p, quiere, (e) => loTiene(motivos(e)[p])))
        }
        fila={(p) => {
          const motivo = noAdmite(p);
          const falta = motivo ? null : requisitoQueFalta(p, ahora);
          const nota = falta ? `Necesita «${etiquetaPermiso(falta)}»` : motivo;
          return {
            nota,
            marca: !motivo && !falta && loTiene(ahora[p]) !== loTiene(delPerfil[p]) ? "Excepción" : null,
            interruptor: motivo ? null : {
              encendido: ahora[p] === "concedido",
              bloqueado: falta !== null,
              etiqueta: falta ? `${etiquetaPermiso(p)}. ${nota}` : etiquetaPermiso(p),
            },
          };
        }}
      >
        <h4 className="text-base font-bold tracking-tight">Excepciones de {miembro.nombre}</h4>
        <p className="text-muted-foreground">Parte del perfil {perfilNombre}. Lo que cambies aquí solo se aplica a {miembro.nombre}.</p>
      </EditorPermisos>
    );
  }

  function pie() {
    if (!borrador || !base || !modulos) return undefined;
    const ahora = motivos(borrador);
    const antes = motivos(base.excepciones);
    const vigentes = aLista(borrador).filter((e) => excepcionAplica(perfil, e));
    const permite = vigentes.filter((e) => e.efecto === "permitir").length;
    const partes = [permite ? `permite ${permite}` : "", vigentes.length - permite ? `restringe ${vigentes.length - permite}` : ""].filter(Boolean);
    const sinEfecto = PERMISOS.filter((p) => antes[p] === "concedido" && ahora[p] === "requisito_ausente").length;
    return (
      <PieGuardado
        proteccion={proteccion}
        cambios={cambios.length}
        delicados={PERMISOS.filter((p) => ahora[p] === "concedido" && antes[p] !== "concedido")}
        error={error}
        ocupado={ocupado}
        etiqueta="Guardar excepciones"
        bloqueado={!sucio}
        onCancelar={salir}
        onGuardar={() => void guardar()}
        onDescartar={salir}
      >
        <p>{vigentes.length ? `${plural(vigentes.length, "excepción", "excepciones")}: ${partes.join(", ")}` : "Sin excepciones"}</p>
        {sinEfecto > 0 && <p className="text-text-2">También deja sin efecto {plural(sinEfecto, "permiso", "permisos")}</p>}
      </PieGuardado>
    );
  }

  return {
    editando: borrador !== null,
    proteccion,
    contenido: borrador && modulos ? editor(borrador) : lista(),
    pie,
    error: borrador ? null : error,
    aviso: deshacer.nodo(),
  };
}
