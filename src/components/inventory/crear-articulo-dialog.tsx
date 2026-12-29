"use client";

import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { MAX_DESCRIPCION_ARTICULO } from "@/lib/inventario-ficha";
import { ElegirFotoNueva, subirFotoDeArticulo } from "@/components/inventory/foto-articulo";
import { parseMoneyToCents } from "@/lib/money";
import { calcularMargen } from "@/lib/margen";
import { formatearPrecioArticulo } from "@/lib/inventario-ficha";
import { SelectorFamilia } from "@/components/inventory/selector-familia";
import { SIN_FAMILIA, type IndiceFamilias } from "@/lib/familias";
import { AyudaCampo } from "@/components/inventory/ayuda-campo";
import { DesgloseIva, InputTarifaPersonalizada, SelectorIva, esPersonalizada } from "@/components/inventory/campo-iva";
import { MENSAJE_TARIFA_INVALIDA, tarifaDeSeleccion, type OpcionIva } from "@/lib/inventario-iva";
import { cn } from "@/lib/utils";
import {
  codigoDeError, mensajeErrorCategoriaArticulo, opcionesCategoriaArticulo, type CategoriaDto,
} from "@/lib/inventario-categorias-ui";

/**
 * Alta de un artículo en diálogo modal. Se abre desde «Agregar artículo» de la
 * cabecera o del estado vacío. Va a `document.body` por portal: la pantalla
 * tiene contenedores con overflow y el diálogo no debe quedar recortado.
 */

const FORM_VACIO = {
  sku: "", name: "", description: "", unit: "pieza", price: "", cost: "", iva: "" as OpcionIva, taxPercent: "", stock: "0", minimumStock: "0",
};

function TituloSeccion({ titulo, ayuda }: { titulo: string; ayuda?: string }) {
  return (
    <div className="flex items-center gap-0.5">
      <h3 className="text-sm font-bold text-foreground">{titulo}</h3>
      {ayuda && <AyudaCampo texto={ayuda} etiqueta={`Más información sobre ${titulo}`} />}
    </div>
  );
}

function Campo({
  id, etiqueta, ayuda, className, children,
}: {
  id: string; etiqueta: string; ayuda?: string; className?: string; children: React.ReactNode;
}) {
  return (
    <div className={cn("min-w-0 space-y-1.5", className)} data-campo={id}>
      <div className="flex min-h-6 items-center gap-0.5">
        <Label htmlFor={id} className="text-[13px] leading-tight">{etiqueta}</Label>
        {ayuda && <AyudaCampo texto={ayuda} etiqueta={`Más información sobre ${etiqueta}`} campoId={id} />}
      </div>
      {children}
    </div>
  );
}

