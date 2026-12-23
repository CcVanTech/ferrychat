"use client";

import { useEffect, useState } from "react";
import { FlaskConical, Moon, Plus, RotateCcw, Sun } from "lucide-react";
import { AvisoDeshacer } from "@/components/ui/aviso-deshacer";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Pestanas } from "@/components/ui/pestanas";
import { useResolvedTheme } from "@/components/use-theme";
import {
  campanasQueUsan, deshacerDe, duplicarAudiencia, duplicarCampana, eliminarAudiencia, eliminarCampana,
} from "@/lib/campanas/acciones";
import { CLAVE_DEMO, estadoInicial, leerEstado, type EstadoDemo } from "@/lib/campanas/almacen";
import { AHORA_DEMO, CONTACTOS, PLANTILLAS } from "@/lib/campanas/datos-ficticios";
import { contactosConHistorial } from "@/lib/campanas/motor";
import { alternarMiembro } from "@/lib/campanas/seleccion";
import type { Audiencia, Campana, Contacto, Simulacion } from "@/lib/campanas/tipos";
import { Audiencias, EditorAudiencia } from "./audiencias";
import { EditorCampana } from "./editor-campana";
import { Historial } from "./historial";
import { ListaCampanas } from "./lista-campanas";

type Pestana = "campanas" | "audiencias" | "historial";

const SUBTITULO: Record<Pestana, string> = {
  campanas: "Mensajes para varios clientes a la vez.",
  audiencias: "Grupos de clientes. Úsalos para elegir rápido a quién le llega una campaña.",
  historial: "Lo que habría recibido cada cliente.",
};

const nuevaCampana = (parcial: Partial<Campana> = {}): Campana => ({
  id: `cmp_${crypto.randomUUID()}`,
  nombre: "",
  mensaje: "Hola {{primer_nombre}}, ",
  audienciaIds: [],
  agregadosIds: [],
  quitadosIds: [],
  plantillaId: PLANTILLAS[0]!.id,
  fueraDeVentana: "plantilla",
  topeMensual: 2,
  ...parcial,
});

function upsert<T extends { id: string }>(lista: T[], item: T): T[] {
  return lista.some((x) => x.id === item.id) ? lista.map((x) => (x.id === item.id ? item : x)) : [...lista, item];
}

/** Si la acción hizo desaparecer lo que tenía el foco, lo recoge el contenido (nunca el `<body>`). */
function rescatarFoco() {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (!document.activeElement || document.activeElement === document.body) {
      document.getElementById("contenido")?.focus({ preventScroll: true });
    }
  }));
}

