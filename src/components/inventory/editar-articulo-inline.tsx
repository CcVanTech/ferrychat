"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { MAX_DESCRIPCION_ARTICULO, formatearPrecioArticulo, precioConIva } from "@/lib/inventario-ficha";
import { margenDeArticulo, calcularMargen } from "@/lib/margen";
import { parseMoneyToCents } from "@/lib/money";
import { fechaReposicionCorta } from "@/lib/inventario-reposicion";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { MosaicoCategoria } from "@/components/inventory/selector-icono";
import {
  codigoDeError, mensajeErrorCategoriaArticulo, opcionesCategoriaArticulo, type CategoriaDto,
} from "@/lib/inventario-categorias-ui";
import { cn } from "@/lib/utils";
import { textoIva } from "@/lib/inventario-editar";
import { ControlesImagen } from "@/components/inventory/apariencia-articulo";
import { MiniaturaArticulo } from "@/components/inventory/miniatura-articulo";
import type { Articulo } from "@/components/inventory/tipos-articulo";
import { VistaAmpliada } from "@/components/inventory/vista-ampliada";
import { TEXTO_FASE, type FaseFoto } from "@/components/inventory/foto-articulo";
import {
  MAX_NOMBRE, MAX_SKU, cuerpoDeCambios, errorDeServidor, estadoInicial, hayCambios,
  type CampoEdicion, type EstadoEdicion,
} from "@/lib/inventario-edicion";
import { fechaYHoraDePedido } from "@/lib/pedidos-fechas";
import { SelectorFamilia } from "@/components/inventory/selector-familia";
import { SIN_FAMILIA, type IndiceFamilias } from "@/lib/familias";
import { useZonaNegocio } from "@/components/zona-negocio";

/**
 * Datos del artículo en el cajón. `DatosArticulo` es la lectura (pestaña
 * «Resumen»); `EditarArticulo` es todo lo que cambia el artículo (pestaña
 * «Editar»): nombre, SKU, datos, categoría, ícono, ajuste y fondo, con vista previa
 * en vivo y UN solo guardado. La foto se aplica al elegirla. La existencia solo cambia con
 * «Ajustar existencia» (queda en la trazabilidad).
 */

export type ArticuloDatos = {
  id: string; sku: string; unit: string; priceMinor: number; taxRateBps: number | null;
  stock: number; minimumStock: number;
  /** 115 — presente solo si quien mira puede ver costos. */
  costMinor?: number | null;
  description?: string | null;
  restockDate?: string | null;
  /** 081 — categoría actual del artículo. */
  categoryId?: string | null;
  category?: { id: string; name: string; icon: string | null; active: boolean } | null;
};

