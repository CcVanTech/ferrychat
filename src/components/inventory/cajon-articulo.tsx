"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Pestanas } from "@/components/ui/pestanas";
import { AjusteExistencia } from "@/components/inventory/ajuste-existencia";
import { DatosArticulo, EditarArticulo } from "@/components/inventory/editar-articulo-inline";
import { MiniaturaArticulo } from "@/components/inventory/miniatura-articulo";
import { TrazabilidadArticulo } from "@/components/inventory/movimientos";
import { ImpuestosArticulo } from "@/components/inventory/impuestos-articulo";
import { AutorizacionPrecio } from "@/components/inventory/autorizacion-precio";
import type { Articulo } from "@/components/inventory/tipos-articulo";
import type { CategoriaDto } from "@/lib/inventario-categorias-ui";
import { SIN_FAMILIA, type IndiceFamilias } from "@/lib/familias";

/**
 * 081 (F3b) — Contenido del cajón de un artículo, en pestañas bajo el
 * encabezado (que conserva nombre y estado):
 *  - Resumen: leer y operar, sin edición. Miniatura + nombre/SKU/estado, datos
 *    en cuadrícula (precio, existencia, IVA, mínimo; luego categoría y
 *    actualizado) y «Ajustar existencia», su única acción.
 *  - Editar: todo lo que cambia el artículo (nombre, SKU, datos, ícono, foto,
 *    ajuste y fondo) con vista previa en vivo y un solo guardado, que cierra el cajón.
 *  - Historial: trazabilidad de movimientos.
 * Cualquier miembro puede todo esto; desactivar y eliminar siguen en el menú de
 * la fila y son de owner/admin. Se monta con `key` = id del artículo: al
 * cambiar de artículo todo vuelve a «Resumen». «Editar» sigue montada al
 * cambiar de pestaña, así que lo escrito no se pierde.
 */

type IdPestana = "resumen" | "editar" | "impuestos" | "historial";

