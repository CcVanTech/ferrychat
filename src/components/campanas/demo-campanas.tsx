"use client";

import { useEffect, useState } from "react";
import { FlaskConical, Megaphone, Moon, Plus, RotateCcw, Sun } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Pestanas } from "@/components/ui/pestanas";
import { useResolvedTheme } from "@/components/use-theme";
import { CLAVE_DEMO, estadoInicial, leerEstado, type EstadoDemo } from "@/lib/campanas/almacen";
import { AHORA_DEMO, CONTACTOS, PLANTILLAS } from "@/lib/campanas/datos-ficticios";
import { contactosConHistorial, destinatariosDe, evaluarCampana, resumen } from "@/lib/campanas/motor";
import type { Audiencia, Campana, Simulacion } from "@/lib/campanas/tipos";
import { Audiencias } from "./audiencias";
import { EditorCampana } from "./editor-campana";
import { Historial } from "./historial";

type Pestana = "campanas" | "audiencias" | "historial";

const nuevaCampana = (): Campana => ({
  id: `cmp_${crypto.randomUUID()}`,
  nombre: "",
  mensaje: "Hola {{primer_nombre}}, ",
  audienciaIds: [],
  agregadosIds: [],
  quitadosIds: [],
  plantillaId: PLANTILLAS[0]!.id,
  fueraDeVentana: "plantilla",
  topeMensual: 2,
});

function upsert<T extends { id: string }>(lista: T[], item: T): T[] {
  return lista.some((x) => x.id === item.id) ? lista.map((x) => (x.id === item.id ? item : x)) : [...lista, item];
}