export function DemoCampanas({ enShell = false }: { enShell?: boolean } = {}) {
  const [estado, setEstado] = useState<EstadoDemo | null>(null);
  const [aviso, setAviso] = useState("");
  const [pestana, setPestana] = useState<Pestana>("campanas");
  /** `guardada` es null mientras la campaña nueva no se ha guardado nunca. */
  const [edicion, setEdicion] = useState<{ borrador: Campana; inicial: Campana; guardada: Campana | null } | null>(null);
  const [audienciaEnEdicion, setAudienciaEnEdicion] = useState<Audiencia | null>(null);
  const [filtroHistorial, setFiltroHistorial] = useState<string | null>(null);
  const [simulacionAbierta, setSimulacionAbierta] = useState<string | null>(null);
  /** Un solo nivel: la última acción. */
  const [deshacer, setDeshacer] = useState<{ clave: string; mensaje: string; revertir: () => void } | null>(null);
  const [confirmarReinicio, setConfirmarReinicio] = useState(false);
  const tema = useResolvedTheme();

  // El almacén solo existe en el navegador: se lee tras montar.
  useEffect(() => {
    let crudo: string | null = null;
    try {
      crudo = localStorage.getItem(CLAVE_DEMO);
    } catch {
      setAviso("Este navegador no deja guardar: los cambios se pierden al recargar.");
    }
    const leido = leerEstado(crudo);
    if (leido.descartado) setAviso("Lo guardado en este navegador no era válido: se restauraron los datos de ejemplo.");
    else if (leido.migrado) setAviso("Cambió un mensaje guardado: ya no incluye el nombre de la audiencia. Revísalo antes de simular.");
    setEstado(leido.estado);
  }, []);

  useEffect(() => {
    if (!estado) return;
    try {
      localStorage.setItem(CLAVE_DEMO, JSON.stringify(estado));
    } catch {
      setAviso("Este navegador no deja guardar: los cambios se pierden al recargar.");
    }
  }, [estado]);

  function alternarTema() {
    const raiz = document.documentElement;
    const oscuro = tema === "dark";
    raiz.dataset.theme = oscuro ? "light" : "dark";
    raiz.dataset.tema = oscuro ? "menta" : "noche";
  }

  if (!estado) {
    const cargando = <p className="p-6 text-sm text-text-3" role="status">Cargando la simulación…</p>;
    return enShell ? <div className="h-full">{cargando}</div> : cargando;
  }

  const contactos = contactosConHistorial(CONTACTOS, estado.historial, new Date().toISOString());

  function anunciar(mensaje: string, revertir: () => void) {
    setAviso("");
    setDeshacer({ clave: crypto.randomUUID(), mensaje, revertir });
    rescatarFoco();
  }

  /** Aplica una acción sobre lo guardado y deja cómo deshacerla. */
  function aplicar(actual: EstadoDemo, siguiente: EstadoDemo, mensaje: string) {
    const revertir = deshacerDe(actual, siguiente);
    setEstado(siguiente);
    anunciar(mensaje, () => setEstado((e) => e && revertir(e)));
  }

  function abrirEditor(campana: Campana, guardada: Campana | null = campana) {
    setAviso("");
    setDeshacer(null);
    setEdicion({ borrador: campana, inicial: campana, guardada });
    rescatarFoco();
  }

  function cerrarEditor() {
    setEdicion(null);
    setDeshacer(null);
    setAviso("");
    rescatarFoco();
  }

  function cambiarBorrador(borrador: Campana) {
    setAviso("");
    setEdicion((e) => e && { ...e, borrador });
  }

  function guardar() {
    if (!edicion) return;
    const { borrador } = edicion;
    setEstado((e) => e && { ...e, campanas: upsert(e.campanas, borrador) });
    setEdicion({ borrador, inicial: borrador, guardada: borrador });
    setAviso("Campaña guardada en este navegador.");
  }

  function moverEnBorrador(siguiente: Campana, mensaje: string) {
    const { audienciaIds, agregadosIds, quitadosIds } = edicion!.borrador;
    cambiarBorrador(siguiente);
    anunciar(mensaje, () => setEdicion((e) => e && { ...e, borrador: { ...e.borrador, audienciaIds, agregadosIds, quitadosIds } }));
  }

  function cambiarAudienciaDe(audiencia: Audiencia, contacto: Contacto) {
    const actual = estado!;
    const estaba = audiencia.contactoIds.includes(contacto.id);
    const otras = campanasQueUsan(actual.campanas, audiencia.id, edicion?.borrador.id).length;
    const afecta = otras ? ` Afecta a ${otras} ${otras === 1 ? "campaña más" : "campañas más"}.` : "";
    aplicar(
      actual,
      { ...actual, audiencias: alternarMiembro(actual.audiencias, audiencia.id, contacto.id) },
      `${contacto.nombre} ${estaba ? "salió de" : "entró a"} «${audiencia.nombre}».${afecta}`,
    );
  }

  function registrarSimulacion(simulacion: Simulacion) {
    const campana = edicion!.borrador;
    setEstado((e) => e && { ...e, campanas: upsert(e.campanas, campana), historial: [simulacion, ...e.historial] });
    setEdicion(null);
    setDeshacer(null);
    setFiltroHistorial(null);
    setSimulacionAbierta(simulacion.id);
    setPestana("historial");
    setAviso("Simulación registrada en el historial. No se envió ningún mensaje.");
    rescatarFoco();
  }

  const listas = (actual: EstadoDemo) => (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 sm:px-6 sm:py-4">
        <div className="min-w-0 flex-1 basis-48">
          <h1 className="text-xl font-semibold text-foreground">Campañas</h1>
          <p className="text-[13px] text-text-3">{SUBTITULO[pestana]}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!enShell && (
            <Button variant="ghost" className="h-11 w-11 px-0" onClick={alternarTema} aria-label={tema === "dark" ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}>
              {tema === "dark" ? <Sun className="h-4 w-4" aria-hidden /> : <Moon className="h-4 w-4" aria-hidden />}
            </Button>
          )}
          <Button variant="ghost" className="h-11 max-sm:w-11 max-sm:px-0" onClick={() => setConfirmarReinicio(true)}>
            <RotateCcw className="h-4 w-4" aria-hidden /> <span className="max-sm:sr-only">Reiniciar demo</span>
          </Button>
          {pestana === "campanas" && (
            <Button className="h-11" onClick={() => abrirEditor(nuevaCampana(), null)}>
              <Plus className="h-4 w-4" aria-hidden /> Nueva campaña
            </Button>
          )}
          {pestana === "audiencias" && !audienciaEnEdicion && (
            <Button className="h-11" onClick={() => { setAudienciaEnEdicion({ id: `aud_${crypto.randomUUID()}`, nombre: "", descripcion: "", contactoIds: [] }); rescatarFoco(); }}>
              <Plus className="h-4 w-4" aria-hidden /> Nueva audiencia
            </Button>
          )}
        </div>
      </header>
      {aviso && <p role="status" className="border-t px-4 py-2 text-[13px] font-semibold sm:px-6">{aviso}</p>}
      <Pestanas<Pestana>
        etiqueta="Secciones de Campañas"
        variante="subrayada"
        activa={pestana}
        onCambio={(p) => { setPestana(p); setAviso(""); setFiltroHistorial(null); }}
        className="[&_[role=tablist]]:px-4 sm:[&_[role=tablist]]:px-6 [&_[role=tablist]]:![grid-template-columns:repeat(3,max-content)]"
        pestanas={[
          {
            id: "campanas",
            etiqueta: "Campañas",
            clasePanel: "p-4 sm:p-6",
            contenido: (
              <ListaCampanas
                campanas={actual.campanas} audiencias={actual.audiencias} contactos={contactos} historial={actual.historial} ahora={AHORA_DEMO}
                onEditar={(c) => abrirEditor(c)}
                onVerSimulaciones={(c) => { setAviso(""); setFiltroHistorial(c.id); setPestana("historial"); rescatarFoco(); }}
                onDuplicar={(c) => { setDeshacer(null); setEstado(duplicarCampana(actual, c.id, `cmp_${crypto.randomUUID()}`)); setAviso("Campaña duplicada."); }}
                onEliminar={(c) => aplicar(actual, eliminarCampana(actual, c.id), `Se eliminó «${c.nombre || "Sin nombre"}».`)}
              />
            ),
          },
          {
            id: "audiencias",
            etiqueta: "Audiencias",
            clasePanel: audienciaEnEdicion ? "p-0" : "p-4 sm:p-6",
            contenido: audienciaEnEdicion ? (
              <EditorAudiencia
                key={audienciaEnEdicion.id}
                inicial={audienciaEnEdicion} audiencias={actual.audiencias} contactos={contactos}
                onGuardar={(a) => { setEstado((e) => e && { ...e, audiencias: upsert(e.audiencias, a) }); setAudienciaEnEdicion(null); setDeshacer(null); setAviso("Audiencia guardada."); rescatarFoco(); }}
                onCerrar={() => { setAudienciaEnEdicion(null); rescatarFoco(); }}
              />
            ) : (
              <Audiencias
                audiencias={actual.audiencias} contactos={contactos}
                onEditar={(a) => { setAviso(""); setAudienciaEnEdicion(a); rescatarFoco(); }}
                onCrearCampana={(a) => {
                  setPestana("campanas");
                  abrirEditor(nuevaCampana({ nombre: `Campaña para ${a.nombre}`.slice(0, 80), audienciaIds: [a.id] }), null);
                }}
                onDuplicar={(a) => { setDeshacer(null); setEstado(duplicarAudiencia(actual, a.id, `aud_${crypto.randomUUID()}`)); setAviso("Audiencia duplicada."); }}
                onEliminar={(a) => {
                  const n = campanasQueUsan(actual.campanas, a.id).length;
                  const cambian = n ? ` ${n === 1 ? "Cambia 1 campaña" : `Cambian ${n} campañas`}.` : " Ninguna campaña cambia.";
                  aplicar(actual, eliminarAudiencia(actual, a.id), `Se eliminó «${a.nombre}».${cambian} Los contactos no se borran.`);
                }}
              />
            ),
          },
          {
            id: "historial",
            etiqueta: "Historial",
            clasePanel: "p-4 sm:p-6",
            contenido: (
              <Historial historial={actual.historial} filtro={filtroHistorial} onQuitarFiltro={() => { setFiltroHistorial(null); rescatarFoco(); }}
                abierta={simulacionAbierta} onAbrir={setSimulacionAbierta} />
            ),
          },
        ]}
      />
    </>
  );

  const contenido = (
    <>
      {/* Antes del contenido en el DOM: es lo siguiente a un Tab cuando la acción dejó el foco en `#contenido`. */}
      {deshacer && (
        <AvisoDeshacer
          pausable
          clave={deshacer.clave}
          mensaje={deshacer.mensaje}
          ocupado={false}
          onDeshacer={() => { deshacer.revertir(); setDeshacer(null); rescatarFoco(); }}
          onCerrar={() => { setDeshacer(null); rescatarFoco(); }}
        />
      )}
      <p data-campanas-simulacion className="sticky top-0 z-20 flex items-center justify-center gap-2 border-b border-warning-soft bg-warning-tint px-4 py-2 text-center text-[12.5px] text-warning-text">
        <FlaskConical className="h-4 w-4 shrink-0" aria-hidden />
        <span><strong>Simulación:</strong> no se envía nada, los contactos son ficticios y el historial se guarda solo en este navegador.</span>
      </p>
      {edicion ? (
        <EditorCampana
          key={edicion.borrador.id}
          campana={edicion.borrador}
          sinGuardar={edicion.borrador !== edicion.inicial || (edicion.guardada === null && edicion.borrador.audienciaIds.length > 0)}
          audiencias={estado.audiencias}
          contactos={contactos}
          ahora={AHORA_DEMO}
          aviso={aviso}
          onCambiar={cambiarBorrador}
          onGuardar={guardar}
          onMover={moverEnBorrador}
          onAudienciaDe={cambiarAudienciaDe}
          onSimulada={registrarSimulacion}
          onVolver={cerrarEditor}
        />
      ) : listas(estado)}
    </>
  );

  const dialogoReinicio = confirmarReinicio && (
    <ConfirmDialog
      titulo="¿Reiniciar la demo?"
      etiquetaConfirmar="Reiniciar"
      destructivo
      onCancelar={() => setConfirmarReinicio(false)}
      onConfirmar={() => {
        setEstado(estadoInicial());
        setAudienciaEnEdicion(null);
        setDeshacer(null);
        setFiltroHistorial(null);
        setSimulacionAbierta(null);
        setConfirmarReinicio(false);
        setAviso("Se restauraron los datos de ejemplo.");
      }}
    >
      Se borran las campañas, audiencias y el historial que creaste en este navegador.
    </ConfirmDialog>
  );

  const clases = "flex h-full flex-col overflow-y-auto focus-visible:outline-none [&>*]:shrink-0";

  if (enShell) {
    return (
      <>
        <section id="contenido" tabIndex={-1} aria-label="Campañas" data-desplazable className={clases}>
          {contenido}
        </section>
        {dialogoReinicio}
      </>
    );
  }

  return (
    <div className="app-marco min-h-dvh">
      <div className="app-escala sm:p-4">
        <main id="contenido" tabIndex={-1} data-desplazable className={`tarjeta mx-auto max-w-6xl max-sm:!rounded-none ${clases}`}>
          {contenido}
        </main>
      </div>
      {dialogoReinicio}
    </div>
  );
}