export function CajonArticulo({
  item, categorias, familias, currency, insignias, intencion, onIntencionAtendida, onCambio, onGuardado, onSucio,
  puedeEditar = true, puedeAjustar = true, veImpuestos = true,
  puedeAdministrar, puedeEditarCosto = false, puedeAutorizarPrecio = false, puedeEditarPrecio = true,
}: {
  item: Articulo;
  categorias: readonly CategoriaDto[] | null;
  familias: IndiceFamilias | null;
  currency: string;
  puedeEditar?: boolean;
  puedeAjustar?: boolean;
  veImpuestos?: boolean;
  puedeAdministrar: boolean;
  /** 115 — mostrar y editar costo/margen solo con permiso. */
  puedeEditarCosto?: boolean;
  /** 117 — autorizar precio vigente bajo costo (permiso independiente). */
  puedeAutorizarPrecio?: boolean;
  /** 117 — «Corregir precio» como alternativa a autorizar. */
  puedeEditarPrecio?: boolean;
  /** Estado de existencias (y «Inactivo») para la cabecera del Resumen. */
  insignias?: ReactNode;
  /** Lo que pidió el «⋯» de la fila: abrir en «Editar» o llevar al ajuste de existencia. */
  intencion: "editar" | "ajustar" | null;
  onIntencionAtendida: () => void;
  /** Recarga el catálogo (y devuelve la promesa, para el ajuste de existencia). */
  onCambio: () => Promise<void> | void;
  /** Se guardó la edición con éxito: quien me monta cierra el cajón, recarga y avisa. */
  onGuardado: () => void;
  /** Hay (o ya no hay) cambios sin guardar en «Editar». */
  onSucio: (sucio: boolean) => void;
}) {
  const [activa, setActiva] = useState<IdPestana>("resumen");
  const precioRef = useRef<HTMLInputElement>(null);
  const cantidadRef = useRef<HTMLInputElement>(null);
  const sucios = useRef({ articulo: false, impuestos: false });
  const notificarSucio = useCallback((pestana: keyof typeof sucios.current, sucio: boolean) => {
    sucios.current[pestana] = sucio;
    onSucio(sucios.current.articulo || sucios.current.impuestos);
  }, [onSucio]);
  const sucioArticulo = useCallback((sucio: boolean) => notificarSucio("articulo", sucio), [notificarSucio]);
  const sucioImpuestos = useCallback((sucio: boolean) => notificarSucio("impuestos", sucio), [notificarSucio]);

  useEffect(() => {
    if (!intencion) return;
    onIntencionAtendida();
    if (intencion === "editar") {
      setActiva("editar");
      requestAnimationFrame(() => precioRef.current?.focus());
      return;
    }
    setActiva("resumen");
    requestAnimationFrame(() => {
      document.getElementById("ajustar-existencia")?.scrollIntoView({ block: "start", behavior: "smooth" });
      cantidadRef.current?.focus({ preventScroll: true });
    });
  }, [intencion, onIntencionAtendida]);

  return (
    <Pestanas<IdPestana>
      className="pt-4 [&_[role=tab]]:px-1.5 sm:[&_[role=tab]]:px-3"
      variante="subrayada"
      etiqueta="Secciones del artículo"
      activa={activa}
      onCambio={setActiva}
      pestanas={[
        {
          id: "resumen",
          etiqueta: "Resumen",
          clasePanel: "pb-6 pt-4",
          contenido: (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <MiniaturaArticulo nombre={item.name} imagenUrl={item.imageUrl} icono={item.category?.icon}
                  apariencia={item} tamano="sm" className="h-16 w-16 rounded-lg" />
                <div className="min-w-0 space-y-1">
                  <p className="truncate text-sm font-semibold text-foreground">{item.name}</p>
                  <p className="truncate font-mono text-xs text-text-3">{item.sku} · {item.unit}</p>
                  {insignias && <div className="flex flex-wrap items-center gap-1.5">{insignias}</div>}
                </div>
              </div>
              <DatosArticulo
                item={item}
                currency={currency}
                autorizacion={puedeAutorizarPrecio ? (
                  <AutorizacionPrecio
                    item={item}
                    currency={currency}
                    puedeVerCostos={puedeEditarCosto}
                    puedeEditarPrecio={puedeEditarPrecio && puedeEditar}
                    onAutorizada={onCambio}
                    onCorregirPrecio={() => {
                      setActiva("editar");
                      requestAnimationFrame(() => precioRef.current?.focus());
                    }}
                  />
                ) : null}
              />
              <dl className="text-sm">
                <dt className="kicker">Familia</dt>
                <dd className="mt-0.5 break-words text-text-2">
                  {!item.familyId ? SIN_FAMILIA : familias?.nombreRuta(item.familyId) || "Ruta no disponible"}
                </dd>
              </dl>
              {puedeAjustar && <AjusteExistencia item={item} cantidadRef={cantidadRef} onAplicado={onCambio} />}
            </div>
          ),
        },
        ...(puedeEditar ? [{
          id: "editar" as const,
          etiqueta: "Editar",
          // Sin espacio abajo: el pie «Guardar/Descartar» queda pegado al borde inferior del cajón.
          clasePanel: "pt-4",
          contenido: (
            <EditarArticulo
              item={item}
              categorias={categorias}
              familias={familias}
              currency={currency}
              precioRef={precioRef}
              puedeEditarCosto={puedeEditarCosto}
              onFotoCambio={() => { void onCambio(); }}
              onGuardado={() => {
                if (!veImpuestos || !sucios.current.impuestos) { onGuardado(); return; }
                sucioArticulo(false);
                setActiva("impuestos");
                void onCambio();
              }}
              onSucio={sucioArticulo}
            />
          ),
        }] : []),
        ...(veImpuestos ? [{
          id: "impuestos" as const,
          etiqueta: "Impuestos",
          clasePanel: "pb-6 pt-4",
          contenido: <ImpuestosArticulo itemId={item.id} tasaComercial={item.taxRateBps}
            puedeAdministrar={puedeAdministrar} onSucio={sucioImpuestos} />,
        }] : []),
        ...(puedeAjustar ? [{
          id: "historial" as const,
          etiqueta: "Historial",
          clasePanel: "pb-6 pt-4",
          contenido: <TrazabilidadArticulo itemId={item.id} actualizado={item.updatedAt} />,
        }] : []),
      ]}
    />
  );
}
