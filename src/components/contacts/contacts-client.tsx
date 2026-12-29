"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Download, LayoutGrid, MessageSquareText, Phone, Search, Table2, Upload, UserPlus, Users,
} from "lucide-react";
import type { ContactDto } from "@/lib/types";
import { CAMBIO_DE_COBRO } from "@/lib/cobro";
import { etiquetaOrigen } from "@/lib/contacto-directorio";
import { formatPhone } from "@/lib/utils";
import { formatMoneyCents } from "@/lib/money";
import {
  chipsDeFiltrosContactos, consultaDirectorioApi, contarFiltrosContactos,
  escribirEstadoDirectorio, leerEstadoDirectorio, limpiarFiltrosContactos, quitarFiltroContacto,
  type ChipFiltroActivo, type EstadoDirectorio, type PrioridadFiltro,
} from "@/lib/contactos-paginacion";
import { guardarVistaContactos, leerVistaContactos, type VistaContactos } from "@/lib/contactos-vista";
import { ContactAvatar } from "@/components/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useDiferido } from "@/components/ui/skeleton";
import { EsqueletoContactosLista } from "@/components/lista/esqueletos";
import { BarraListado } from "@/components/lista/barra-listado";
import { PopoverFiltros } from "@/components/ui/popover-filtros";
import { ChipFiltro, GrupoChipsFiltro } from "@/components/ui/chip-filtro";
import { ConmutadorVista, type OpcionDeVista } from "@/components/lista/conmutador-vista";
import { PiePaginacion } from "@/components/lista/pie-paginacion";
import { Tooltip } from "@/components/ui/tooltip";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SOURCE_LABELS } from "@/server/contact-source";
import { PriorityBadge } from "@/components/pipeline/priority-picker";
import { buscarContactos, pareceDocumento, sinNombreDeCampo } from "@/lib/datos-contacto";
import { IMPORT_MAX_ROWS } from "@/lib/contact-import";
import {
  AvisoRepetida, CamposDatosContacto, cambiosDeDatos, valoresDeDatos, type Repetida, type ValoresDatos,
} from "./datos-contacto";
import { ImportContactsDialog } from "./import-contacts-dialog";
import { NewContactDialog } from "./new-contact-dialog";
import { StartConversation } from "./start-conversation";
import { ContactoPanel } from "./contacto-panel";
import { MenuContacto, type AccionesDeContacto } from "./menu-contacto";
import { DialogoPrivacidad } from "@/components/privacidad/dialogo-privacidad";
import { cn } from "@/lib/utils";

type ContactoDirectorio = ContactDto & { ciudad?: string | null; pedidos?: number };

type RespuestaDirectorioPagina = {
  contacts: ContactoDirectorio[];
  currency: string;
  total: number;
  totalGeneral: number;
  pagina: number;
  paginas: number;
  desde: number;
  hasta: number;
};

type Datos = RespuestaDirectorioPagina & { clave: string };

const OPCIONES_DE_VISTA: ReadonlyArray<OpcionDeVista<VistaContactos>> = [
  ["tarjetas", "Tarjetas", LayoutGrid],
  ["tabla", "Tabla", Table2],
];

export function ContactsClient({
  pedidos = false,
  agenteIa = false,
  consentimiento,
  puedeVerSaldo,
  puedeEnviarPlantilla = true,
  puedePrivacidad = false,
  puedeExportar = false,
}: {
  /** 133 — `contactos.exportar`. */
  puedeExportar?: boolean;
  pedidos?: boolean;
  /** 2.2 — Módulo de agente de IA activado: sin él no hay «Sin agente» ni pausa de IA. */
  agenteIa?: boolean;
  consentimiento: { ver: boolean; editar: boolean };
  /** 119 — Ver/filtrar saldo requiere `pedidos.ver`; por defecto, lo mismo que Pedidos. */
  puedeVerSaldo?: boolean;
  /** 119 — `conversaciones.responder`: abrir el diálogo de plantilla. */
  puedeEnviarPlantilla?: boolean;
  /** 118 — Propietario/Administrador: mostrar acciones de privacidad. */
  puedePrivacidad?: boolean;
}) {
  const [inicial, setInicial] = useState<EstadoDirectorio | null>(null);
  useEffect(() => {
    setInicial(leerEstadoDirectorio(window.location.search));
  }, []);
  if (!inicial) {
    return (
      <div className="flex h-full min-h-0 flex-1 items-center justify-center p-6">
        <EsqueletoContactosLista texto="Cargando contactos…" />
      </div>
    );
  }
  const verSaldo = puedeVerSaldo ?? pedidos;
  const saneado = verSaldo ? inicial : { ...inicial, conSaldo: false };
  return (
    <DirectorioContactos
      inicial={saneado}
      pedidos={pedidos}
      agenteIa={agenteIa}
      consentimiento={consentimiento}
      verSaldo={verSaldo}
      puedeEnviarPlantilla={puedeEnviarPlantilla}
      puedePrivacidad={puedePrivacidad}
      puedeExportar={puedeExportar}
    />
  );
}

