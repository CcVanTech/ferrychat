"use client";

import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { ArrowLeft, FlaskConical } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { alternarValor, ChipFiltro, GrupoChipsFiltro } from "@/components/ui/chip-filtro";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { PLANTILLAS } from "@/lib/campanas/datos-ficticios";
import { coincideContacto } from "@/lib/campanas/marcas";
import { destinatariosDe, evaluarDestinatario, problemasDeCampana, resumen, VARIABLES } from "@/lib/campanas/motor";
import { alternarAudiencia, asignarSegmentos, inclusionDe, quitarContactos, seleccionarContactos, type Inclusion } from "@/lib/campanas/seleccion";
import type { Audiencia, Campana, Contacto, Simulacion } from "@/lib/campanas/tipos";
import { BarraMarcas } from "./barra-marcas";
import { EstadoDestinatario } from "./estado-destinatario";
import { SegmentosContacto } from "./segmentos-contacto";
import { useEscapeSinFoco } from "@/components/lista/use-escape-sin-foco";
import { TarjetaContacto } from "./tarjeta-contacto";
import { VistaPrevia } from "./vista-previa";

type FiltroEstado = "todos" | "incluidos" | "elegibles" | "excluidos";

function textoInclusion(inclusion: Inclusion): string {
  if (inclusion.tipo === "segmento") return `En la campaña · por ${inclusion.nombres.join(", ")}`;
  if (inclusion.tipo === "a_mano") return "En la campaña · añadido a mano";
  if (inclusion.tipo === "quitado") return "Fuera · quitado a mano";
  return "Fuera de la campaña";
}

