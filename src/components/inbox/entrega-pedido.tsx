"use client";

import { useEffect, useRef, useState } from "react";
import { MapPin, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { CampoFecha } from "@/components/ui/campo-fecha";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { CasillaSeleccion } from "@/components/ui/casilla";
import { GrupoOpciones } from "@/components/ui/grupo-opciones";
import { useZonaNegocio } from "@/components/zona-negocio";
import {
  NUEVA_DIRECCION_VACIA, etiquetaDeFecha, fechaDeOpcion, lineaDeDireccion, nombreDeDireccion,
  opcionDeFecha, opcionDireccionMarcada, textoDeDireccion, type DireccionGuardada, type NuevaDireccion, type OpcionFecha,
} from "@/lib/pedidos-entrega";
import { AREA_44 } from "./panel-pedidos-partes";

/** 087 — Fecha y dirección de la sección Entrega (Nuevo pedido y detalle). */

const CLAVE_COPIA = "copia";
const ETIQUETA_OPCION_FECHA: Record<OpcionFecha, string> = { hoy: "Hoy", manana: "Mañana", otra: "Otra fecha" };

/**
 * Hoy / Mañana / Otra fecha. «Hoy» y «Mañana» se calculan con el reloj de este
 * navegador y solo se guarda la fecha. `rotulo` distingue entrega de retiro.
 */
export function SelectorFechaEntrega({ fecha, onCambio, rotulo, deshabilitado }: {
  fecha: string | null; onCambio: (fecha: string | null) => void; rotulo: string; deshabilitado?: boolean;
}) {
  const [verOtra, setVerOtra] = useState(false);
  const zona = useZonaNegocio();
  const elegida = verOtra ? "otra" : opcionDeFecha(fecha, new Date(), zona);

  function elegir(opcion: OpcionFecha) {
    setVerOtra(opcion === "otra");
    // «Otra fecha» conserva la fecha vigente hasta que se elija otra en el calendario.
    if (opcion !== "otra") onCambio(fechaDeOpcion(opcion, new Date(), null, zona));
    else if (!fecha) onCambio(null);
  }

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-text-2">{rotulo}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <GrupoOpciones
          opciones={["hoy", "manana", "otra"] as const} valor={elegida} onCambio={elegir}
          etiqueta={rotulo} deshabilitado={deshabilitado} className="flex flex-wrap items-center gap-1.5"
          renderOpcion={(o, props, marcado) => (
            <button {...props}
              className={cn(AREA_44, "inline-flex h-9 items-center rounded-full border px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                marcado ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background text-text-2 hover:bg-accent")}>
              {ETIQUETA_OPCION_FECHA[o]}
            </button>
          )}
        />
        {fecha && !deshabilitado && (
          <button type="button" onClick={() => { setVerOtra(false); onCambio(null); }}
            className="min-h-9 rounded-full px-2 text-xs font-semibold text-text-3 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Quitar fecha
          </button>
        )}
      </div>
      {verOtra && (
        <label className="block text-xs font-semibold text-text-2">
          Fecha
          <CampoFecha className="mt-1" value={fecha ?? ""} disabled={deshabilitado}
            onChange={(iso) => onCambio(iso || null)} />
        </label>
      )}
      {fecha && <p className="text-xs text-text-3">{etiquetaDeFecha(fecha, new Date(), zona)}</p>}
    </div>
  );
}

function OpcionDireccion({ botones, marcada, titulo, detalle, principal }: {
  /** Props del botón radio que reparte `GrupoOpciones` (rol, foco itinerante, flechas). */
  botones: React.ButtonHTMLAttributes<HTMLButtonElement> & { ref?: React.Ref<HTMLButtonElement> };
  marcada: boolean; titulo: string; detalle: string; principal?: boolean;
}) {
  return (
    <button {...botones}
      className={cn(AREA_44, "flex w-full min-w-0 items-start gap-2 rounded-xl border px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
        marcada ? "border-primary bg-brand-tint" : "border-input bg-background hover:bg-accent")}>
      <MapPin aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-text-2" />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-foreground">
          <span className="min-w-0 [overflow-wrap:anywhere]">{titulo}</span>
          {principal && <Chip tono="info">Principal</Chip>}
        </span>
        {detalle && <span className="block text-xs text-text-2 [overflow-wrap:anywhere]">{detalle}</span>}
      </span>
    </button>
  );
}