export function DemoCampanas({ enShell = false }: { enShell?: boolean } = {}) {
  const [estado, setEstado] = useState<EstadoDemo | null>(null);
  const [aviso, setAviso] = useState("");
  const [pestana, setPestana] = useState<Pestana>("campanas");
  const [enEdicion, setEnEdicion] = useState<Campana | null>(null);
  const [simulacionAbierta, setSimulacionAbierta] = useState<string | null>(null);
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

  function guardarCampana(campana: Campana) {
    setEstado((e) => e && { ...e, campanas: upsert(e.campanas, campana) });
  }

  function guardarAudiencia(audiencia: Audiencia) {
    setEstado((e) => e && { ...e, audiencias: upsert(e.audiencias, audiencia) });
  }

  function registrarSimulacion(simulacion: Simulacion) {
    setEstado((e) => e && { ...e, historial: [simulacion, ...e.historial] });
    setEnEdicion(null);
    setSimulacionAbierta(simulacion.id);
    setPestana("historial");
    setAviso("Simulación registrada en el historial. No se envió ningún mensaje.");
    // El editor y el diálogo desaparecen: el foco vuelve al contenido, no al <body>.
    requestAnimationFrame(() => document.getElementById("contenido")?.focus());
  }

  const contenidoPanel = enEdicion ? (
      <EditorCampana
        key={enEdicion.id}
        inicial={enEdicion}
        audiencias={estado.audiencias}
        contactos={contactos}
        ahora={AHORA_DEMO}
        onGuardar={guardarCampana}
        onGuardarAudiencia={guardarAudiencia}
        onSimulada={registrarSimulacion}
        onVolver={() => setEnEdicion(null)}
      />
    ) : (
      <Pestanas<Pestana>
        etiqueta="Secciones de Campañas"
        activa={pestana}
        onCambio={(p) => { setPestana(p); setAviso(""); }}
        pestanas={[
          {
            id: "campanas",
            etiqueta: "Campañas",
            contenido: (
              <section aria-label="Campañas" className="flex flex-col gap-3">
                <div className="flex justify-end">
                  <Button className="h-11" onClick={() => { setAviso(""); setEnEdicion(nuevaCampana()); }}>
                    <Plus className="h-4 w-4" aria-hidden /> Nueva campaña
                  </Button>
                </div>
                {estado.campanas.length === 0 && <EmptyState icon={Megaphone} title="Todavía no hay campañas" description="Crea la primera para ver cómo quedaría cada mensaje." />}
                <ul className="grid gap-[var(--hueco)] md:grid-cols-2">
                  {estado.campanas.map((campana) => {
                    const cuentas = resumen(evaluarCampana(contactos, { campana, audiencias: estado.audiencias, plantillas: PLANTILLAS, ahora: AHORA_DEMO }));
                    const simulaciones = estado.historial.filter((s) => s.campanaId === campana.id).length;
                    return (
                      <li key={campana.id} className="flex flex-col gap-3 rounded-xl border border-border-strong p-4">
                        <div className="flex items-start justify-between gap-2">
                          <h2 className="min-w-0 break-words font-semibold">{campana.nombre || "Sin nombre"}</h2>
                          <Badge variant="secondary">{simulaciones ? `Simulada ${simulaciones} ${simulaciones === 1 ? "vez" : "veces"}` : "Borrador"}</Badge>
                        </div>
                        <p className="line-clamp-2 text-[13px] text-text-2">{campana.mensaje}</p>
                        <p className="text-[13px] text-text-3">
                          Destinatarios: {destinatariosDe(campana, estado.audiencias, contactos).length} · {cuentas.textoLibre} texto libre · {cuentas.plantilla} plantilla · {cuentas.excluidos} excluidos
                        </p>
                        <Button variant="outline" className="h-11 self-start" onClick={() => { setAviso(""); setEnEdicion(campana); }}>
                          Editar<span className="sr-only"> {campana.nombre}</span>
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ),
          },
          {
            id: "audiencias",
            etiqueta: "Audiencias",
            contenido: (
              <Audiencias
                audiencias={estado.audiencias}
                contactos={contactos}
                onGuardar={guardarAudiencia}
              />
            ),
          },
          {
            id: "historial",
            etiqueta: "Historial",
            contenido: <Historial historial={estado.historial} abierta={simulacionAbierta} onAbrir={setSimulacionAbierta} />,
          },
        ]}
      />
    );

  const cuerpo = (
    <>
      <a href="#contenido" className="sr-only focus:not-sr-only focus:block focus:bg-background focus:p-3">Saltar al contenido</a>
      <div className="mx-auto flex max-w-6xl flex-col gap-[var(--hueco)] p-3 pb-10 sm:p-5">
        <header className="tarjeta flex flex-wrap items-start gap-3 p-4" data-campanas-simulacion>
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-tint text-brand-ink">
            <Megaphone className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1 basis-56">
            <h1 className="text-xl font-bold tracking-tight">Campañas</h1>
            <p className="text-[13px] text-text-2">Agrupa clientes, personaliza el mensaje y revisa quién lo recibiría.</p>
          </div>
          <div className="flex gap-2">
            {!enShell && (
              <Button variant="outline" className="h-11 w-11 px-0" onClick={alternarTema} aria-label={tema === "dark" ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}>
                {tema === "dark" ? <Sun className="h-4 w-4" aria-hidden /> : <Moon className="h-4 w-4" aria-hidden />}
              </Button>
            )}
            <Button variant="outline" className="h-11" onClick={() => setConfirmarReinicio(true)}>
              <RotateCcw className="h-4 w-4" aria-hidden /> Reiniciar demo
            </Button>
          </div>
          <p className="flex w-full items-start gap-2 rounded-lg border border-warning-soft bg-warning-tint px-3 py-2 text-[13px] text-warning-text">
            <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span><strong>Simulación.</strong> No envía mensajes ni se conecta con WhatsApp ni usa clientes reales. Todos los contactos son ficticios y el historial se guarda solo en este navegador.</span>
          </p>
        </header>

        <p role="status" aria-live="polite" className={aviso ? "tarjeta px-4 py-3 text-[13px] font-semibold" : "sr-only"}>{aviso}</p>

        {enShell ? (
          <section id="contenido" tabIndex={-1} aria-label="Campañas" className="tarjeta p-3 focus-visible:outline-none sm:p-5">
            {contenidoPanel}
          </section>
        ) : (
          <main id="contenido" tabIndex={-1} className="tarjeta p-3 focus-visible:outline-none sm:p-5">
            {contenidoPanel}
          </main>
        )}
      </div>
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
        setEnEdicion(null);
        setSimulacionAbierta(null);
        setConfirmarReinicio(false);
        setAviso("Se restauraron los datos de ejemplo.");
      }}
    >
      Se borran las campañas, audiencias y el historial que creaste en este navegador.
    </ConfirmDialog>
  );

  if (enShell) {
    return (
      <div className="h-full overflow-y-auto">
        {cuerpo}
        {dialogoReinicio}
      </div>
    );
  }

  return (
    <div className="app-marco min-h-dvh">
      <div className="app-escala overflow-y-auto">
        {cuerpo}
      </div>
      {dialogoReinicio}
    </div>
  );
}