export function EditorCampana({ inicial, audiencias, contactos, ahora, onGuardar, onGuardarAudiencia, onSimulada, onVolver }: {
  inicial: Campana;
  audiencias: Audiencia[];
  contactos: Contacto[];
  ahora: string;
  onGuardar: (campana: Campana) => void;
  onGuardarAudiencia: (audiencia: Audiencia) => void;
  onSimulada: (simulacion: Simulacion) => void;
  onVolver: () => void;
}) {
  const [campana, setCampana] = useState(inicial);
  const [guardada, setGuardada] = useState(inicial);
  const [busqueda, setBusqueda] = useState("");
  const [segmento, setSegmento] = useState("");
  const [ciudad, setCiudad] = useState("");
  const [filtroEstado, setFiltroEstado] = useState<FiltroEstado>("todos");
  const [previaId, setPreviaId] = useState("");
  const [dialogo, setDialogo] = useState<"simular" | "salir" | null>(null);
  const [aviso, setAviso] = useState("");
  const [marcados, setMarcados] = useState<string[]>([]);
  const [segmentosDe, setSegmentosDe] = useState<Contacto | null>(null);
  const zonaSeleccion = useRef<HTMLFieldSetElement>(null);
  const barra = useRef<HTMLDivElement>(null);

  /** Sale del modo selección. El foco va a la barra, que no desaparece. */
  function salirDeSeleccion() {
    setMarcados([]);
    barra.current?.focus();
  }
  useEscapeSinFoco(marcados.length > 0, salirDeSeleccion, zonaSeleccion);
  /** Escape dentro de la zona: respeta campos, menús y diálogos; la casilla y el cuerpo sí salen. */
  function alEscapeEnZona(ev: ReactKeyboardEvent<HTMLElement>) {
    if (marcados.length === 0 || ev.key !== "Escape" || ev.defaultPrevented) return;
    if (document.querySelector('[aria-modal="true"]')) return;
    const origen = ev.target instanceof Element ? ev.target : null;
    if (origen?.closest('input:not([type="checkbox"]), select, textarea, [role="menu"]')) return;
    ev.preventDefault();
    ev.stopPropagation();
    salirDeSeleccion();
  }

  function aplicarMarcas(aplicar: typeof seleccionarContactos, ids: readonly string[]) {
    setCampana((c) => aplicar(c, ids, audiencias));
    setAviso("");
    salirDeSeleccion();
  }

  const cambiar = (parcial: Partial<Campana>) => { setCampana((c) => ({ ...c, ...parcial })); setAviso(""); };
  const sinGuardar = campana !== guardada;

  const contexto = { campana, audiencias, plantillas: PLANTILLAS, ahora };
  const porContacto = new Map(contactos.map((c) => [c.id, evaluarDestinatario(c, contexto)]));
  const destinatarios = destinatariosDe(campana, audiencias, contactos);
  const seleccionados = new Set(destinatarios.map((c) => c.id));
  const resultados = destinatarios.map((c) => porContacto.get(c.id)!);
  const cuentas = resumen(resultados);
  const problemas = problemasDeCampana(campana, resultados);
  const ciudades = [...new Set(contactos.flatMap((c) => (c.ciudad ? [c.ciudad] : [])))].sort((a, b) => a.localeCompare(b, "es"));

  const visibles = contactos.filter((c) => {
    if (!coincideContacto(c, busqueda)) return false;
    if (segmento && !audiencias.find((a) => a.id === segmento)?.contactoIds.includes(c.id)) return false;
    if (ciudad && c.ciudad !== ciudad) return false;
    if (filtroEstado === "incluidos") return seleccionados.has(c.id);
    if (filtroEstado === "elegibles") return porContacto.get(c.id)!.estado !== "excluido";
    if (filtroEstado === "excluidos") return porContacto.get(c.id)!.estado === "excluido";
    return true;
  });
  const idsVisibles = visibles.map((c) => c.id);

  function insertarVariable(variable: string) {
    const campo = document.getElementById("mensaje-campana") as HTMLTextAreaElement | null;
    const desde = campo?.selectionStart ?? campana.mensaje.length;
    const hasta = campo?.selectionEnd ?? desde;
    const marca = `{{${variable}}}`;
    cambiar({ mensaje: campana.mensaje.slice(0, desde) + marca + campana.mensaje.slice(hasta) });
    requestAnimationFrame(() => {
      campo?.focus();
      campo?.setSelectionRange(desde + marca.length, desde + marca.length);
    });
  }

  function guardar() {
    onGuardar(campana);
    setGuardada(campana);
    setAviso("Campaña guardada en este navegador.");
  }

  function simular() {
    onGuardar(campana);
    onSimulada({
      id: `sim_${crypto.randomUUID()}`,
      campanaId: campana.id,
      nombreCampana: campana.nombre,
      fecha: new Date().toISOString(),
      resultados,
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" className="h-11" onClick={() => (sinGuardar ? setDialogo("salir") : onVolver())}>
          <ArrowLeft className="h-4 w-4" aria-hidden /> Volver
        </Button>
        <h2 className="text-lg font-bold">Editar campaña</h2>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-6">
          <div>
            <Label htmlFor="nombre-campana">Nombre de la campaña</Label>
            <Input id="nombre-campana" className="mt-1 h-11" maxLength={80} value={campana.nombre} onChange={(e) => cambiar({ nombre: e.target.value })} />
          </div>

          <fieldset ref={zonaSeleccion} className="min-w-0" onKeyDown={alEscapeEnZona}>
            <legend className="mb-2 font-semibold">1. Destinatarios</legend>
            <div role="group" aria-label="Audiencias incluidas" className="flex flex-wrap gap-2">
              {audiencias.map((a) => (
                <ChipFiltro key={a.id} marcado={campana.audienciaIds.includes(a.id)} onClick={() => { setCampana((c) => alternarAudiencia(c, a)); setAviso(""); }}>
                  {a.nombre} ({a.contactoIds.length})
                </ChipFiltro>
              ))}
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <Input type="search" className="h-11" aria-label="Buscar contacto por nombre, teléfono o ciudad" placeholder="Nombre, teléfono o ciudad" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
              <Select className="[&_select]:h-11" aria-label="Filtrar por segmento" value={segmento} onChange={(e) => setSegmento(e.target.value)}>
                <option value="">Todos los segmentos</option>
                {audiencias.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
              </Select>
              <Select className="[&_select]:h-11" aria-label="Filtrar por ciudad" value={ciudad} onChange={(e) => setCiudad(e.target.value)}>
                <option value="">Todas las ciudades</option>
                {ciudades.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
              <Select className="[&_select]:h-11" aria-label="Filtrar por estado" value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value as FiltroEstado)}>
                <option value="todos">Todos los contactos</option>
                <option value="incluidos">En la campaña</option>
                <option value="elegibles">Podrían recibirlo</option>
                <option value="excluidos">Quedarían excluidos</option>
              </Select>
            </div>
            <BarraMarcas barra={barra} marcados={marcados} visibles={idsVisibles} onMarcados={setMarcados} onCancelar={salirDeSeleccion}>
              <Button className="h-11" disabled={!marcados.length} onClick={() => aplicarMarcas(seleccionarContactos, marcados)}>Incluir en la campaña</Button>
              <Button variant="outline" className="h-11" disabled={!marcados.length} onClick={() => aplicarMarcas(quitarContactos, marcados)}>Quitar de la campaña</Button>
            </BarraMarcas>
            <p className="mt-2 text-[13px] font-semibold" role="status">Destinatarios de la campaña, sin duplicados: {seleccionados.size}</p>
            <ul className="mt-2 grid max-h-[28rem] gap-2 overflow-y-auto p-1 sm:grid-cols-2">
              {visibles.map((contacto) => {
                const incluido = seleccionados.has(contacto.id);
                return (
                  <TarjetaContacto
                    key={contacto.id}
                    contacto={contacto}
                    audiencias={audiencias}
                    marcado={marcados.includes(contacto.id)}
                    enSeleccion={marcados.length > 0}
                    onAlternar={() => setMarcados((m) => alternarValor(m, contacto.id))}
                    acciones={[
                      incluido
                        ? { etiqueta: "Quitar de la campaña", alElegir: () => { setCampana((c) => quitarContactos(c, [contacto.id], audiencias)); setAviso(""); } }
                        : { etiqueta: "Incluir en la campaña", alElegir: () => { setCampana((c) => seleccionarContactos(c, [contacto.id], audiencias)); setAviso(""); } },
                      { etiqueta: "Editar segmentos", alElegir: () => setSegmentosDe(contacto) },
                      ...(incluido ? [{ etiqueta: "Ver su mensaje", alElegir: () => setPreviaId(contacto.id) }] : []),
                    ]}
                  >
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      <Badge variant={incluido ? "default" : "outline"}>{textoInclusion(inclusionDe(campana, contacto.id, audiencias))}</Badge>
                      <EstadoDestinatario resultado={porContacto.get(contacto.id)!} />
                    </div>
                  </TarjetaContacto>
                );
              })}
            </ul>
            {visibles.length === 0 && <p className="py-4 text-center text-[13px] text-text-3">Ningún contacto coincide con los filtros.</p>}
          </fieldset>

          <fieldset className="min-w-0">
            <legend className="mb-2 font-semibold">3. Reglas de envío simulado</legend>
            <p className="mb-2 text-[13px] text-text-2">Siempre se excluye a quien pidió la baja o no dio consentimiento promocional.</p>
            <p className="mb-1.5 text-sm font-medium">Fuera de la ventana de 24 h</p>
            <GrupoChipsFiltro
              etiqueta="Fuera de la ventana de 24 h"
              opciones={[{ valor: "plantilla", etiqueta: "Usar plantilla" }, { valor: "omitir", etiqueta: "Omitir contacto" }]}
              valor={campana.fueraDeVentana}
              onCambio={(v) => v && cambiar({ fueraDeVentana: v })}
            />
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {campana.fueraDeVentana === "plantilla" && (
                <div>
                  <Label htmlFor="plantilla-campana">Plantilla simulada</Label>
                  <Select id="plantilla-campana" className="mt-1 [&_select]:h-11" value={campana.plantillaId} onChange={(e) => cambiar({ plantillaId: e.target.value })}>
                    {PLANTILLAS.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                  </Select>
                  <p className="mt-1 text-xs text-text-3">{PLANTILLAS.find((p) => p.id === campana.plantillaId)?.cuerpo}</p>
                </div>
              )}
              <div>
                <Label htmlFor="tope-campana">Máximo por contacto en 30 días</Label>
                <Select id="tope-campana" className="mt-1 [&_select]:h-11" value={campana.topeMensual} onChange={(e) => cambiar({ topeMensual: Number(e.target.value) })}>
                  {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} {n === 1 ? "campaña" : "campañas"}</option>)}
                </Select>
                <p className="mt-1 text-xs text-text-3">Cuenta también las simulaciones guardadas aquí. Es una política propia, no un límite de Meta.</p>
              </div>
            </div>
          </fieldset>
        </div>

        <aside className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-3 lg:max-h-[calc(100dvh/var(--escala)-1.5rem)] lg:self-start lg:overflow-y-auto lg:p-1">
          <fieldset className="min-w-0">
            <legend className="mb-2 font-semibold">2. Mensaje</legend>
            <Label htmlFor="mensaje-campana">Texto para quienes tienen la ventana de 24 h abierta</Label>
            <Textarea id="mensaje-campana" rows={4} maxLength={1024} className="mt-1" value={campana.mensaje} onChange={(e) => cambiar({ mensaje: e.target.value })} />
            <div role="group" aria-label="Insertar variable" className="mt-2 flex flex-wrap gap-2">
              {VARIABLES.map((v) => (
                <Button key={v} variant="outline" className="h-11 font-mono text-xs" onClick={() => insertarVariable(v)}>{`{{${v}}}`}</Button>
              ))}
            </div>
          </fieldset>
          <VistaPrevia resultados={resultados} elegidoId={previaId} onElegir={setPreviaId} />
          <dl className="grid grid-cols-3 gap-2 text-center">
            {([["Texto libre", cuentas.textoLibre], ["Plantilla", cuentas.plantilla], ["Excluidos", cuentas.excluidos]] as const).map(([titulo, n]) => (
              <div key={titulo} className="rounded-lg border p-2">
                <dt className="text-xs text-text-3">{titulo}</dt>
                <dd className="text-lg font-bold">{n}</dd>
              </div>
            ))}
          </dl>
          {problemas.length > 0 && (
            <ul id="problemas-campana" className="list-disc rounded-lg border border-danger-soft bg-danger-tint py-2 pl-7 pr-3 text-[13px] text-danger-text">
              {problemas.map((p) => <li key={p}>{p}</li>)}
            </ul>
          )}
          <Button className="h-11" disabled={problemas.length > 0} aria-describedby={problemas.length ? "problemas-campana" : undefined} onClick={() => setDialogo("simular")}>
            <FlaskConical className="h-4 w-4" aria-hidden /> Simular envío
          </Button>
          <Button variant="outline" className="h-11" onClick={guardar}>Guardar borrador</Button>
          <p role="status" className="text-center text-[13px] font-semibold text-success-text">{aviso}</p>
        </aside>
      </div>

      {segmentosDe && (
        <SegmentosContacto
          contacto={segmentosDe}
          audiencias={audiencias}
          onCerrar={() => setSegmentosDe(null)}
          onGuardar={(ids) => {
            asignarSegmentos(audiencias, segmentosDe.id, ids).filter((a, n) => a !== audiencias[n]).forEach(onGuardarAudiencia);
            setSegmentosDe(null);
            setAviso(`Segmentos de ${segmentosDe.nombre} actualizados.`);
          }}
        />
      )}
      {dialogo === "simular" && (
        <ConfirmDialog titulo="Confirmar simulación" etiquetaConfirmar="Registrar simulación" onCancelar={() => setDialogo(null)} onConfirmar={simular}>
          <p><strong>No se enviará ningún mensaje.</strong> Se anotará en el historial local lo que habría pasado:</p>
          <ul className="mt-2 list-disc pl-5">
            <li>{cuentas.textoLibre} recibirían el texto libre</li>
            <li>{cuentas.plantilla} recibirían la plantilla simulada</li>
            <li>{cuentas.excluidos} quedarían excluidos</li>
          </ul>
        </ConfirmDialog>
      )}
      {dialogo === "salir" && (
        <ConfirmDialog titulo="¿Salir sin guardar?" etiquetaConfirmar="Descartar cambios" destructivo onCancelar={() => setDialogo(null)} onConfirmar={onVolver}>
          Los cambios de esta campaña se perderán.
        </ConfirmDialog>
      )}
    </div>
  );
}