function CampoNueva({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return <label className="block text-xs font-semibold text-text-2">{etiqueta}{children}</label>;
}

/** Formulario en línea de «+ Nueva dirección». Sin calle y número no se puede usar ni guardar. */
function FormularioNueva({ valor, onCambio, onCancelar, deshabilitado, idBase, calleRef }: {
  calleRef?: React.Ref<HTMLInputElement>;
  valor: NuevaDireccion; onCambio: (n: NuevaDireccion) => void; onCancelar?: () => void; deshabilitado?: boolean; idBase: string;
}) {
  const campo = (k: keyof Omit<NuevaDireccion, "guardar">, max: number) => (
    <Input maxLength={max} className="mt-1" value={valor[k]} disabled={deshabilitado} onChange={(e) => onCambio({ ...valor, [k]: e.target.value })} />
  );
  return (
    <div className="space-y-2 rounded-xl border border-dashed p-3">
      <CampoNueva etiqueta="Alias (opcional)">{campo("label", 60)}</CampoNueva>
      <CampoNueva etiqueta="Calle y número">
        <Input ref={calleRef} id={`${idBase}-calle`} maxLength={200} required className="mt-1" value={valor.street} disabled={deshabilitado}
          onChange={(e) => onCambio({ ...valor, street: e.target.value })} />
      </CampoNueva>
      <div className="grid grid-cols-2 gap-2">
        <CampoNueva etiqueta="Sector">{campo("sector", 100)}</CampoNueva>
        <CampoNueva etiqueta="Ciudad">{campo("city", 100)}</CampoNueva>
      </div>
      <CampoNueva etiqueta="Referencia">{campo("reference", 300)}</CampoNueva>
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-[13px] text-foreground">
        <CasillaSeleccion checked={valor.guardar} deshabilitada={deshabilitado} etiqueta="Guardar para próximos pedidos"
          onChange={() => onCambio({ ...valor, guardar: !valor.guardar })} />
        Guardar para próximos pedidos
      </label>
      {!valor.guardar && <p className="text-xs text-text-3">Sin guardar, la dirección va solo a este pedido.</p>}
      {onCancelar && <Button type="button" variant="ghost" size="sm" className="h-9" disabled={deshabilitado} onClick={onCancelar}>Cancelar</Button>}
    </div>
  );
}

/**
 * Direcciones del cliente: la principal preseleccionada, «+ Nueva dirección»
 * en línea y, si ya hay una dirección en el pedido que no es de la lista, esa
 * misma como «Dirección del pedido». Elegir una guardada COPIA su texto.
 */
export function SelectorDireccionEntrega({
  id, direcciones, direccion, direccionId, nueva, onElegir, onNueva, deshabilitado, preseleccionar = true, copia = null,
}: {
  id: string;
  /**
   * La dirección que el pedido YA tiene (su copia). Se muestra aparte de la lista
   * viva del cliente: editar o borrar una guardada no la cambia.
   */
  copia?: string | null;
  /** null = todavía cargando o no se pudo leer. */
  direcciones: DireccionGuardada[] | null;
  direccion: string;
  direccionId: string | null;
  nueva: NuevaDireccion | null;
  onElegir: (texto: string, direccionId: string | null) => void;
  onNueva: (n: NuevaDireccion | null) => void;
  deshabilitado?: boolean;
  /** Sin dirección todavía, elige la principal (o abre la nueva si el cliente no tiene guardadas). */
  preseleccionar?: boolean;
}) {
  const lista = direcciones ?? [];
  const sinDireccion = !direccion.trim() && !nueva;
  useEffect(() => {
    if (!preseleccionar || !direcciones || !sinDireccion) return;
    const principal = direcciones.find((d) => d.isPrimary);
    if (principal) onElegir(textoDeDireccion(principal), principal.id);
    else if (direcciones.length === 0) onNueva({ ...NUEVA_DIRECCION_VACIA });
    // Solo al cargar la lista o al quedar sin dirección; `onElegir`/`onNueva` cambian en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [direcciones, sinDireccion, preseleccionar]);

  const marcada = opcionDireccionMarcada({ direccionId, nueva, textoEfectivo: direccion });
  const hayCopia = !!copia?.trim();
  const claves = [...(hayCopia ? [CLAVE_COPIA] : []), ...lista.map((d) => `g:${d.id}`)];
  const claveMarcada = marcada.tipo === "copia" ? CLAVE_COPIA : marcada.tipo === "guardada" ? `g:${marcada.id}` : null;
  function elegirClave(clave: string) {
    onNueva(null);
    if (clave === CLAVE_COPIA) { onElegir(copia ?? "", null); return; }
    const d = lista.find((x) => `g:${x.id}` === clave);
    if (d) onElegir(textoDeDireccion(d), d.id);
  }

  // Foco: al abrir «Nueva dirección» pasa a «Calle y número»; al cerrarla vuelve al botón que la abrió.
  const calle = useRef<HTMLInputElement>(null);
  const foco = useRef<"calle" | "boton" | null>(null);
  useEffect(() => {
    if (foco.current === "calle" && nueva) calle.current?.focus();
    else if (foco.current === "boton" && !nueva) document.getElementById(`${id}-nueva`)?.focus();
    foco.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nueva]);

  return (
    <div className="space-y-2">
      <p id={`${id}-dir`} tabIndex={-1} className="text-xs font-semibold text-text-2 outline-none">Dirección de entrega</p>
      <GrupoOpciones
        opciones={claves} valor={claveMarcada} onCambio={elegirClave} etiqueta="Dirección de entrega"
        deshabilitado={deshabilitado} className="space-y-1.5"
        renderOpcion={(clave, props, esMarcada) => {
          if (clave === CLAVE_COPIA) {
            return <OpcionDireccion botones={props} marcada={esMarcada} titulo="Dirección del pedido" detalle={(copia ?? "").replace(/\n/g, ", ")} />;
          }
          const d = lista.find((x) => `g:${x.id}` === clave)!;
          return <OpcionDireccion botones={props} marcada={esMarcada} titulo={nombreDeDireccion(d)} detalle={detalleDeLista(d)} principal={d.isPrimary} />;
        }}
      />
      {nueva ? (
        <FormularioNueva idBase={id} valor={nueva} onCambio={onNueva} deshabilitado={deshabilitado} calleRef={calle}
          onCancelar={lista.length > 0 || hayCopia ? () => { foco.current = "boton"; onNueva(null); } : undefined} />
      ) : (
        <Button id={`${id}-nueva`} type="button" variant="outline" size="sm" className="h-9 rounded-full" disabled={deshabilitado}
          onClick={() => { foco.current = "calle"; onNueva({ ...NUEVA_DIRECCION_VACIA }); }}>
          <Plus className="h-4 w-4" aria-hidden /> Nueva dirección
        </Button>
      )}
    </div>
  );
}

/** Con alias, el detalle es la dirección completa; sin él, el título ya es la calle. */
const detalleDeLista = (d: DireccionGuardada): string =>
  d.label?.trim() ? lineaDeDireccion(d) : lineaDeDireccion({ ...d, street: "" });