function DirectorioContactos({
  inicial,
  pedidos,
  agenteIa,
  consentimiento,
  verSaldo,
  puedeEnviarPlantilla,
  puedePrivacidad,
  puedeExportar,
}: {
  puedeExportar: boolean;
  inicial: EstadoDirectorio;
  pedidos: boolean;
  agenteIa: boolean;
  consentimiento: { ver: boolean; editar: boolean };
  verSaldo: boolean;
  puedeEnviarPlantilla: boolean;
  puedePrivacidad: boolean;
}) {
  const router = useRouter();
  const [estado, setEstado] = useState<EstadoDirectorio>(inicial);
  const [stages, setStages] = useState<string[]>([]);
  const [vista, setVista] = useState<VistaContactos>("tabla");
  const [datos, setDatos] = useState<Datos | null>(null);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState(false);
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState<ContactoDirectorio | null>(null);
  const [creando, setCreando] = useState(false);
  const [importando, setImportando] = useState(false);
  const [escribiendo, setEscribiendo] = useState<ContactoDirectorio | null>(null);
  const [panel, setPanel] = useState<{ contacto: ContactoDirectorio; pestana: "detalles" | "pedidos" } | null>(null);
  const [panelVisible, setPanelVisible] = useState(false);
  function mostrarPanel(p: { contacto: ContactoDirectorio; pestana: "detalles" | "pedidos" }) {
    setPanel(p);
    setPanelVisible(true);
  }
  const [privacidad, setPrivacidad] = useState<string | null>(null);
  const retornoPrivacidad = useRef<HTMLElement | null>(null);
  const retornoPanel = useRef<HTMLElement | null>(null);
  const secuencia = useRef(0);
  const esqueletoVisible = useDiferido(datos === null && cargando);

  // La vista elegida es una preferencia del navegador; llega tras montar (sin desajuste de hidratación).
  useEffect(() => { setVista(leerVistaContactos()); }, []);
  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/pipeline/stages").catch(() => null);
      if (!res?.ok) return;
      const data = (await res.json()) as { stages: { name: string }[] };
      setStages(data.stages.map((s) => s.name));
    })();
  }, []);

  const filtros = useMemo(() => ({
    q: estado.q,
    stage: estado.stage,
    priority: estado.priority,
    conSaldo: verSaldo ? estado.conSaldo : false,
    incluirArchivados: estado.incluirArchivados,
  }), [estado.q, estado.stage, estado.priority, estado.conSaldo, estado.incluirArchivados, verSaldo]);

  const params = useMemo(() => {
    const p = new URLSearchParams(consultaDirectorioApi(filtros));
    p.set("page", String(estado.pagina));
    return p.toString();
  }, [filtros, estado.pagina]);
  const clave = `${params}|${version}`;

  // Página/filtros viven en la URL: recargar o volver los conserva. `replaceState` no ensucia el historial.
  useEffect(() => {
    const url = new URL(window.location.href);
    // 133 — Una búsqueda que puede ser una cédula no se guarda en la dirección.
    const qs = escribirEstadoDirectorio(pareceDocumento(estado.q) ? { ...estado, q: "" } : estado);
    url.search = qs ? `?${qs}` : "";
    window.history.replaceState(window.history.state, "", url);
  }, [estado]);

  // Atrás/adelante del navegador dentro de la misma pantalla.
  useEffect(() => {
    const alVolver = () => {
      const leido = leerEstadoDirectorio(window.location.search);
      setEstado({ ...leido, conSaldo: verSaldo ? leido.conSaldo : false });
    };
    window.addEventListener("popstate", alVolver);
    return () => window.removeEventListener("popstate", alVolver);
  }, [verSaldo]);

  const recargar = useCallback(() => setVersion((v) => v + 1), []);

  // Única lectura del directorio: descarta respuestas viejas y conserva las filas anteriores atenuadas.
  useEffect(() => {
    const ctrl = new AbortController();
    const mia = ++secuencia.current;
    setCargando(true);
    setErrorCarga(false);
    void (async () => {
      try {
        const res = await buscarContactos(new URLSearchParams(params), { signal: ctrl.signal, cache: "no-store" });
        if (mia !== secuencia.current) return;
        if (!res.ok) throw new Error("respuesta");
        const data = await res.json().catch(() => null) as RespuestaDirectorioPagina | null;
        if (mia !== secuencia.current) return;
        if (!data || !Array.isArray(data.contacts) || typeof data.total !== "number") throw new Error("forma");
        setDatos({ ...data, clave } as Datos);
        setCargando(false);
        setErrorCarga(false);
        setEstado((actual) =>
          actual.pagina !== data.pagina ? { ...actual, pagina: data.pagina } : actual
        );
      } catch (err) {
        if (ctrl.signal.aborted || mia !== secuencia.current) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setCargando(false);
        setErrorCarga(true);
      }
    })();
    return () => { ctrl.abort(); };
    // `clave` resume params + version; params se calcula de estado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);

  // Cambios de cobro (abonos, anulaciones, devoluciones) refrescan saldos y filas.
  useEffect(() => {
    if (!pedidos) return;
    const actualizar = () => recargar();
    window.addEventListener(CAMBIO_DE_COBRO, actualizar);
    return () => window.removeEventListener(CAMBIO_DE_COBRO, actualizar);
  }, [pedidos, recargar]);

  const desfasado = datos !== null && datos.clave !== clave;
  const obsoleto = datos !== null && (cargando || desfasado);
  const contacts = datos?.contacts ?? [];
  const totalFiltrado = datos?.total ?? 0;
  const totalGeneral = datos?.totalGeneral ?? 0;
  const paginaServida = datos?.pagina ?? estado.pagina;
  const cargado = datos !== null;

  const contactosConFiltros = Boolean(
    estado.q.trim() || estado.stage || estado.priority.length || estado.conSaldo || estado.incluirArchivados
  );
  const chips = chipsDeFiltrosContactos(filtros);
  const nFiltros = contarFiltrosContactos(filtros);

  function actualizarFiltros(cambio: Partial<EstadoDirectorio>) {
    setEstado((actual) => ({ ...actual, ...cambio, pagina: 1 }));
  }
  function irA(pagina: number) {
    setEstado((actual) => ({ ...actual, pagina: Math.max(1, Math.floor(pagina)) }));
  }
  function cambiarVista(siguiente: VistaContactos) {
    setVista(siguiente);
    guardarVistaContactos(siguiente);
  }
  function limpiarTodo() {
    setEstado({ ...limpiarFiltrosContactos(), q: "", pagina: 1, ...(!verSaldo ? { conSaldo: false } : {}) });
  }
  function quitarChip(chip: ChipFiltroActivo) {
    setEstado((actual) => ({
      ...actual,
      ...quitarFiltroContacto({ ...filtros }, chip.clave),
      pagina: 1,
    }));
  }
  // Al pasar de saldo no permitido, nunca se queda en el estado local.
  const estadoVisible = !verSaldo && estado.conSaldo ? { ...estado, conSaldo: false } : estado;

  // La ficha abierta sobrevive a cambiar de página: usa el contacto actual si sigue en la página,
  // y si no, la última copia con la que se abrió (nunca se cierra sola).
  const contactoAbierto = panel ? (datos?.contacts.find((c) => c.id === panel.contacto.id) ?? panel.contacto) : undefined;

  async function patch(id: string, body: Record<string, unknown>) {
    await fetch(`/api/contacts/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    recargar();
  }

  const [exportando, setExportando] = useState(false);
  const [errorExportar, setErrorExportar] = useState("");
  async function exportar() {
    setExportando(true); setErrorExportar("");
    const r = await fetch("/api/contacts/export.csv", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify(Object.fromEntries(new URLSearchParams(consultaDirectorioApi(filtros)))),
    }).catch(() => null);
    const archivo = r?.ok ? await r.blob().catch(() => null) : null;
    setExportando(false);
    if (!archivo) { setErrorExportar("No se pudo exportar."); return; }
    const enlace = document.createElement("a");
    enlace.href = URL.createObjectURL(archivo);
    enlace.download = /filename="([^"]+)"/.exec(r!.headers.get("content-disposition") ?? "")?.[1] ?? "contactos.csv";
    enlace.click();
    URL.revokeObjectURL(enlace.href);
  }

  const accionesBase = (c: ContactoDirectorio): AccionesDeContacto => ({
    puedeVerDetalle: pedidos || consentimiento.ver,
    puedeEditar: consentimiento.editar,
    pedidos: pedidos,
    puedeEnviarPlantilla,
    onVerDetalle: (disparador) => {
      retornoPanel.current = disparador;
      mostrarPanel({ contacto: c, pestana: "detalles" });
    },
    onEditar: () => setEditing(c),
    onPedidos: (disparador) => {
      retornoPanel.current = disparador;
      mostrarPanel({ contacto: c, pestana: "pedidos" });
    },
    onEnviarPlantilla: () => setEscribiendo(c),
    onArchivar: () => void patch(c.id, { archived: !c.archivedAt }),
    ...(puedePrivacidad
      ? {
          puedePrivacidad: true,
          onPrivacidad: (disparador) => {
            retornoPrivacidad.current = disparador ?? (document.activeElement as HTMLElement | null);
            setPrivacidad(c.id);
          },
        }
      : {}),
  });

  function abrirDetalle(c: ContactoDirectorio, disparador: HTMLElement) {
    if (!(pedidos || consentimiento.ver)) return;
    retornoPanel.current = disparador;
    mostrarPanel({ contacto: c, pestana: "detalles" });
  }

  const header = (
    <header className="flex flex-none flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:gap-4 sm:px-6 sm:py-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[17px] font-bold tracking-tight">Contactos</h2>
        <Button size="sm" onClick={() => setCreando(true)}>
          <UserPlus className="mr-1.5 h-4 w-4" strokeWidth={1.8} />
          Nuevo contacto
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setImportando(true)}>
          <Upload className="mr-1.5 h-4 w-4" strokeWidth={1.8} />
          Importar
        </Button>
        {puedeExportar && (
          <Button size="sm" variant="secondary" disabled={exportando || datos === null} onClick={() => void exportar()}
            title="Descarga lo que se ve con los filtros puestos, en todas las páginas">
            <Download className="mr-1.5 h-4 w-4" strokeWidth={1.8} />
            {exportando ? "Exportando…" : "Exportar"}
          </Button>
        )}
        {errorExportar && <p role="alert" className="text-xs text-danger-text">{errorExportar}</p>}
        {puedeExportar && totalFiltrado > IMPORT_MAX_ROWS && (
          <p className="text-xs text-text-3">Para volver a importarlo, divide el archivo en partes de {IMPORT_MAX_ROWS}.</p>
        )}
      </div>
    </header>
  );

  const barra = (
    <div className="barra-contactos relative flex-none bg-background px-4 pb-2 pt-4 sm:px-6 sm:pt-6">
      <BarraListado
        variante="contenedor"
        buscadorLibre
        placeholder={consentimiento.editar ? "Nombre, teléfono o cédula…" : "Buscar por nombre o teléfono…"}
        ariaLabel="Buscar contacto"
        valor={estadoVisible.q}
        onCambio={(texto) => actualizarFiltros({ q: texto })}
        conteo={{
          visibles: totalFiltrado,
          total: totalGeneral,
          sinDatos: datos === null && !errorCarga,
        }}
        filaEstrecha={(
          <>
            <PopoverFiltros
              activos={nFiltros}
              etiqueta="Filtros"
              pie={(
                <>
                  <span>{totalFiltrado} de {totalGeneral} contactos</span>
                  <button
                    type="button"
                    onClick={limpiarTodo}
                    className="rounded px-1.5 py-0.5 font-semibold text-brand-ink underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Quitar filtros
                  </button>
                </>
              )}
            >
              <div className="space-y-3">
                <div>
                  <p className="kicker mb-1.5">Etapa</p>
                  <GrupoChipsFiltro
                    etiqueta="Etapa"
                    multiple={false}
                    valor={estado.stage || "all"}
                    onCambio={(v) => actualizarFiltros({ stage: !v || v === "all" ? "" : v })}
                    opciones={[{ valor: "all", etiqueta: "Todas" }, ...stages.map((s) => ({ valor: s, etiqueta: s }))]}
                  />
                </div>
                <div>
                  <p className="kicker mb-1.5">Prioridad</p>
                  <GrupoChipsFiltro
                    etiqueta="Prioridad"
                    multiple
                    valor={estado.priority as PrioridadFiltro[]}
                    onCambio={(v) => actualizarFiltros({ priority: v })}
                    opciones={[
                      { valor: "alta", etiqueta: "Alta" },
                      { valor: "media", etiqueta: "Media" },
                      { valor: "baja", etiqueta: "Baja" },
                      { valor: "ninguna", etiqueta: "Sin prioridad" },
                    ]}
                  />
                </div>
                <div>
                  <p className="kicker mb-1.5">Otros</p>
                  <div className="flex flex-wrap gap-2">
                    {verSaldo && (
                      <ChipFiltro marcado={estado.conSaldo} onClick={() => actualizarFiltros({ conSaldo: !estado.conSaldo })}>
                        Con saldo
                      </ChipFiltro>
                    )}
                    <ChipFiltro
                      marcado={estado.incluirArchivados}
                      onClick={() => actualizarFiltros({ incluirArchivados: !estado.incluirArchivados })}
                    >
                      Incluir archivados
                    </ChipFiltro>
                  </div>
                </div>
              </div>
            </PopoverFiltros>
            {verSaldo && (
              <ChipFiltro
                marcado={estado.conSaldo}
                onClick={() => actualizarFiltros({ conSaldo: !estado.conSaldo })}
              >
                Con saldo
              </ChipFiltro>
            )}
          </>
        )}
        conmutador={(
          <div className="contactos-conmutador">
            <ConmutadorVista
              etiqueta="Vista de contactos"
              opciones={OPCIONES_DE_VISTA}
              valor={vista}
              onCambio={cambiarVista}
            />
          </div>
        )}
      />
      {chips.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <span
              key={chip.clave}
              className="inline-flex h-8 items-center gap-1 rounded-full border border-primary bg-brand-tint pl-2.5 pr-1 text-[12px] font-semibold text-brand-ink"
            >
              <span>{chip.texto}</span>
              <Tooltip texto="Quitar filtro">
                {(descrito) => (
                  <button
                    type="button"
                    aria-label={`Quitar filtro ${chip.texto}`}
                    aria-describedby={descrito}
                    onClick={() => quitarChip(chip)}
                    className="grid h-6 w-6 place-items-center rounded-full hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span aria-hidden>×</span>
                  </button>
                )}
              </Tooltip>
            </span>
          ))}
          <button
            type="button"
            onClick={limpiarTodo}
            className="inline-flex h-8 items-center rounded-md px-2 text-[12.5px] font-bold text-brand-ink underline underline-offset-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Limpiar
          </button>
        </div>
      )}
    </div>
  );

  const rejilla = (
    <ul className={cn("contactos-rejilla", vista === "tabla" && "contactos-cedida")} aria-label="Contactos en tarjetas">
      {contacts.map((c) => {
        const pedidosDeContacto = c.pedidos ?? 0;
        const saldo = c.saldoMinor && c.saldoMinor > 0 ? c.saldoMinor : null;
        return (
          <li key={c.id} data-contacto-id={c.id} className="contactos-tarjeta rounded-2xl border bg-card">
            <div className="flex min-w-0 items-center gap-2">
              <ContactAvatar name={c.name} seed={c.id} />
              <button
                type="button"
                onClick={(e) => abrirDetalle(c, e.currentTarget)}
                className="min-w-0 flex-1 truncate rounded text-left text-sm font-bold text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {c.name}
              </button>
              <MenuContacto contacto={c} {...accionesBase(c)} />
            </div>
            <div className="flex min-w-0 items-center gap-1">
              {c.priority && <PriorityBadge value={c.priority} />}
              {c.stageName && <Badge variant="outline">{c.stageName}</Badge>}
              {c.archivedAt && <Badge variant="secondary">Archivado</Badge>}
              {agenteIa && c.aiPaused && (
                <Badge variant="warning" title="El agente no le responde a este contacto: lo atiendes tú">Sin agente</Badge>
              )}
            </div>
            <div className="flex min-w-0 items-center justify-between gap-2 text-xs">
              <span className="flex min-w-0 items-center gap-1 text-text-2">
                <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span className="truncate">{formatPhone(c.phone)}</span>
              </span>
              <span className="shrink-0 whitespace-nowrap text-[11.5px] text-text-2">
                <strong className="font-bold tabular-nums text-foreground">{pedidosDeContacto}</strong>{" "}
                {pedidosDeContacto === 1 ? "pedido" : "pedidos"}
              </span>
            </div>
            <LineaDatosCard c={c} />
            <div className="mt-auto flex min-w-0 items-center justify-between gap-2">
              <Tooltip texto={`Abrir conversación con ${c.name}`}>
                {(descrito) => (
                  <Link
                    href={`/inbox?contact=${c.id}`}
                    data-accion-conversacion
                    aria-label={`Abrir conversación con ${c.name}`}
                    aria-describedby={descrito}
                    className="contactos-abrir inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-full border border-border-strong bg-background px-2.5 text-[11.5px] font-semibold text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <MessageSquareText className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span className="contactos-abrir-texto">Abrir conversación</span>
                  </Link>
                )}
              </Tooltip>
              {verSaldo && (
                <span data-contacto-saldo className="flex shrink-0 items-baseline gap-1 whitespace-nowrap">
                  <span className="kicker">Saldo</span>
                  <span className={cn("text-xs font-bold tabular-nums", saldo ? "text-foreground" : "text-text-3")}>
                    {saldo && datos?.currency ? formatMoneyCents(saldo, datos.currency) : "—"}
                  </span>
                </span>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
  return (
    <div className="contactos-raiz flex h-full min-h-0 flex-col">
      {header}
      {barra}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-2 sm:px-6 sm:pb-6">
        {errorCarga && datos === null && (
          <p role="alert" className="rounded-xl border border-danger-soft bg-danger-tint px-3 py-2 text-sm text-danger-text">
            No se pudieron cargar los contactos.
          </p>
        )}
        {datos === null && !errorCarga && esqueletoVisible && (
          <EsqueletoContactosLista texto="Cargando contactos…" />
        )}
        {cargado && contacts.length === 0 && (
          contactosConFiltros ? (
            <EmptyState
              icon={Search}
              className="h-full"
              title="Sin resultados"
              description="Ningún contacto coincide con la búsqueda o los filtros elegidos."
              action={<Button size="sm" variant="outline" onClick={limpiarTodo}>Limpiar filtros</Button>}
            />
          ) : (
            <EmptyState
              icon={Users}
              className="h-full"
              title="Sin contactos"
              description="Cada persona que escriba a tu WhatsApp quedará registrada aquí automáticamente."
            />
          )
        )}
        {contacts.length > 0 && (
          <div
            aria-busy={obsoleto || undefined}
            inert={obsoleto || undefined}
            className={cn("space-y-3", obsoleto && "opacity-60 transition-opacity")}
          >
            {vista === "tabla" && (
              <div className="contactos-tabla overflow-x-hidden rounded-xl border bg-card">
                <table className="w-full table-fixed text-left text-[13.5px]">
                  <caption className="sr-only">
                    Contactos ordenados por prioridad: alta, media, baja y sin prioridad; después los actualizados más recientemente.
                  </caption>
                  <thead className="bg-subtle text-[11.5px] uppercase tracking-wide text-text-3">
                    <tr>
                      <th scope="col" className="col-contacto px-3.5 py-2.5 font-bold">Contacto</th>
                      <th scope="col" className="col-telefono whitespace-nowrap px-3.5 py-2.5 font-bold">Teléfono</th>
                      <th scope="col" className="col-etapa whitespace-nowrap px-3.5 py-2.5 font-bold">Etapa</th>
                      <th scope="col" className="col-prioridad whitespace-nowrap px-3.5 py-2.5 font-bold">Prioridad</th>
                      <th scope="col" className="col-pedidos whitespace-nowrap px-3.5 py-2.5 text-right font-bold">Pedidos</th>
                      {verSaldo && <th scope="col" className="col-saldo whitespace-nowrap px-3 py-2.5 text-right font-bold">Saldo</th>}
                      <th scope="col" className="col-acciones whitespace-nowrap px-3.5 py-2.5 font-bold"><span className="sr-only">Acciones</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {contacts.map((c) => {
                      const saldo = c.saldoMinor && c.saldoMinor > 0 ? c.saldoMinor : null;
                      return (
                        <tr key={c.id} data-contacto-id={c.id} className="fila-lista border-b last:border-0">
                          <td className="col-contacto px-3.5 py-1.5 align-middle">
                            <div className="flex min-w-0 items-center gap-2">
                              <ContactAvatar name={c.name} seed={c.id} />
                              <div className="min-w-0 flex-1">
                                <div className="flex min-w-0 items-center gap-1.5">
                                  {pedidos || consentimiento.ver ? (
                                    <button
                                      type="button"
                                      data-detalle-id={c.id}
                                      onClick={(e) => abrirDetalle(c, e.currentTarget)}
                                      className="min-h-0 min-w-0 truncate rounded text-left text-sm font-semibold text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                      {c.name}
                                    </button>
                                  ) : (
                                    <span className="min-w-0 truncate text-sm font-semibold">{c.name}</span>
                                  )}
                                  {c.archivedAt && <Badge className="shrink-0" variant="secondary">Archivado</Badge>}
                                  {agenteIa && c.aiPaused && (
                                    <Badge className="shrink-0" variant="warning" title="El agente no le responde a este contacto: lo atiendes tú">Sin agente</Badge>
                                  )}
                                </div>
                                <SegundaLineaTabla c={c} />
                              </div>
                            </div>
                          </td>
                          <td className="col-telefono whitespace-nowrap px-3.5 py-1.5 align-middle text-text-2">{formatPhone(c.phone)}</td>
                          <td className="col-etapa whitespace-nowrap px-3.5 py-1.5 align-middle">
                            {c.stageName ? <Badge variant="outline">{c.stageName}</Badge> : <span className="text-text-3">—</span>}
                          </td>
                          <td className="col-prioridad whitespace-nowrap px-3.5 py-1.5 align-middle">
                            {c.priority ? <PriorityBadge value={c.priority} /> : <span className="text-text-3">—</span>}
                          </td>
                          <td className="col-pedidos whitespace-nowrap px-3 py-1.5 text-right align-middle tabular-nums">{c.pedidos ?? 0}</td>
                          {verSaldo && (
                            <td className="col-saldo whitespace-nowrap px-3 py-1.5 text-right align-middle font-bold tabular-nums">
                              {saldo && datos?.currency ? formatMoneyCents(saldo, datos.currency) : <span className="font-normal text-text-3">—</span>}
                            </td>
                          )}
                          <td className="col-acciones whitespace-nowrap px-3.5 py-1.5 align-middle">
                            <div className="flex items-center justify-end gap-0.5">
                              <Tooltip texto="Abrir conversación">
                                {(descrito) => (
                                  <Link
                                    href={`/inbox?contact=${c.id}`}
                                    data-accion-conversacion
                                    aria-label={`Abrir conversación con ${c.name}`}
                                    aria-describedby={descrito}
                                    className="grid h-8 w-8 place-items-center rounded-full text-text-2 hover:bg-brand-soft hover:text-brand-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  >
                                    <MessageSquareText className="h-[17px] w-[17px]" aria-hidden />
                                  </Link>
                                )}
                              </Tooltip>
                              <MenuContacto contacto={c} {...accionesBase(c)} />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {rejilla}
          </div>
        )}
      </div>
      <PiePaginacion
        total={totalFiltrado}
        pagina={paginaServida}
        paginas={datos?.paginas ?? 1}
        cargando={cargando}
        error={errorCarga}
        onIr={irA}
        onReintentar={recargar}
        sustantivo={{ singular: "contacto", plural: "contactos" }}
        etiquetaNav="Paginación de contactos"
        mostrando={datos ? { desde: datos.desde, hasta: datos.hasta } : undefined}
        totalGeneral={datos?.totalGeneral}
        sinDatos={datos === null && !errorCarga}
        className="contactos-pie shrink-0"
      />

      {panel && contactoAbierto && (
        <ContactoPanel
          key={`${panel.contacto.id}:${panel.pestana}`}
          abierto={panelVisible}
          onSalida={() => setPanel(null)}
          puedePrivacidad={puedePrivacidad}
          onPrivacidad={(disparador) => {
            retornoPrivacidad.current = disparador ?? (document.activeElement as HTMLElement | null);
            setPrivacidad(panel.contacto.id);
          }}
          agenteIa={agenteIa}
          contacto={contactoAbierto as ContactDto}
          currency={datos?.currency ?? "USD"}
          pedidos={pedidos}
          consentimiento={consentimiento}
          pestanaInicial={panel.pestana}
          retorno={retornoPanel}
          onCerrar={() => setPanelVisible(false)}
          onEditar={(c) => { setPanelVisible(false); setEditing(c as ContactoDirectorio); }}
        />
      )}

      {privacidad && (
        <DialogoPrivacidad
          contactId={privacidad}
          onCerrar={() => {
            const destino = retornoPrivacidad.current;
            setPrivacidad(null);
            requestAnimationFrame(() => { if (destino?.isConnected) destino.focus(); });
          }}
        />
      )}

      {editing && (
        <EditDialog
          contact={editing}
          agenteIa={agenteIa}
          onClose={() => setEditing(null)}
          onSave={async (patchBody) => {
            const r = await fetch(`/api/contacts/${editing.id}`, {
              method: "PATCH",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(patchBody),
            }).catch(() => null);
            const d = await r?.json().catch(() => null) as
              { cedulaRepetida?: Repetida[]; error?: { message?: string } } | null;
            if (!r?.ok) return { error: sinNombreDeCampo(d?.error?.message) ?? "No se pudo guardar el contacto." };
            recargar();
            if (d?.cedulaRepetida?.length) return { repetida: d.cedulaRepetida };
            setEditing(null);
            return {};
          }}
        />
      )}

      {escribiendo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4" role="dialog" aria-modal="true" aria-label="Escribir primero">
          <div className="w-full max-w-md rounded-lg border bg-popover p-4 shadow-pop">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h3 className="font-semibold">Escribir a {escribiendo.name}</h3>
              <Button variant="ghost" size="sm" onClick={() => setEscribiendo(null)}>Cerrar</Button>
            </div>
            <StartConversation
              contactId={escribiendo.id}
              onStarted={() => {
                const contactId = escribiendo.id;
                setEscribiendo(null);
                router.push(`/inbox?contact=${contactId}`);
              }}
            />
          </div>
        </div>
      )}

      {importando && (
        <ImportContactsDialog
          agenteIa={agenteIa}
          puedeEditar={consentimiento.editar}
          onClose={() => setImportando(false)}
          onImported={() => { recargar(); }}
        />
      )}

      {creando && (
        <NewContactDialog
          conCedula={consentimiento.editar}
          onClose={() => setCreando(false)}
          onCreated={() => { setCreando(false); recargar(); }}
          onOpenExisting={(contactId) => {
            setCreando(false);
            router.push(`/inbox?contact=${contactId}`);
          }}
        />
      )}
    </div>
  );
}

function partesDeContacto(c: ContactoDirectorio): string[] {
  const partes: string[] = [];
  const ciudad = c.city?.trim() || c.ciudad?.trim();
  if (ciudad) partes.push(ciudad);
  const origen = etiquetaOrigen(c.origin);
  if (origen) partes.push(origen);
  if (c.source?.source === "capturada") partes.push(SOURCE_LABELS[c.source.value]);
  const notas = c.notes?.trim();
  if (notas) partes.push(notas);
  return partes;
}

function PartesEnLinea({ partes }: { partes: string[] }) {
  return (
    <>
      {partes.map((parte, i) => (
        <Fragment key={i}>
          {i > 0 && <span aria-hidden className="shrink-0">·</span>}
          <span className={i === partes.length - 1 ? "min-w-0 truncate" : "shrink-0"}>{parte}</span>
        </Fragment>
      ))}
    </>
  );
}

/** Una sola línea para ciudad, origen, fuente o notas; se trunca sin crecer ni cortar trazos. */
function LineaDatosCard({ c }: { c: ContactoDirectorio }) {
  const partes = partesDeContacto(c);
  return (
    <p className="contactos-segunda-linea h-[22px] min-w-0 text-[11px] leading-5 text-text-3">
      {partes.length > 0 ? <PartesEnLinea partes={partes} /> : <span aria-hidden>&nbsp;</span>}
    </p>
  );
}

/** Segunda línea de la tabla: una sola, truncada. Etapa/Prioridad y Teléfono se repliegan aquí si no caben las columnas. */
function SegundaLineaTabla({ c }: { c: ContactoDirectorio }) {
  const partes = partesDeContacto(c);
  const replegados = (
    <>
      <span className="solo-replegado repliegue-telefono shrink-0 whitespace-nowrap">{formatPhone(c.phone)}</span>
      <span className="solo-replegado repliegue-etapa shrink-0">
        {c.stageName ? <Badge variant="outline">{c.stageName}</Badge> : <span className="text-text-3">—</span>}
      </span>
      {c.priority && (
        <span className="solo-replegado repliegue-prioridad shrink-0">
          <PriorityBadge value={c.priority} />
        </span>
      )}
    </>
  );
  if (partes.length === 0) {
    return <div className="contactos-repliegue contactos-segunda-linea mt-0.5 h-7 min-w-0 text-[11.5px] leading-5 text-text-3">{replegados}</div>;
  }
  return (
    <div className="contactos-segunda-linea mt-0.5 flex h-7 min-w-0 text-[11.5px] leading-5 text-text-3">
      {replegados}
      <PartesEnLinea partes={partes} />
    </div>
  );
}

function EditDialog({
  contact, agenteIa = false, onClose, onSave,
}: {
  contact: ContactoDirectorio;
  agenteIa?: boolean;
  onClose: () => void;
  onSave: (patch: { name: string; notes: string; aiPaused?: boolean } & Partial<ValoresDatos>) =>
    Promise<{ error?: string; repetida?: Repetida[] }>;
}) {
  const [datosCliente, setDatosCliente] = useState(() => valoresDeDatos(contact));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [repetida, setRepetida] = useState<Repetida[]>([]);
  const [name, setName] = useState(contact.name);
  const [notes, setNotes] = useState(contact.notes ?? "");
  const [aiPaused, setAiPaused] = useState(contact.aiPaused ?? false);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-overlay p-4" onClick={onClose}>
      <div className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-lg border bg-popover p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h3 className="mb-4 font-semibold">Editar contacto</h3>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor="edit-name">Nombre</label>
            <Input id="edit-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor="edit-notes">Notas</label>
            <Textarea id="edit-notes" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <CamposDatosContacto valores={datosCliente} onCambio={setDatosCliente} conCedula={"cedula" in contact} />
          {error && <p role="alert" className="text-xs text-danger-text">{error}</p>}
          {repetida.length > 0 && <AvisoRepetida personas={repetida} />}
          {agenteIa && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={aiPaused} onChange={(e) => setAiPaused(e.target.checked)} className="mt-0.5 accent-primary" />
              <span>
                El agente no le responde
                <span className="block text-[11px] text-text-3">Sus mensajes llegan a la Bandeja y los atiendes tú.</span>
              </span>
            </label>
          )}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{repetida.length > 0 ? "Cerrar" : "Cancelar"}</Button>
          <Button
            disabled={!name.trim() || guardando}
            onClick={async () => {
              setGuardando(true); setError(""); setRepetida([]);
              const r = await onSave({
                name: name.trim(),
                notes,
                ...cambiosDeDatos(valoresDeDatos(contact), datosCliente),
                ...(aiPaused !== (contact.aiPaused ?? false) ? { aiPaused } : {}),
              });
              setGuardando(false);
              setError(r.error ?? "");
              setRepetida(r.repetida ?? []);
            }}
          >
            Guardar
          </Button>
        </div>
      </div>
    </div>
  );
}
