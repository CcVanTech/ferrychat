"use client";

import { useEffect, useRef, useState } from "react";
import { Pestanas } from "@/components/ui/pestanas";
import { AparienciaArticulo } from "@/components/inventory/apariencia-articulo";
import { AjusteExistencia } from "@/components/inventory/ajuste-existencia";
import { DatosArticulo, EditarArticulo } from "@/components/inventory/editar-articulo-inline";
import { TrazabilidadArticulo } from "@/components/inventory/movimientos";
import type { Articulo } from "@/components/inventory/tipos-articulo";
import type { CategoriaDto } from "@/lib/inventario-categorias-ui";
import { fechaYHoraDePedido } from "@/lib/pedidos-fechas";

/**
 * 081 (F3b) — Contenido del cajón de un artículo, en pestañas bajo el
 * encabezado (que conserva nombre y estado):
 *  - Resumen: foto y apariencia (ícono, ajuste y fondo con vista previa en
 *    vivo), datos y ajuste rápido de existencia.
 *  - Editar: precio, IVA, mínimo y categoría.
 *  - Historial: trazabilidad de movimientos.
 * Cualquier miembro puede todo esto; desactivar y eliminar siguen en el menú de
 * la fila y son de owner/admin. Se monta con `key` = id del artículo: al
 * cambiar de artículo todo vuelve a «Resumen».
 */

type IdPestana = "resumen" | "editar" | "historial";

export function CajonArticulo({
  item, categorias, currency, intencion, onIntencionAtendida, onCambio, onMensaje,
}: {
  item: Articulo;
  categorias: readonly CategoriaDto[] | null;
  currency: string;
  /** Lo que pidió el «⋯» de la fila: abrir en «Editar» o llevar al ajuste de existencia. */
  intencion: "editar" | "ajustar" | null;
  onIntencionAtendida: () => void;
  /** Recarga el catálogo (y devuelve la promesa, para el ajuste de existencia). */
  onCambio: () => Promise<void> | void;
  onMensaje: (mensaje: string) => void;
}) {
  const [activa, setActiva] = useState<IdPestana>("resumen");
  const [recarga, setRecarga] = useState(0);
  const precioRef = useRef<HTMLInputElement>(null);
  const cantidadRef = useRef<HTMLInputElement>(null);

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

  async function ajusteAplicado() {
    await onCambio();
    setRecarga((n) => n + 1);
  }

  // El formulario se reinicia solo si cambian los datos que edita (no por una foto o un ajuste).
  const claveForm = `${item.priceMinor}|${item.taxRateBps}|${item.minimumStock}|${item.categoryId ?? ""}`;

  return (
    <Pestanas<IdPestana>
      etiqueta="Secciones del artículo"
      activa={activa}
      onCambio={setActiva}
      pestanas={[
        {
          id: "resumen",
          etiqueta: "Resumen",
          contenido: (
            <div className="space-y-4">
              <AparienciaArticulo item={item} onCambio={() => { void onCambio(); }} onMensaje={onMensaje} />
              <DatosArticulo item={item} currency={currency} />
              <p className="text-sm">
                <span className="kicker">Actualizado</span>{" "}
                <span className="text-text-2"><time dateTime={item.updatedAt}>{fechaYHoraDePedido(item.updatedAt, new Date())}</time></span>
              </p>
              <AjusteExistencia item={item} cantidadRef={cantidadRef} onAplicado={ajusteAplicado} />
            </div>
          ),
        },
        {
          id: "editar",
          etiqueta: "Editar",
          contenido: (
            <EditarArticulo
              key={claveForm}
              item={item}
              categorias={categorias}
              currency={currency}
              precioRef={precioRef}
              onCancelar={() => setActiva("resumen")}
              onGuardado={() => {
                setActiva("resumen");
                onMensaje("Precio, IVA y mínimo actualizados.");
                void onCambio();
              }}
            />
          ),
        },
        {
          id: "historial",
          etiqueta: "Historial",
          contenido: <TrazabilidadArticulo itemId={item.id} recarga={recarga} />,
        },
      ]}
    />
  );
}
