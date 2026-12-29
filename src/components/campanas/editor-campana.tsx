"use client";

import { useRef, useState } from "react";
import { ArrowLeft, Check, Eye, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { PLANTILLAS } from "@/lib/campanas/datos-ficticios";
import { destinatariosDe, evaluarDestinatario, problemasDeCampana, resumen } from "@/lib/campanas/motor";
import { quitarContactos, seleccionarContactos } from "@/lib/campanas/seleccion";
import type { Audiencia, Campana, Contacto, Simulacion } from "@/lib/campanas/tipos";
import { cn } from "@/lib/utils";
import { PasoAQuien, type FiltroPersonas } from "./paso-a-quien";
import { PasoMensaje } from "./paso-mensaje";
import { PasoRevisar } from "./paso-revisar";
import { VistaPrevia } from "./vista-previa";

const PASOS = ["A quién", "Mensaje", "Revisar"] as const;

/** El borrador vive fuera para que «Deshacer» pueda devolverlo a como estaba. */
export function EditorCampana({ campana, sinGuardar, audiencias, contactos, ahora, aviso, onCambiar, onGuardar, onMover, onAudienciaDe, onSimulada, onVolver }: {
  campana: Campana;
  sinGuardar: boolean;
  audiencias: Audiencia[];
  contactos: Contacto[];
  ahora: string;
  aviso: string;
  onCambiar: (campana: Campana) => void;
  onGuardar: () => void;
  onMover: (campana: Campana, mensaje: string) => void;
  onAudienciaDe: (audiencia: Audiencia, contacto: Contacto) => void;
  onSimulada: (simulacion: Simulacion) => void;
  onVolver: () => void;
}) {
  const [paso, setPaso] = useState(0);
  const [filtro, setFiltro] = useState<FiltroPersonas>("dentro");
  const [busqueda, setBusqueda] = useState("");
  const [verId, setVerId] = useState("");
  const [salir, setSalir] = useState(false);
  const previa = useRef<HTMLElement>(null);
  const raiz = useRef<HTMLDivElement>(null);
  /** Dónde estaba quien pidió «Ver mensaje», para volver ahí. */
  const regreso = useRef<{ foco: HTMLElement | null; top: number }>({ foco: null, top: 0 });

  const contexto = { campana, plantillas: PLANTILLAS, ahora };
  const porContacto = new Map(contactos.map((c) => [c.id, evaluarDestinatario(c, contexto)]));
  const destinatarios = destinatariosDe(campana, audiencias, contactos);
  const dentro = new Set(destinatarios.map((c) => c.id));
  const resultados = destinatarios.map((c) => porContacto.get(c.id)!);
  const cuentas = resumen(resultados);
  const reciben = cuentas.textoLibre + cuentas.plantilla;
  const problemas = problemasDeCampana(campana, resultados);
  const elegido = contactos.find((c) => c.id === verId) ?? destinatarios[0] ?? contactos[0]!;

  const desplazable = () => raiz.current?.closest<HTMLElement>("[data-desplazable]");

  function irAPrevia() {
    regreso.current = { foco: document.activeElement as HTMLElement | null, top: desplazable()?.scrollTop ?? 0 };
    // En escritorio la vista previa ya está a la vista: solo recibe el foco.
    previa.current?.scrollIntoView({ block: "nearest" });
    previa.current?.focus({ preventScroll: true });
  }

  function volverDePrevia() {
    const { foco, top } = regreso.current;
    desplazable()?.scrollTo({ top });
    (foco?.isConnected ? foco : document.getElementById("paso-actual"))?.focus({ preventScroll: true });
  }

  function ver(id: string, ir: boolean) {
    setVerId(id);
    if (ir) requestAnimationFrame(irAPrevia);
  }

  function irAPaso(n: number) {
    setPaso(n);
    requestAnimationFrame(() => {
      desplazable()?.scrollTo({ top: 0 });
      document.getElementById("paso-actual")?.focus({ preventScroll: true });
    });
  }

  function mover(ids: string[], agregar: boolean) {
    const siguiente = (agregar ? seleccionarContactos : quitarContactos)(campana, ids, audiencias);
    const quien = ids.length === 1 ? (contactos.find((c) => c.id === ids[0])?.nombre ?? "") : `${ids.length} personas`;
    const verbo = agregar ? (ids.length === 1 ? "entró a" : "entraron a") : ids.length === 1 ? "salió de" : "salieron de";
    onMover(siguiente, `${quien} ${verbo} la campaña.`);
  }

  function simular() {
    onSimulada({
      id: `sim_${crypto.randomUUID()}`,
      campanaId: campana.id,
      nombreCampana: campana.nombre,
      fecha: new Date().toISOString(),
      resultados,
    });
  }

  return (
    <div ref={raiz} className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b px-2 py-2 sm:px-4">
        <Button variant="ghost" className="h-11 w-11 px-0" aria-label="Volver a Campañas" onClick={() => (sinGuardar ? setSalir(true) : onVolver())}>
          <ArrowLeft className="h-5 w-5" aria-hidden />
        </Button>
        <h1 className="sr-only">Editar campaña</h1>
        <input
          aria-label="Nombre de la campaña"
          placeholder="Nombre de la campaña"
          maxLength={80}
          value={campana.nombre}
          onChange={(e) => onCambiar({ ...campana, nombre: e.target.value })}
          className="h-11 min-w-0 flex-1 basis-40 rounded-lg border border-transparent bg-transparent px-2 text-lg font-bold tracking-tight hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <Button variant="outline" className="ml-auto h-11" onClick={onGuardar}>
          <span>Guardar<span className="max-sm:sr-only"> borrador</span></span>
        </Button>
      </header>
      {aviso && <p role="status" className="border-b px-4 py-2 text-[13px] font-semibold">{aviso}</p>}
      <nav aria-label="Pasos" className="flex gap-1 border-b px-2 sm:px-6">
        {PASOS.map((titulo, i) => (
          <button
            key={titulo}
            type="button"
            id={i === paso ? "paso-actual" : undefined}
            aria-current={i === paso ? "step" : undefined}
            onClick={() => irAPaso(i)}
            className={cn(
              "inline-flex min-h-12 items-center gap-2 border-b-[3px] px-2 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3",
              i === paso ? "border-primary text-foreground" : "border-transparent text-text-3 hover:text-foreground",
            )}
          >
            <span aria-hidden className={cn(
              "grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full border text-xs",
              i === paso ? "border-primary bg-primary text-primary-foreground" : i < paso ? "border-success bg-success-tint text-success-text" : "border-border-strong",
            )}>
              {i < paso ? <Check className="h-3 w-3" /> : i + 1}
            </span>
            {titulo}
          </button>
        ))}
      </nav>

      <div className="grid flex-1 content-start lg:grid-cols-[minmax(0,1fr)_340px] lg:content-stretch">
        <section aria-label={PASOS[paso]} className="min-w-0 p-4 sm:p-6">
          {paso === 0 && (
            <PasoAQuien
              campana={campana} audiencias={audiencias} contactos={contactos} dentro={dentro} resultados={porContacto}
              filtro={filtro} onFiltro={setFiltro} busqueda={busqueda} onBusqueda={setBusqueda}
              onCambiar={onCambiar} onMover={mover} onAudienciaDe={onAudienciaDe} onVer={ver}
            />
          )}
          {paso === 1 && <PasoMensaje campana={campana} onCambiar={onCambiar} />}
          {paso === 2 && <PasoRevisar campana={campana} contactos={contactos} resultados={resultados} problemas={problemas} />}
        </section>
        <div className="min-w-0 border-t bg-subtle p-4 sm:p-5 lg:border-l lg:border-t-0">
          <aside ref={previa} tabIndex={-1} aria-label="Vista previa" className="scroll-mb-28 scroll-mt-16 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:sticky lg:top-14">
            <VistaPrevia
              dentro={destinatarios}
              fuera={contactos.filter((c) => !dentro.has(c.id))}
              elegido={elegido}
              resultado={porContacto.get(elegido.id)!}
              onElegir={setVerId}
              onVolver={volverDePrevia}
            />
          </aside>
        </div>
      </div>

      <footer className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t bg-background px-4 py-3 sm:px-6">
        <p role="status" className="text-[13px] text-text-2">
          <strong className="text-[15px] text-foreground">{reciben}</strong> de {cuentas.total} la recibirían
        </p>
        <div className="ml-auto flex flex-wrap justify-end gap-2">
          <Button variant="ghost" className="h-11 lg:hidden" onClick={irAPrevia}>
            <Eye className="h-4 w-4" aria-hidden /> Ver mensaje
          </Button>
          {paso > 0 && <Button variant="outline" className="h-11" onClick={() => irAPaso(paso - 1)}>Atrás</Button>}
          {paso < 2
            ? <Button key="continuar" className="h-11" onClick={() => irAPaso(paso + 1)}>Continuar</Button>
            : (
              <Button key="simular" className="h-11" disabled={problemas.length > 0} aria-describedby={problemas.length ? "problemas-campana" : undefined} onClick={simular}>
                <FlaskConical className="h-4 w-4" aria-hidden /> Simular
              </Button>
            )}
        </div>
      </footer>

      {salir && (
        <ConfirmDialog titulo="¿Salir sin guardar?" etiquetaConfirmar="Descartar cambios" destructivo onCancelar={() => setSalir(false)} onConfirmar={onVolver}>
          Los cambios de esta campaña se perderán.
        </ConfirmDialog>
      )}
    </div>
  );
}