export function CrearArticuloDialog({
  currency,
  categorias = null,
  familias = null,
  onCerrar,
  onCreado,
  puedeEditarCosto = false,
}: {
  currency: string;
  /** 115/117 — mostrar y capturar costo/margen solo con permiso. */
  puedeEditarCosto?: boolean;
  /** 081 — `null` si no se pudieron cargar: el selector no se muestra. */
  categorias?: readonly CategoriaDto[] | null;
  familias?: IndiceFamilias | null;
  onCerrar: () => void;
  /** `aviso`: algo que decirle al usuario tras crear (p. ej. la foto no se pudo subir). */
  onCreado: (aviso?: string) => void;
}) {
  const [form, setForm] = useState(FORM_VACIO);
  const [categoryId, setCategoryId] = useState("");
  const [familyId, setFamilyId] = useState("");
  const [foto, setFoto] = useState<Blob | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titulo = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !guardando) onCerrar();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCerrar, guardando]);

  async function guardar(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const priceMinor = parseMoneyToCents(form.price);
    const costCrudo = puedeEditarCosto ? form.cost.trim() : "";
    const costMinor = costCrudo ? parseMoneyToCents(costCrudo) : null;
    const tarifa = tarifaDeSeleccion(form);
    const stock = Number(form.stock);
    const minimumStock = Number(form.minimumStock);
    if (priceMinor === null || (costCrudo && costMinor === null)) {
      setError(priceMinor === null ? "Revisa el precio." : "Revisa el costo de adquisición.");
      return;
    }
    if (!tarifa.ok) {
      setError(MENSAJE_TARIFA_INVALIDA);
      return;
    }
    setGuardando(true);
    setError(null);
    const response = await fetch("/api/inventory", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        sku: form.sku, name: form.name, description: form.description, unit: form.unit, priceMinor,
        ...(costMinor !== null ? { costMinor } : {}),
        taxRateBps: tarifa.bps,
        stock, minimumStock,
        ...(categorias && categoryId ? { categoryId } : {}),
        ...(familias && familyId ? { familyId } : {}),
      }),
    }).catch(() => null);
    if (!response?.ok) {
      setGuardando(false);
      const code = await codigoDeError(response);
      setError(
        (code === "familia_invalida" ? "La familia ya no está disponible. Elige otra o deja el artículo sin familia." : mensajeErrorCategoriaArticulo(code))
          ?? (response?.status === 409 ? "Ese SKU ya existe." : "No se pudo guardar el artículo.")
      );
      return;
    }
    // La foto se sube con el id nuevo; si falla, el artículo ya quedó creado.
    let aviso: string | undefined;
    if (foto) {
      const id = ((await response.json().catch(() => null)) as { item?: { id?: string } } | null)?.item?.id;
      const subida = id ? await subirFotoDeArticulo(id, foto) : null;
      if (!subida?.ok) aviso = "El artículo se creó, pero la foto no se pudo subir. Agrégala desde su ficha.";
    }
    setGuardando(false);
    onCreado(aviso);
  }

  const precioVivo = parseMoneyToCents(form.price);
  const costoVivo = puedeEditarCosto && form.cost.trim() ? parseMoneyToCents(form.cost) : null;
  const margenVivo = precioVivo !== null && costoVivo !== null
    ? calcularMargen({ precioUnitarioMinor: precioVivo, costoUnitarioMinor: costoVivo })
    : null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titulo}
      onClick={() => { if (!guardando) onCerrar(); }}
    >
      <form
        onSubmit={guardar}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-lg border bg-popover shadow-pop sm:max-h-[90dvh]"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-4">
          <h2 id={titulo} className="text-base font-bold text-foreground">Agregar artículo</h2>
        </header>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-4">
          <section aria-labelledby={`${titulo}-datos`} className="space-y-4">
            <TituloSeccion titulo="Datos del artículo" />
            <div className="grid grid-cols-1 items-start gap-x-4 gap-y-4 sm:grid-cols-2">
              <Campo id="articulo-sku" etiqueta="SKU" ayuda="El SKU identifica el artículo en pedidos, importaciones y búsquedas; no se puede repetir.">
                <Input id="articulo-sku" required autoFocus maxLength={80} className="h-11 text-sm" value={form.sku} disabled={guardando}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })} />
              </Campo>
              <Campo id="articulo-nombre" etiqueta="Nombre">
                <Input id="articulo-nombre" required maxLength={160} className="h-11 text-sm" value={form.name} disabled={guardando}
                  onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </Campo>
              <Campo id="articulo-descripcion" etiqueta="Descripción (opcional)" className="sm:col-span-2">
                <Textarea id="articulo-descripcion" rows={3} maxLength={MAX_DESCRIPCION_ARTICULO}
                  className="min-h-[92px] text-sm leading-relaxed"
                  value={form.description} disabled={guardando}
                  onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </Campo>
              <Campo id="articulo-unidad" etiqueta="Unidad" ayuda="Cómo se cuenta el artículo: pieza, metro, kilo, caja…">
                <Input id="articulo-unidad" required maxLength={32} className="h-11 text-sm" value={form.unit} disabled={guardando}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })} />
              </Campo>
              <ElegirFotoNueva foto={foto} onChange={setFoto} disabled={guardando} nombre={form.name} />
            </div>
          </section>

          <section aria-labelledby={`${titulo}-precio`} className="space-y-4 border-t border-border pt-6">
            <TituloSeccion titulo="Precio y costo" ayuda="Margen bruto estimado sin impuestos, con el precio y costo actuales. Si el precio queda bajo costo, podrás autorizarlo desde la ficha." />
            <div className="grid grid-cols-1 items-start gap-x-4 gap-y-4 sm:grid-cols-2">
              <Campo id="articulo-precio" etiqueta={`Precio base sin IVA (${currency})`} ayuda="Precio unitario sin impuesto. El precio nuevo aplica a los pedidos que se confirmen de aquí en adelante.">
                <Input id="articulo-precio" required inputMode="decimal" placeholder="0.00" className="h-11 text-sm tabular-nums" value={form.price} disabled={guardando}
                  onChange={(e) => setForm({ ...form, price: e.target.value })} />
              </Campo>
              {puedeEditarCosto && (
                <Campo id="articulo-costo" etiqueta={`Costo de adquisición (${currency})`} ayuda="Lo que te cuesta cada unidad, sin impuesto. Déjalo vacío si no lo conoces: no se estima el margen.">
                  <Input id="articulo-costo" inputMode="decimal" placeholder="Sin costo" className="h-11 text-sm tabular-nums" value={form.cost} disabled={guardando}
                    onChange={(e) => setForm({ ...form, cost: e.target.value })} />
                </Campo>
              )}
              <Campo id="articulo-iva" etiqueta="IVA (opcional)" className="sm:col-span-2">
                <SelectorIva id="articulo-iva" valor={form.iva} disabled={guardando}
                  onCambio={(iva) => { setForm({ ...form, iva }); setError(null); }} />
              </Campo>
              {esPersonalizada(form) && (
                <Campo id="articulo-tarifa" etiqueta="Tarifa personalizada (%)" className="sm:col-span-2">
                  <InputTarifaPersonalizada id="articulo-tarifa" valor={form.taxPercent} disabled={guardando}
                    onCambio={(taxPercent) => { setForm({ ...form, taxPercent }); setError(null); }} />
                </Campo>
              )}
              <div className="sm:col-span-2"><DesgloseIva priceMinor={precioVivo} seleccion={form} currency={currency} /></div>
            </div>
            {puedeEditarCosto && (
              <p role="status" className={cn("text-xs leading-relaxed", margenVivo?.perdida ? "font-semibold text-danger-text" : "text-text-2")}>
                {form.cost.trim() === ""
                  ? "Sin costo registrado: no se estima el margen."
                  : !margenVivo
                    ? "Revisa el precio y el costo para ver el margen."
                    : margenVivo.perdida
                      ? `Se vende a pérdida: pierdes ${formatearPrecioArticulo(BigInt(-margenVivo.margenMinor), currency)} por unidad${margenVivo.porcentaje !== null ? ` (${Math.abs(margenVivo.porcentaje)} %)` : ""}.`
                      : margenVivo.margenMinor === 0
                        ? "Margen cero: el precio iguala al costo; se guarda sin bloqueo."
                        : `Margen estimado: ${formatearPrecioArticulo(BigInt(margenVivo.margenMinor), currency)} por unidad${margenVivo.porcentaje !== null ? ` (${margenVivo.porcentaje} %)` : ""}.`}
              </p>
            )}
          </section>

          <section aria-labelledby={`${titulo}-existencias`} className="space-y-4 border-t border-border pt-6">
            <TituloSeccion titulo="Existencias" />
            <div className="grid grid-cols-1 items-start gap-x-4 gap-y-4 sm:grid-cols-2">
              <Campo id="articulo-existencia" etiqueta="Existencia inicial" ayuda="Unidades disponibles al crear el artículo. Después solo cambia con ajustes de existencia.">
                <Input id="articulo-existencia" required type="number" min="0" step="1" className="h-11 text-sm tabular-nums" value={form.stock} disabled={guardando}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })} />
              </Campo>
              <Campo id="articulo-minimo" etiqueta="Stock mínimo" ayuda="Aviso de stock bajo cuando la existencia llega a este número o menos.">
                <Input id="articulo-minimo" required type="number" min="0" step="1" className="h-11 text-sm tabular-nums" value={form.minimumStock} disabled={guardando}
                  onChange={(e) => setForm({ ...form, minimumStock: e.target.value })} />
              </Campo>
            </div>
          </section>

          {(categorias || familias) && (
            <section aria-labelledby={`${titulo}-clasificacion`} className="space-y-4 border-t border-border pt-6">
              <TituloSeccion titulo="Clasificación" />
              <div className="grid grid-cols-1 items-start gap-x-4 gap-y-4 sm:grid-cols-2">
                {categorias && (
                  <Campo id="articulo-categoria" etiqueta="Categoría (opcional)" className={familias ? undefined : "sm:col-span-2"}>
                    <div className="[&_select]:h-11 [&_select]:text-sm">
                      <Select id="articulo-categoria" value={categoryId} disabled={guardando}
                        onChange={(e) => setCategoryId(e.target.value)}>
                        <option value="">Sin categoría</option>
                        {opcionesCategoriaArticulo(categorias, null).map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
                      </Select>
                    </div>
                  </Campo>
                )}
                {familias && (
                  <Campo id="articulo-familia" etiqueta="Familia (opcional)" ayuda="Agrupa artículos por ramas y subfamilias para filtrar y aplicar promociones." className={categorias ? undefined : "sm:col-span-2"}>
                    <div className="[&_select]:h-11 [&_select]:text-sm">
                      <SelectorFamilia id="articulo-familia" indice={familias} value={familyId}
                        onCambio={setFamilyId} disabled={guardando} opciones={[{ valor: "", etiqueta: SIN_FAMILIA }]} />
                    </div>
                  </Campo>
                )}
              </div>
            </section>
          )}
        </div>

        <footer className="shrink-0 border-t border-border bg-popover px-5 py-3">
          {error && <p role="alert" className="mb-2 text-sm text-danger-text">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" className="min-h-11 sm:min-h-9" disabled={guardando} onClick={onCerrar}>Cancelar</Button>
            <Button type="submit" className="min-h-11 sm:min-h-9" disabled={guardando}>{guardando ? "Guardando…" : "Guardar artículo"}</Button>
          </div>
        </footer>
      </form>
    </div>,
    document.body
  );
}
