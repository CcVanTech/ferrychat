import React, { useState, useEffect } from 'react';
import { X, Save, AlertCircle } from 'lucide-react';
import { Producto, UnidadMedida, OrganizacionInventario } from '@/types';
import { INITIAL_ORG_INVENTARIO } from '@/lib/constants';

interface ProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (p: Omit<Producto, 'id'> | Producto) => void;
  producto?: Producto | null;
  orgInventario?: OrganizacionInventario;
}

const UNIDADES: UnidadMedida[] = [
  'unidad',
  'kg',
  'metro',
  'litro',
  'juego',
  'galón',
  'rollo',
  'caja',
  'par',
];

export const ProductModal: React.FC<ProductModalProps> = ({
  isOpen,
  onClose,
  onSave,
  producto,
  orgInventario = INITIAL_ORG_INVENTARIO,
}) => {
  const isEditing = Boolean(producto);

  const familiasList = orgInventario.familias.length > 0 ? orgInventario.familias : INITIAL_ORG_INVENTARIO.familias;
  const categoriasList = orgInventario.categorias.length > 0 ? orgInventario.categorias : INITIAL_ORG_INVENTARIO.categorias;

  const [sku, setSku] = useState('');
  const [nombre, setNombre] = useState('');
  const [unidad, setUnidad] = useState<string>('unidad');
  const [precio, setPrecio] = useState<number | string>(0);
  const [stock, setStock] = useState<number | string>(0);
  const [min, setMin] = useState<number | string>(5);
  const [familia, setFamilia] = useState<string>(familiasList[0] || 'General');
  const [subfamilia, setSubfamilia] = useState<string>('');
  const [categoria, setCategoria] = useState<string>(categoriasList[0] || 'General');
  const [grabaIva, setGrabaIva] = useState<boolean>(true);
  const [ivaPorcentaje, setIvaPorcentaje] = useState<number | string>(15);
  const [descripcion, setDescripcion] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (producto) {
      setSku(producto.sku);
      setNombre(producto.nombre);
      setUnidad(producto.unidad);
      setPrecio(producto.precio);
      setStock(producto.stock);
      setMin(producto.min);
      const initFam = producto.familia || familiasList[0] || 'General';
      setFamilia(initFam);
      const matchingSubs = orgInventario.subfamilias.filter((s) => s.familia === initFam);
      setSubfamilia(producto.subfamilia || matchingSubs[0]?.nombre || 'General');
      setCategoria(producto.categoria || 'General');
      const hasIva = producto.grabaIva !== undefined ? producto.grabaIva : true;
      setGrabaIva(hasIva);
      setIvaPorcentaje(
        hasIva ? (producto.ivaPorcentaje !== undefined ? producto.ivaPorcentaje : 15) : 15
      );
      setDescripcion(producto.descripcion || '');
    } else {
      const initFam = familiasList[0] || 'General';
      const matchingSubs = orgInventario.subfamilias.filter((s) => s.familia === initFam);
      setSku('');
      setNombre('');
      setUnidad('unidad');
      setPrecio('');
      setStock('');
      setMin(5);
      setFamilia(initFam);
      setSubfamilia(matchingSubs[0]?.nombre || 'General');
      setCategoria(categoriasList[0] || 'General');
      setGrabaIva(true);
      setIvaPorcentaje(15);
      setDescripcion('');
    }
    setError(null);
  }, [producto, isOpen, orgInventario]);

  if (!isOpen) return null;

  const subfamiliasForFamilia = orgInventario.subfamilias.filter((s) => s.familia === familia);
  const subfamiliaOptions = Array.from(
    new Set([
      ...subfamiliasForFamilia.map((s) => s.nombre),
      ...(subfamilia ? [subfamilia] : []),
      'General',
    ])
  );
  const familiaOptions = Array.from(new Set([...familiasList, ...(familia ? [familia] : []), 'General']));
  const categoriaOptions = Array.from(new Set([...categoriasList, ...(categoria ? [categoria] : []), 'General']));

  const parsedPrecioPreview = typeof precio === 'string' ? parseFloat(precio) || 0 : precio;
  const parsedIvaPreview = typeof ivaPorcentaje === 'string' ? parseFloat(ivaPorcentaje) || 0 : ivaPorcentaje;
  const precioConIvaPreview = grabaIva
    ? parsedPrecioPreview * (1 + Math.max(0, parsedIvaPreview) / 100)
    : parsedPrecioPreview;

  const handleFamiliaChange = (newFam: string) => {
    setFamilia(newFam);
    const subs = orgInventario.subfamilias.filter((s) => s.familia === newFam);
    if (subs.length > 0) {
      setSubfamilia(subs[0].nombre);
    } else {
      setSubfamilia('General');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!sku.trim()) {
      setError('El código SKU es obligatorio (ej.: MAR-016).');
      return;
    }
    if (!nombre.trim()) {
      setError('El nombre del producto es obligatorio.');
      return;
    }

    const numPrecio = typeof precio === 'string' ? parseFloat(precio) : precio;
    const numStock = typeof stock === 'string' ? parseInt(stock, 10) : stock;
    const numMin = typeof min === 'string' ? parseInt(min, 10) : min;
    const numIva = typeof ivaPorcentaje === 'string' ? parseFloat(ivaPorcentaje) : ivaPorcentaje;

    if (isNaN(numPrecio) || numPrecio < 0) {
      setError('El precio debe ser un número válido mayor o igual a 0.');
      return;
    }
    if (isNaN(numStock) || numStock < 0) {
      setError('El stock debe ser un número entero mayor o igual a 0.');
      return;
    }
    if (isNaN(numMin) || numMin < 0) {
      setError('El stock mínimo de alerta debe ser un número entero mayor o igual a 0.');
      return;
    }
    if (grabaIva && (isNaN(numIva) || numIva < 0 || numIva > 100)) {
      setError('El porcentaje de IVA debe estar entre 0% y 100%.');
      return;
    }

    const finalIvaPct = grabaIva ? Number(numIva.toFixed(2)) : 0;

    if (isEditing && producto) {
      onSave({
        ...producto,
        sku: sku.trim().toUpperCase(),
        nombre: nombre.trim(),
        unidad,
        precio: numPrecio,
        stock: numStock,
        min: numMin,
        familia,
        subfamilia,
        categoria,
        grabaIva,
        ivaPorcentaje: finalIvaPct,
        descripcion: descripcion.trim(),
      });
    } else {
      onSave({
        sku: sku.trim().toUpperCase(),
        nombre: nombre.trim(),
        unidad,
        precio: numPrecio,
        stock: numStock,
        min: numMin,
        familia,
        subfamilia,
        categoria,
        grabaIva,
        ivaPorcentaje: finalIvaPct,
        descripcion: descripcion.trim(),
      });
    }

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        className="w-full max-w-lg rounded-xl border p-6 shadow-xl animate-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto"
        style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
      >
        <div className="flex items-center justify-between border-b pb-3 mb-4" style={{ borderColor: 'var(--line)' }}>
          <h3 className="text-lg font-bold" style={{ color: 'var(--ink)' }}>
            {isEditing ? 'Editar producto' : 'Nuevo producto'}
          </h3>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div
            className="mb-4 flex items-center gap-2 rounded-lg p-3 text-xs font-semibold"
            style={{ background: 'var(--bad-bg)', color: 'var(--bad)' }}
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                Código SKU *
              </label>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="Ej.: TAL-600"
                className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                Unidad de medida
              </label>
              <select
                value={unidad}
                onChange={(e) => setUnidad(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              >
                {UNIDADES.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
              Nombre del producto *
            </label>
            <input
              type="text"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej.: Martillo de carpintero 16 oz"
              className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-hidden"
              style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                Precio ($ USD) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={precio}
                onChange={(e) => setPrecio(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                Stock actual *
              </label>
              <input
                type="number"
                min="0"
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                placeholder="0"
                className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                Stock mínimo alerta *
              </label>
              <input
                type="number"
                min="0"
                value={min}
                onChange={(e) => setMin(e.target.value)}
                placeholder="5"
                className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                required
              />
            </div>
          </div>

          {/* Configuración de IVA (Ecuador 15% por defecto, editable) */}
          <div
            className="rounded-lg border p-3 space-y-2"
            style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer select-none" style={{ color: 'var(--ink)' }}>
                <input
                  type="checkbox"
                  checked={grabaIva}
                  onChange={(e) => setGrabaIva(e.target.checked)}
                  className="h-4 w-4 rounded accent-emerald-600 cursor-pointer"
                />
                <span>Este producto grava IVA</span>
              </label>

              <div className="flex items-center gap-2">
                <label className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                  Tarifa IVA (%):
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  disabled={!grabaIva}
                  value={grabaIva ? ivaPorcentaje : 0}
                  onChange={(e) => setIvaPorcentaje(e.target.value)}
                  className="w-20 rounded-lg border px-2.5 py-1 text-xs font-bold text-center tabular-nums disabled:opacity-50 focus:outline-hidden"
                  style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] pt-1 border-t" style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}>
              <span>
                {grabaIva
                  ? `Aplica ${Math.max(0, parsedIvaPreview)}% de IVA (Ecuador estándar: 15%)`
                  : 'Producto exento · No grava IVA (0%)'}
              </span>
              <span className="font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
                PVP c/IVA: ${precioConIvaPreview.toFixed(2)}
              </span>
            </div>
          </div>

          {/* Organización: Familia, Subfamilia y Categoría */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                Familia
              </label>
              <select
                value={familia}
                onChange={(e) => handleFamiliaChange(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              >
                {familiaOptions.map((fam) => (
                  <option key={fam} value={fam}>
                    {fam}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                Subfamilia
              </label>
              <select
                value={subfamilia}
                onChange={(e) => setSubfamilia(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              >
                {subfamiliaOptions.map((sub) => (
                  <option key={sub} value={sub}>
                    {sub}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                Categoría
              </label>
              <select
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              >
                {categoriaOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
              Descripción / Observaciones (opcional)
            </label>
            <textarea
              rows={2}
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              placeholder="Detalles sobre marca, especificaciones, ubicación en almacén..."
              className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-hidden"
              style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t" style={{ borderColor: 'var(--line)' }}>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border px-4 py-2 text-sm font-semibold transition-opacity hover:opacity-80"
              style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
              style={{ background: 'var(--accent)' }}
            >
              <Save className="h-4 w-4" />
              <span>{isEditing ? 'Guardar cambios' : 'Crear producto'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