export function DatosArticulo({ item, currency }: { item: ArticuloDatos & { updatedAt: string }; currency: string }) {
  const zona = useZonaNegocio();
  const ahora = new Date();
  const margen = typeof item.costMinor === "number"
    ? margenDeArticulo(item.priceMinor, item.costMinor)
    : null;
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
      <div><dt className="kicker">Precio sin IVA</dt><dd className="mt-0.5 font-semibold text-foreground">{formatearPrecioArticulo(BigInt(item.priceMinor), currency)}</dd></div>
      <div><dt className="kicker">Precio con IVA</dt><dd className="mt-0.5 font-semibold text-foreground">{formatearPrecioArticulo(precioConIva(item.priceMinor, item.taxRateBps), currency)}</dd></div>
      {item.costMinor !== undefined && (
        <div className="col-span-2 space-y-1 rounded-lg border border-border bg-muted/40 p-3">
          <dt className="kicker">Costo y margen</dt>
          {item.costMinor === null ? (
            <dd className="text-sm text-text-2">Sin costo registrado. No se calcula el margen.</dd>
          ) : (
            <dd className="space-y-1 text-sm">
              <p className="text-text-2">Costo unitario: <strong className="font-semibold tabular-nums text-foreground">{formatearPrecioArticulo(BigInt(item.costMinor), currency)}</strong></p>
              {margen && (margen.perdida ? (
                <p className="font-semibold text-danger-text">Se vende a pérdida: {formatearPrecioArticulo(BigInt(-margen.margenMinor), currency)}{margen.porcentaje !== null ? ` (${Math.abs(margen.porcentaje)} %)` : ""} por unidad.</p>
              ) : (
                <p className="text-text-2">Margen estimado: <strong className="font-semibold tabular-nums text-foreground">{formatearPrecioArticulo(BigInt(margen.margenMinor), currency)}</strong>{margen.porcentaje !== null ? ` (${margen.porcentaje} %)` : ""} por unidad.</p>
              ))}
              <p className="text-[11px] text-text-3">Margen bruto estimado sin impuestos, con el precio actual y sin descuentos.</p>
            </dd>
          )}
        </div>
      )}
      <div><dt className="kicker">Existencia</dt><dd className="mt-0.5 font-semibold tabular-nums text-foreground">{item.stock} {item.unit}</dd></div>
      <div><dt className="kicker">IVA</dt><dd className="mt-0.5 font-semibold text-foreground">{textoIva(item.taxRateBps)}</dd></div>
      <div><dt className="kicker">Mínimo</dt><dd className="mt-0.5 font-semibold tabular-nums text-foreground">{item.minimumStock}</dd></div>
      {item.restockDate && (
        <div><dt className="kicker">Reposición:</dt><dd className="mt-0.5 text-text-2"><time dateTime={item.restockDate}>{fechaReposicionCorta(item.restockDate, { zona, hoy: ahora })}</time></dd></div>
      )}
      <div className="col-span-2">
        <dt className="kicker">Descripción</dt>
        <dd className="mt-0.5 whitespace-pre-wrap break-words text-text-2">{item.description || "Sin descripción"}</dd>
      </div>
      <div className="col-span-2">
        <dt className="kicker">Categoría</dt>
        <dd className="mt-0.5 flex items-center gap-2 font-semibold text-foreground">
          {item.category ? (
            <>
              <MosaicoCategoria icono={item.category.icon} nombre={item.category.name} className="h-6 w-6" tamanoIcono="h-3.5 w-3.5" />
              <span className="min-w-0 truncate">{item.category.name}{!item.category.active && <span className="font-normal text-text-3"> (inactiva)</span>}</span>
            </>
          ) : <span className="font-normal text-text-3">Sin categoría</span>}
        </dd>
      </div>
      <div className="col-span-2">
        <dt className="kicker">Actualizado</dt>
        <dd className="mt-0.5 text-text-2"><time dateTime={item.updatedAt}>{fechaYHoraDePedido(item.updatedAt, ahora, zona)}</time></dd>
      </div>
    </dl>
  );
}

/** Encabezado de sección con un divisor a la derecha de la etiqueta («DATOS ──────»). */
function EncabezadoSeccion({ id, children }: { id: string; children: string }) {
  return (
    <h3 id={id} className="kicker flex items-center gap-3">
      <span>{children}</span>
      <span aria-hidden className="h-px flex-1 bg-border" />
    </h3>
  );
}

function Campo({ id, etiqueta, error, children }: { id: string; etiqueta: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{etiqueta}</Label>
      {children}
      {error && <p id={`${id}-error`} role="alert" className="text-[11px] text-danger-text">{error}</p>}
    </div>
  );
}

export function EditarArticulo({
  item,
  currency,
  onGuardado,
  onFotoCambio,
  onSucio,
  categorias = null,
  familias = null,
  precioRef,
  puedeEditarCosto = false,
}: {
  /** 081 — `null` si no se pudieron cargar: no se ofrece cambiar la categoría. */
  categorias?: readonly CategoriaDto[] | null;
  familias?: IndiceFamilias | null;
  /** 115 — solo quien puede ver/editar costos recibe el campo de costo. */
  puedeEditarCosto?: boolean;
  item: Articulo;
  currency: string;
  /** Tras guardar con éxito: el cajón se cierra y la pantalla recarga y avisa. */
  onGuardado: () => void;
  /** Tras elegir, cambiar o quitar la foto (se aplica al instante; no cierra). */
  onFotoCambio: () => void;
  /** Avisa si hay cambios sin guardar (para confirmar antes de salir). */
  onSucio: (sucio: boolean) => void;
  /** El cajón lleva el foco al precio cuando se pide «Editar» desde el menú de la fila. */
  precioRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const inicial = estadoInicial(item);
  const [actual, setActual] = useState<EstadoEdicion>(inicial);
  const [familiaTocada, tocarFamilia] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [errores, setErrores] = useState<Partial<Record<CampoEdicion, string>>>({});
  const [fase, setFase] = useState<FaseFoto | null>(null);
  const [ampliada, setAmpliada] = useState(false);
  const skuRef = useRef<HTMLInputElement>(null);
  const conCategorias = Boolean(categorias);
  const borrador = familiaTocada ? actual : { ...actual, familyId: inicial.familyId };
  const sucio = hayCambios(inicial, borrador, conCategorias);
  const ocupado = guardando || fase !== null;
  const { form } = actual;

  useEffect(() => { onSucio(sucio); }, [sucio, onSucio]);
  // Al desmontar (cerrar el cajón, cambiar de artículo) ya no hay nada pendiente.
  useEffect(() => () => onSucio(false), [onSucio]);

  const limpiar = (campo?: CampoEdicion) => {
    setMensaje("");
    setErrores((e) => (campo ? { ...e, [campo]: undefined } : {}));
  };
  const setForm = (cambio: Partial<EstadoEdicion["form"]>, campo: CampoEdicion) => {
    setActual((a) => ({ ...a, form: { ...a.form, ...cambio } }));
    limpiar(campo);
  };

  function descartar() {
    setActual(inicial);
    tocarFamilia(false);
    setMensaje("");
    setErrores({});
  }

  async function guardar(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ocupado) return;
    const c = cuerpoDeCambios(inicial, borrador, conCategorias);
    if (!c.ok) {
      setMensaje("Revisa los datos marcados.");
      setErrores({ [c.campo]: c.mensaje });
      event.currentTarget.querySelector<HTMLElement>(`[name="${c.campo}"]`)?.focus();
      return;
    }
    if (!c.cuerpo) return;
    setGuardando(true);
    limpiar();
    // Una sola llamada: o se guarda todo o no se guarda nada.
    const response = await fetch(`/api/inventory/${item.id}`, {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(c.cuerpo),
    }).catch(() => null);
    setGuardando(false);
    if (!response?.ok) {
      const codigo = await codigoDeError(response);
      const tipado = errorDeServidor(codigo);
      if (tipado?.campo) {
        setErrores({ [tipado.campo]: tipado.mensaje });
        setMensaje("No se guardó nada. Corrige el campo marcado.");
        if (tipado.campo === "sku") skuRef.current?.focus();
        return;
      }
      setMensaje(tipado?.mensaje ?? mensajeErrorCategoriaArticulo(codigo) ?? "No se pudo guardar. Intenta de nuevo.");
      return;
    }
    // Solo el botón Guardar cierra el cajón (lo hace quien me monta).
    onGuardado();
  }

  const apariencia = { icon: actual.apariencia.icon, imageFit: actual.apariencia.imageFit, imageBg: actual.apariencia.imageBg };
  const error = Boolean(mensaje) && sucio;
  const precioVivo = parseMoneyToCents(form.price);
  const costoVivo = puedeEditarCosto && actual.cost.trim() ? parseMoneyToCents(actual.cost) : null;
  const margenVivo = precioVivo !== null && costoVivo !== null
    ? calcularMargen({ precioUnitarioMinor: precioVivo, costoUnitarioMinor: costoVivo })
    : null;

  return (
    <form className="space-y-8" onSubmit={guardar} noValidate aria-busy={ocupado || undefined}>
      {/* Vista previa en vivo: pegada al borde superior del área de scroll (el cajón no deja
          padding arriba), con fondo opaco y por encima del contenido. */}
      <div className="sticky top-0 z-20 -mx-[18px] flex items-center gap-3 border-b bg-background px-[18px] py-3">
        <button
          type="button" onClick={() => setAmpliada(true)}
          aria-label={`Ver la imagen de ${actual.name.trim() || item.name} en grande`}
          title="Ver en grande"
          className="relative shrink-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft"
        >
          {/* Sin borde interno: el fondo elegido llena TODO el recuadro; solo hay un aro exterior. */}
          <MiniaturaArticulo nombre={actual.name.trim() || item.name} imagenUrl={item.imageUrl} icono={item.category?.icon}
            apariencia={apariencia} tamano="xl" className="border-0 ring-1 ring-border" />
          {fase && (
            <span role="status" className="absolute inset-0 grid place-items-center rounded-xl bg-overlay text-center">
              <span className="flex flex-col items-center gap-1 rounded-md bg-background px-2 py-1 text-[11px] font-semibold text-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                {TEXTO_FASE[fase]}
              </span>
            </span>
          )}
        </button>
        <div className="min-w-0">
          <p className="kicker">Vista previa</p>
          <p className="truncate text-sm font-semibold text-foreground">{actual.name.trim() || item.name}</p>
          <p className="truncate font-mono text-xs text-text-3">{actual.sku.trim() || item.sku} · {item.unit}</p>
          <p className="mt-0.5 text-[11px] text-text-3">Así se ve en la tarjeta. Toca para ampliarla.</p>
        </div>
      </div>

      <section aria-labelledby="editar-datos" className="space-y-3">
        <EncabezadoSeccion id="editar-datos">Datos</EncabezadoSeccion>
        <Campo id="editar-nombre" etiqueta="Nombre" error={errores.name}>
          <Input id="editar-nombre" name="name" maxLength={MAX_NOMBRE + 40} className="h-9 text-[13px] md:h-8" value={actual.name} disabled={ocupado}
            aria-invalid={errores.name ? true : undefined} aria-describedby={errores.name ? "editar-nombre-error" : undefined}
            onChange={(e) => { setActual((a) => ({ ...a, name: e.target.value })); limpiar("name"); }} />
        </Campo>
        <Campo id="editar-sku" etiqueta="SKU" error={errores.sku}>
          <Input id="editar-sku" name="sku" ref={skuRef} maxLength={MAX_SKU + 20} className="h-9 font-mono text-[13px] md:h-8" value={actual.sku} disabled={ocupado}
            aria-invalid={errores.sku ? true : undefined} aria-describedby={errores.sku ? "editar-sku-error" : "editar-sku-ayuda"}
            onChange={(e) => { setActual((a) => ({ ...a, sku: e.target.value })); limpiar("sku"); }} />
          <p id="editar-sku-ayuda" className="text-[11px] text-text-3">
            Es la llave de la importación CSV: si lo cambias, un CSV con el SKU anterior creará un artículo nuevo. Los pedidos ya confirmados conservan el suyo.
          </p>
        </Campo>
        <Campo id="editar-descripcion" etiqueta="Descripción (opcional)" error={errores.description}>
          <Textarea id="editar-descripcion" name="description" rows={2} maxLength={MAX_DESCRIPCION_ARTICULO}
            value={actual.description} disabled={ocupado} aria-invalid={errores.description ? true : undefined}
            aria-describedby={errores.description ? "editar-descripcion-error" : undefined}
            onChange={(e) => { setActual((a) => ({ ...a, description: e.target.value })); limpiar("description"); }} />
        </Campo>
        <div className="grid grid-cols-2 gap-2">
          <Campo id="editar-precio" etiqueta={`Precio (${currency})`} error={errores.price}>
            <Input id="editar-precio" name="price" ref={precioRef} inputMode="decimal" className="h-9 text-[13px] md:h-8" value={form.price} disabled={ocupado}
              aria-invalid={errores.price ? true : undefined} aria-describedby={errores.price ? "editar-precio-error" : undefined}
              onChange={(e) => setForm({ price: e.target.value }, "price")} />
          </Campo>
          <Campo id="editar-iva" etiqueta="IVA %" error={errores.taxPercent}>
            <Input id="editar-iva" name="taxPercent" inputMode="decimal" placeholder="Sin IVA" className="h-9 text-[13px] md:h-8" value={form.taxPercent} disabled={ocupado}
              aria-invalid={errores.taxPercent ? true : undefined} aria-describedby={errores.taxPercent ? "editar-iva-error" : undefined}
              onChange={(e) => setForm({ taxPercent: e.target.value }, "taxPercent")} />
          </Campo>
          <Campo id="editar-minimo" etiqueta="Stock mínimo" error={errores.minimumStock}>
            <Input id="editar-minimo" name="minimumStock" type="number" min="0" step="1" className="h-9 text-[13px] md:h-8" value={form.minimumStock} disabled={ocupado}
              aria-invalid={errores.minimumStock ? true : undefined} aria-describedby={errores.minimumStock ? "editar-minimo-error" : undefined}
              onChange={(e) => setForm({ minimumStock: e.target.value }, "minimumStock")} />
          </Campo>
          {puedeEditarCosto && (
            <Campo id="editar-costo" etiqueta={`Costo (${currency}, sin impuesto)`} error={errores.cost}>
              <Input id="editar-costo" name="cost" inputMode="decimal" placeholder="Sin costo" className="h-11 text-[13px] md:h-8"
                value={actual.cost} disabled={ocupado}
                aria-invalid={errores.cost ? true : undefined}
                aria-describedby={errores.cost ? "editar-costo-error" : "editar-costo-ayuda"}
                onChange={(e) => { setActual((a) => ({ ...a, cost: e.target.value })); limpiar("cost"); }} />
              <p id="editar-costo-ayuda" className="text-[11px] text-text-3">
                Lo que te cuesta cada unidad. Déjalo vacío si no lo conoces: no se estima el margen.
              </p>
            </Campo>
          )}
          {categorias && (
            <Campo id="editar-categoria" etiqueta="Categoría">
              <Select id="editar-categoria" size="xs" value={actual.categoryId} disabled={ocupado}
                onChange={(e) => { setActual((a) => ({ ...a, categoryId: e.target.value })); limpiar(); }}>
                <option value="">Sin categoría</option>
                {opcionesCategoriaArticulo(categorias, item.categoryId ?? null).map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
              </Select>
            </Campo>
          )}
          {familias && (
            <div className="col-span-2 min-w-0">
              <Campo id="editar-familia" etiqueta="Familia">
                <SelectorFamilia id="editar-familia" size="xs" indice={familias} value={borrador.familyId}
                  disabled={ocupado} opciones={[{ valor: "", etiqueta: SIN_FAMILIA }]}
                  onCambio={(familyId) => { tocarFamilia(familyId !== inicial.familyId); setActual((a) => ({ ...a, familyId })); limpiar(); }} />
              </Campo>
            </div>
          )}
        </div>
        {margenVivo && (
          <p role="status" className={cn("text-xs", margenVivo.perdida ? "font-semibold text-danger-text" : "text-text-2")}>
            {margenVivo.perdida
              ? `Se vende a pérdida: pierdes ${formatearPrecioArticulo(BigInt(-margenVivo.margenMinor), currency)} por unidad${margenVivo.porcentaje !== null ? ` (${Math.abs(margenVivo.porcentaje)} %)` : ""}.`
              : `Margen estimado: ${formatearPrecioArticulo(BigInt(margenVivo.margenMinor), currency)} por unidad${margenVivo.porcentaje !== null ? ` (${margenVivo.porcentaje} %)` : ""}.`}
          </p>
        )}
        <p className="text-[11px] text-text-3">
          El precio nuevo aplica a los pedidos que se confirmen de aquí en adelante; los confirmados conservan el suyo.
          La existencia solo cambia con «Ajustar existencia» (pestaña Resumen).
        </p>
      </section>

      <section aria-labelledby="editar-imagen" className="space-y-3">
        <EncabezadoSeccion id="editar-imagen">Imagen</EncabezadoSeccion>
        <ControlesImagen
          item={item}
          valor={actual.apariencia}
          onCambio={(cambio) => { setActual((a) => ({ ...a, apariencia: { ...a.apariencia, ...cambio } })); limpiar(); }}
          deshabilitado={ocupado}
          subiendo={fase !== null}
          onFase={setFase}
          onFotoCambio={onFotoCambio}
        />
      </section>

      {/* Un único pie fijo: guardar y descartar solo cuando hay cambios. */}
      <div className="sticky bottom-0 z-20 -mx-[18px] flex min-h-[3.25rem] items-center gap-2 border-t bg-background px-[18px] pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2">
        <p role="status" className={cn("min-w-0 flex-1 text-[11px] leading-snug", error ? "text-danger-text" : "text-text-2")}>
          {mensaje || (sucio ? "Hay cambios sin guardar." : "")}
        </p>
        <Button size="sm" type="button" variant="outline" className="min-h-9 shrink-0" disabled={!sucio || ocupado} onClick={descartar}>Descartar</Button>
        <Button size="sm" type="submit" className="min-h-9 shrink-0" disabled={!sucio || ocupado}>{guardando ? "Guardando…" : "Guardar"}</Button>
      </div>

      {ampliada && (
        <VistaAmpliada
          nombre={actual.name.trim() || item.name} imagenUrl={item.imageUrl} icono={item.category?.icon}
          apariencia={apariencia} onCerrar={() => setAmpliada(false)}
        />
      )}
    </form>
  );
}
