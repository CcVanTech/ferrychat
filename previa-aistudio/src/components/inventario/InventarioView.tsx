import React, { useState } from 'react';
import {
  Search,
  Plus,
  Trash2,
  Edit2,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
  RefreshCw,
  Boxes,
  FolderTree,
  BellRing,
  PackagePlus,
  Calendar,
  X,
} from 'lucide-react';
import {
  Producto,
  Movimiento,
  TipoMovimiento,
  OrganizacionInventario,
} from '@/types';
import { ProductModal } from './ProductModal';

interface InventarioViewProps {
  productos: Producto[];
  movimientos: Movimiento[];
  orgInventario: OrganizacionInventario;
  onSaveOrgInventario: (org: OrganizacionInventario) => void;
  onAdjustStock: (
    sku: string,
    tipo: TipoMovimiento,
    cant: number,
    motivo: string,
    fechaPersonalizada?: string
  ) => { success: boolean; error?: string };
  onAddProduct: (p: Omit<Producto, 'id'>) => void;
  onUpdateProduct: (p: Producto) => void;
  onDeleteProduct: (id: string) => void;
  isModalOpen: boolean;
  setIsModalOpen: (open: boolean) => void;
}

type InventarioSubTab = 'inventario' | 'organizacion' | 'movimiento' | 'alerta';

const getTodayIso = () => new Date().toISOString().split('T')[0];

export const InventarioView: React.FC<InventarioViewProps> = ({
  productos,
  movimientos,
  orgInventario,
  onSaveOrgInventario,
  onAdjustStock,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  isModalOpen,
  setIsModalOpen,
}) => {
  const [subTab, setSubTab] = useState<InventarioSubTab>('inventario');

  // Main inventory tab filters & states
  const [search, setSearch] = useState('');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [selectedFamilia, setSelectedFamilia] = useState<string>('todas');
  const [selectedSubfamilia, setSelectedSubfamilia] = useState<string>('todas');
  const [selectedCategory, setSelectedCategory] = useState<string>('todas');
  const [abiertoSku, setAbiertoSku] = useState<string | null>(null);

  // Inline adjustment form state
  const [tipoAdj, setTipoAdj] = useState<TipoMovimiento>('entrada');
  const [cantAdj, setCantAdj] = useState<number>(1);
  const [fechaAdj, setFechaAdj] = useState<string>(getTodayIso);
  const [motivoAdj, setMotivoAdj] = useState<string>('');
  const [adjError, setAdjError] = useState<string | null>(null);

  // Edit product modal state
  const [editingProduct, setEditingProduct] = useState<Producto | null>(null);

  // Product delete confirm state
  const [productToDelete, setProductToDelete] = useState<Producto | null>(null);

  // Restock modal state (requires reviewing/selecting replenishment date)
  const [restockModalProduct, setRestockModalProduct] = useState<Producto | null>(null);
  const [restockModalQty, setRestockModalQty] = useState<number>(1);
  const [restockModalFecha, setRestockModalFecha] = useState<string>(getTodayIso);
  const [restockModalMotivo, setRestockModalMotivo] = useState<string>('Reposición de inventario');
  const [restockModalError, setRestockModalError] = useState<string | null>(null);

  // Organización tab state
  const [newFamilia, setNewFamilia] = useState('');
  const [newSubfamiliaNombre, setNewSubfamiliaNombre] = useState('');
  const [newSubfamiliaParent, setNewSubfamiliaParent] = useState(
    orgInventario.familias[0] || ''
  );
  const [newCategoria, setNewCategoria] = useState('');
  const [orgFamilia, setOrgFamilia] = useState<string>('todas');
  const [orgSubfamilia, setOrgSubfamilia] = useState<string>('todas');
  const [orgCategoria, setOrgCategoria] = useState<string>('todas');

  // Movimiento tab state (Date range & search)
  const [movSearch, setMovSearch] = useState('');
  const [movTipoFilter, setMovTipoFilter] = useState<'todos' | 'Entrada' | 'Salida' | 'Ajuste'>('todos');
  const [movStartDate, setMovStartDate] = useState<string>('');
  const [movEndDate, setMovEndDate] = useState<string>('');

  // Alerta tab state
  const [alertaFilter, setAlertaFilter] = useState<'todas' | 'agotados' | 'bajo'>('todas');
  const [restockQtyBySku, setRestockQtyBySku] = useState<Record<string, number>>({});

  // Taxonomies for filters
  const allFamilias = Array.from(
    new Set([...orgInventario.familias, ...productos.map((p) => p.familia || 'General')])
  );
  const allSubfamilias = Array.from(
    new Set([
      ...orgInventario.subfamilias
        .filter((s) => selectedFamilia === 'todas' || s.familia === selectedFamilia)
        .map((s) => s.nombre),
      ...productos
        .filter((p) => selectedFamilia === 'todas' || (p.familia || 'General') === selectedFamilia)
        .map((p) => p.subfamilia || 'General'),
    ])
  );
  const categories = [
    'todas',
    ...Array.from(new Set([...orgInventario.categorias, ...productos.map((p) => p.categoria || 'General')])),
  ];

  // Helpers
  const getEstado = (p: Producto): [string, string] => {
    if (p.stock <= 0) return ['Agotado', 't-bad'];
    if (p.stock <= p.min) return ['Pocas unidades', 't-warn'];
    return ['Hay', 't-ok'];
  };

  const usd = (n: number) => `$${n.toFixed(2)}`;

  const lowStockCount = productos.filter((p) => p.stock <= p.min).length;
  const outOfStockProducts = productos.filter((p) => p.stock <= 0);
  const lowOnlyProducts = productos.filter((p) => p.stock > 0 && p.stock <= p.min);
  const alertProducts = productos.filter((p) => {
    if (p.stock > p.min) return false;
    if (alertaFilter === 'agotados') return p.stock <= 0;
    if (alertaFilter === 'bajo') return p.stock > 0 && p.stock <= p.min;
    return true;
  });

  // Filtered list for Inventario tab
  const filteredProducts = productos.filter((p) => {
    const q = search.trim().toLowerCase();
    const matchQuery =
      !q ||
      p.nombre.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      (p.categoria && p.categoria.toLowerCase().includes(q)) ||
      (p.familia && p.familia.toLowerCase().includes(q)) ||
      (p.subfamilia && p.subfamilia.toLowerCase().includes(q));

    const matchLow = !onlyLowStock || p.stock <= p.min;
    const matchFam = selectedFamilia === 'todas' || (p.familia || 'General') === selectedFamilia;
    const matchSub = selectedSubfamilia === 'todas' || (p.subfamilia || 'General') === selectedSubfamilia;
    const matchCat = selectedCategory === 'todas' || (p.categoria || 'General') === selectedCategory;

    return matchQuery && matchLow && matchFam && matchSub && matchCat;
  });

  // Segmented items & taxonomies for Organización (Familia -> Subfamilia -> Categoría -> Ítems)
  const orgFilteredByFam = productos.filter(
    (p) => orgFamilia === 'todas' || (p.familia || 'General') === orgFamilia
  );

  const orgVisibleSubfamilias = orgInventario.subfamilias.filter(
    (s) => orgFamilia === 'todas' || s.familia === orgFamilia
  );

  const orgFilteredBySub = orgFilteredByFam.filter(
    (p) => orgSubfamilia === 'todas' || (p.subfamilia || 'General') === orgSubfamilia
  );

  const orgCategoriasDeSegmento = Array.from(
    new Set(orgFilteredBySub.map((p) => p.categoria || 'General'))
  );
  const orgVisibleCategorias =
    orgFamilia === 'todas' && orgSubfamilia === 'todas'
      ? Array.from(new Set([...orgInventario.categorias, ...orgCategoriasDeSegmento]))
      : orgCategoriasDeSegmento;

  const orgSelectedItems = orgFilteredBySub.filter(
    (p) => orgCategoria === 'todas' || (p.categoria || 'General') === orgCategoria
  );

  // Filtered list for Movimiento tab (includes start/end date filter)
  const filteredMovimientos = movimientos.filter((m) => {
    const q = movSearch.trim().toLowerCase();
    const matchQ =
      !q ||
      m.nombre.toLowerCase().includes(q) ||
      m.sku.toLowerCase().includes(q) ||
      (m.motivo && m.motivo.toLowerCase().includes(q));
    const matchTipo = movTipoFilter === 'todos' || m.tipo === movTipoFilter;
    const movDate = m.fecha.slice(0, 10);
    const matchStart = !movStartDate || movDate >= movStartDate;
    const matchEnd = !movEndDate || movDate <= movEndDate;
    return matchQ && matchTipo && matchStart && matchEnd;
  });

  const handleOpenAdjust = (sku: string) => {
    if (abiertoSku === sku) {
      setAbiertoSku(null);
    } else {
      setAbiertoSku(sku);
      setTipoAdj('entrada');
      setCantAdj(1);
      setFechaAdj(getTodayIso());
      setMotivoAdj('');
      setAdjError(null);
    }
  };

  const handleRegisterAdjust = (sku: string) => {
    setAdjError(null);
    const res = onAdjustStock(sku, tipoAdj, cantAdj, motivoAdj, fechaAdj);
    if (!res.success) {
      setAdjError(res.error || 'Ocurrió un error al registrar el movimiento.');
      return;
    }
    setAbiertoSku(null);
    setCantAdj(1);
    setMotivoAdj('');
  };

  const handleEditClick = (p: Producto) => {
    setEditingProduct(p);
    setIsModalOpen(true);
  };

  const handleSaveModal = (data: Omit<Producto, 'id'> | Producto) => {
    if ('id' in data) {
      onUpdateProduct(data as Producto);
    } else {
      onAddProduct(data);
    }
    setEditingProduct(null);
  };

  // Organización handlers
  const handleAddFamilia = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newFamilia.trim();
    if (!clean) return;
    if (!orgInventario.familias.some((f) => f.toLowerCase() === clean.toLowerCase())) {
      onSaveOrgInventario({
        ...orgInventario,
        familias: [...orgInventario.familias, clean],
      });
      if (!newSubfamiliaParent) setNewSubfamiliaParent(clean);
    }
    setNewFamilia('');
  };

  const handleDeleteFamilia = (fam: string) => {
    onSaveOrgInventario({
      ...orgInventario,
      familias: orgInventario.familias.filter((f) => f !== fam),
      subfamilias: orgInventario.subfamilias.filter((s) => s.familia !== fam),
    });
    if (orgFamilia === fam) {
      setOrgFamilia('todas');
      setOrgSubfamilia('todas');
      setOrgCategoria('todas');
    }
  };

  const handleAddSubfamilia = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newSubfamiliaNombre.trim();
    const parent = newSubfamiliaParent || orgInventario.familias[0] || 'General';
    if (!clean) return;
    const exists = orgInventario.subfamilias.some(
      (s) => s.nombre.toLowerCase() === clean.toLowerCase() && s.familia === parent
    );
    if (!exists) {
      onSaveOrgInventario({
        ...orgInventario,
        subfamilias: [
          ...orgInventario.subfamilias,
          { id: `sub-${Date.now()}`, nombre: clean, familia: parent },
        ],
      });
    }
    if (orgFamilia !== 'todas' && orgFamilia !== parent) {
      setOrgFamilia(parent);
      setOrgSubfamilia('todas');
      setOrgCategoria('todas');
    }
    setNewSubfamiliaNombre('');
  };

  const handleDeleteSubfamilia = (id: string) => {
    const target = orgInventario.subfamilias.find((s) => s.id === id);
    onSaveOrgInventario({
      ...orgInventario,
      subfamilias: orgInventario.subfamilias.filter((s) => s.id !== id),
    });
    if (target && orgSubfamilia === target.nombre) {
      setOrgSubfamilia('todas');
      setOrgCategoria('todas');
    }
  };

  const handleAddCategoria = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCategoria.trim();
    if (!clean) return;
    if (!orgInventario.categorias.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      onSaveOrgInventario({
        ...orgInventario,
        categorias: [...orgInventario.categorias, clean],
      });
    }
    if (orgFamilia !== 'todas' || orgSubfamilia !== 'todas') {
      setOrgFamilia('todas');
      setOrgSubfamilia('todas');
    }
    setOrgCategoria(clean);
    setNewCategoria('');
  };

  const handleDeleteCategoria = (cat: string) => {
    onSaveOrgInventario({
      ...orgInventario,
      categorias: orgInventario.categorias.filter((c) => c !== cat),
    });
    if (orgCategoria === cat) {
      setOrgCategoria('todas');
    }
  };

  const handleOpenRestockModal = (p: Producto) => {
    const suggested = Math.max(1, p.min - p.stock + 2);
    const initialQty = restockQtyBySku[p.sku] ?? suggested;
    setRestockModalProduct(p);
    setRestockModalQty(initialQty);
    setRestockModalFecha(getTodayIso());
    setRestockModalMotivo('Reposición de inventario');
    setRestockModalError(null);
  };

  const handleConfirmRestockModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockModalProduct) return;
    setRestockModalError(null);

    if (!restockModalFecha) {
      setRestockModalError('Selecciona el día de reposición.');
      return;
    }
    if (!restockModalQty || restockModalQty <= 0) {
      setRestockModalError('La cantidad a reponer debe ser mayor a cero.');
      return;
    }

    const res = onAdjustStock(
      restockModalProduct.sku,
      'entrada',
      restockModalQty,
      restockModalMotivo.trim() || 'Reposición de inventario',
      restockModalFecha
    );

    if (!res.success) {
      setRestockModalError(res.error || 'No se pudo registrar la reposición.');
      return;
    }

    setRestockModalProduct(null);
  };

  return (
    <section id="view-inv" aria-labelledby="tab-inv" className="max-w-7xl mx-auto py-5 px-4 sm:px-6">
      {/* 4 Sub-Navigation Buttons directly beneath the header's Inventario tab */}
      <div className="mb-5 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => setSubTab('inventario')}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer shadow-2xs ${
            subTab === 'inventario'
              ? 'text-white border-transparent shadow-sm'
              : 'hover:bg-black/5 dark:hover:bg-white/5'
          }`}
          style={{
            background: subTab === 'inventario' ? 'var(--accent)' : 'var(--surface)',
            borderColor: subTab === 'inventario' ? 'transparent' : 'var(--line)',
            color: subTab === 'inventario' ? '#ffffff' : 'var(--ink)',
          }}
        >
          <Boxes className={`h-4 w-4 ${subTab === 'inventario' ? 'text-white' : 'text-amber-600 dark:text-amber-400'}`} />
          <span>Inventario</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('organizacion')}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer shadow-2xs ${
            subTab === 'organizacion'
              ? 'text-white border-transparent shadow-sm'
              : 'hover:bg-black/5 dark:hover:bg-white/5'
          }`}
          style={{
            background: subTab === 'organizacion' ? 'var(--accent)' : 'var(--surface)',
            borderColor: subTab === 'organizacion' ? 'transparent' : 'var(--line)',
            color: subTab === 'organizacion' ? '#ffffff' : 'var(--ink)',
          }}
        >
          <FolderTree className={`h-4 w-4 ${subTab === 'organizacion' ? 'text-white' : 'text-sky-600 dark:text-sky-400'}`} />
          <span>Organización</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('movimiento')}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer shadow-2xs ${
            subTab === 'movimiento'
              ? 'text-white border-transparent shadow-sm'
              : 'hover:bg-black/5 dark:hover:bg-white/5'
          }`}
          style={{
            background: subTab === 'movimiento' ? 'var(--accent)' : 'var(--surface)',
            borderColor: subTab === 'movimiento' ? 'transparent' : 'var(--line)',
            color: subTab === 'movimiento' ? '#ffffff' : 'var(--ink)',
          }}
        >
          <RefreshCw className={`h-4 w-4 ${subTab === 'movimiento' ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'}`} />
          <span>Movimiento</span>
          <span
            className={`text-[11px] font-bold px-1.5 py-0.2 rounded-full tabular-nums ${
              subTab === 'movimiento'
                ? 'bg-white/20 text-white'
                : 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100'
            }`}
          >
            {movimientos.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('alerta')}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer shadow-2xs ${
            subTab === 'alerta'
              ? 'text-white border-transparent shadow-sm'
              : 'hover:bg-black/5 dark:hover:bg-white/5'
          }`}
          style={{
            background: subTab === 'alerta' ? 'var(--bad)' : 'var(--surface)',
            borderColor: subTab === 'alerta' ? 'transparent' : 'var(--line)',
            color: subTab === 'alerta' ? '#ffffff' : 'var(--ink)',
          }}
        >
          <BellRing className={`h-4 w-4 ${subTab === 'alerta' ? 'text-white' : 'text-rose-600 dark:text-rose-400'}`} />
          <span>Alerta</span>
          {lowStockCount > 0 && (
            <span
              className={`text-[11px] font-bold px-1.5 py-0.2 rounded-full tabular-nums ${
                subTab === 'alerta'
                  ? 'bg-white text-rose-700'
                  : 'bg-rose-600 text-white'
              }`}
            >
              {lowStockCount}
            </span>
          )}
        </button>
      </div>

      {/* 1. SUB-TAB: INVENTARIO (Tal y como está) */}
      {subTab === 'inventario' && (
        <div
          className="rounded-xl border p-4 sm:p-5 shadow-xs"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 mb-1">
            <div>
              <h2 className="text-lg font-bold" style={{ color: 'var(--ink)' }}>
                Inventario
              </h2>
              <p className="text-xs sm:text-sm" style={{ color: 'var(--muted)' }}>
                {productos.length} productos, {lowStockCount} con stock bajo
              </p>
            </div>
            <button
              onClick={() => {
                setEditingProduct(null);
                setIsModalOpen(true);
              }}
              className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs sm:text-sm font-semibold text-white shadow-xs transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
              style={{ background: 'var(--accent)' }}
            >
              <Plus className="h-4 w-4" />
              <span>Nuevo producto</span>
            </button>
          </div>

          {/* Tools: search & filters (Familia, Subfamilia & Categoría) */}
          <div className="flex flex-wrap items-center gap-2.5 my-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-2.5 h-4 w-4" style={{ color: 'var(--muted)' }} />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nombre o código SKU..."
                aria-label="Buscar producto"
                className="w-full rounded-lg border py-1.5 pl-9 pr-3 text-sm focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              />
            </div>

            <select
              value={selectedFamilia}
              onChange={(e) => {
                setSelectedFamilia(e.target.value);
                setSelectedSubfamilia('todas');
              }}
              aria-label="Filtrar por familia"
              className="rounded-lg border px-3 py-1.5 text-xs sm:text-sm font-medium focus:outline-hidden"
              style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
            >
              <option value="todas">Todas las familias</option>
              {allFamilias.map((fam) => (
                <option key={fam} value={fam}>
                  Familia: {fam}
                </option>
              ))}
            </select>

            <select
              value={selectedSubfamilia}
              onChange={(e) => setSelectedSubfamilia(e.target.value)}
              aria-label="Filtrar por subfamilia"
              className="rounded-lg border px-3 py-1.5 text-xs sm:text-sm font-medium focus:outline-hidden"
              style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
            >
              <option value="todas">Todas las subfamilias</option>
              {allSubfamilias.map((sub) => (
                <option key={sub} value={sub}>
                  Subfamilia: {sub}
                </option>
              ))}
            </select>

            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label="Filtrar por categoría"
              className="rounded-lg border px-3 py-1.5 text-xs sm:text-sm focus:outline-hidden"
              style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'todas' ? 'Todas las categorías' : cat}
                </option>
              ))}
            </select>

            <label className="flex items-center gap-2 text-xs sm:text-sm cursor-pointer select-none font-medium whitespace-nowrap" style={{ color: 'var(--ink)' }}>
              <input
                type="checkbox"
                checked={onlyLowStock}
                onChange={(e) => setOnlyLowStock(e.target.checked)}
                className="h-4 w-4 rounded accent-emerald-600"
              />
              <span>Solo stock bajo</span>
            </label>
          </div>

          {/* Table Container */}
          <div className="overflow-x-auto rounded-lg border" style={{ borderColor: 'var(--line)' }}>
            <table className="w-full border-collapse text-left text-sm font-normal">
              <thead>
                <tr className="border-b" style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}>
                  <th className="py-2.5 px-3 font-semibold text-xs" style={{ color: 'var(--muted)' }}>
                    Producto
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-xs text-right" style={{ color: 'var(--muted)' }}>
                    Stock
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-xs" style={{ color: 'var(--muted)' }}>
                    Estado
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-xs text-right" style={{ color: 'var(--muted)' }}>
                    Precio
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-xs text-right" style={{ color: 'var(--muted)' }}>
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--line)' }}>
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-sm" style={{ color: 'var(--muted)' }}>
                      Ningún producto coincide. Cambia la búsqueda o desmarca el filtro de stock bajo.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((p) => {
                    const [label, tagClass] = getEstado(p);
                    const isExpanded = abiertoSku === p.sku;

                    return (
                      <React.Fragment key={p.id}>
                        <tr className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors">
                          <td className="py-2.5 px-3 align-top">
                            <span className="font-semibold block" style={{ color: 'var(--ink)' }}>
                              {p.nombre}
                            </span>
                            <span className="text-xs" style={{ color: 'var(--muted)' }}>
                              {p.sku} · {p.unidad}
                              {p.familia && ` · ${p.familia}`}
                              {p.subfamilia && ` / ${p.subfamilia}`}
                              {p.categoria && ` · ${p.categoria}`}
                            </span>
                          </td>

                          <td className="py-2.5 px-3 text-right align-top font-semibold text-sm tabular-nums" style={{ color: 'var(--ink)' }}>
                            <span className={p.stock <= p.min ? 'font-bold' : ''}>
                              {p.stock}
                            </span>
                            <span className="block text-[11px] font-normal" style={{ color: 'var(--muted)' }}>
                              mín. {p.min}
                            </span>
                          </td>

                          <td className="py-2.5 px-3 align-top">
                            <span className={`tag ${tagClass}`}>
                              {label}
                            </span>
                          </td>

                          <td className="py-2.5 px-3 text-right align-top font-semibold tabular-nums" style={{ color: 'var(--ink)' }}>
                            <span>{usd(p.precio)}</span>
                            <span className="block text-[10.5px] font-medium" style={{ color: 'var(--muted)' }}>
                              {p.grabaIva === false ? 'Sin IVA' : `IVA ${p.ivaPorcentaje ?? 15}%`}
                            </span>
                          </td>

                          <td className="py-2.5 px-3 text-right align-top">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => handleOpenRestockModal(p)}
                                title="Reponer stock con fecha de ingreso"
                                className="rounded-md border px-2.5 py-1 text-xs font-bold shadow-2xs transition-opacity hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
                                style={{ background: 'var(--ok-bg)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                              >
                                Reponer
                              </button>

                              <button
                                onClick={() => handleOpenAdjust(p.sku)}
                                className={`rounded-md border px-3 py-1 text-xs font-bold shadow-2xs transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                                  isExpanded
                                    ? 'bg-teal-700 text-white border-teal-700'
                                    : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700'
                                }`}
                              >
                                {isExpanded ? 'Cerrar' : 'Ajustar'}
                              </button>

                              <button
                                onClick={() => handleEditClick(p)}
                                title="Editar producto"
                                aria-label={`Editar ${p.nombre}`}
                                className="rounded-md border p-1 text-xs transition-opacity hover:opacity-80"
                                style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--muted)' }}
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>

                              <button
                                onClick={() => setProductToDelete(p)}
                                title="Eliminar producto"
                                aria-label={`Eliminar ${p.nombre}`}
                                className="rounded-md border p-1 text-xs transition-opacity hover:opacity-80"
                                style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--bad)' }}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>

                        {/* Inline Adjustment Row */}
                        {isExpanded && (
                          <tr className="bg-slate-50/80 dark:bg-slate-800/50">
                            <td colSpan={5} className="p-3 border-b" style={{ borderColor: 'var(--line)' }}>
                              <div className="flex flex-wrap items-end gap-3 rounded-lg p-2.5 border"
                                style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}>
                                <div className="grid gap-1">
                                  <label className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                                    Tipo
                                  </label>
                                  <select
                                    value={tipoAdj}
                                    onChange={(e) => setTipoAdj(e.target.value as TipoMovimiento)}
                                    className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus:outline-hidden"
                                    style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                                  >
                                    <option value="entrada">Entrada (+)</option>
                                    <option value="salida">Salida (−)</option>
                                    <option value="ajuste">Ajuste / Conteo</option>
                                  </select>
                                </div>

                                <div className="grid gap-1">
                                  <label className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                                    Cantidad
                                  </label>
                                  <input
                                    type="number"
                                    min="1"
                                    value={cantAdj}
                                    onChange={(e) => setCantAdj(parseInt(e.target.value, 10) || 1)}
                                    className="w-20 rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus:outline-hidden"
                                    style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                                  />
                                </div>

                                <div className="grid gap-1">
                                  <label className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                                    Fecha
                                  </label>
                                  <input
                                    type="date"
                                    value={fechaAdj}
                                    onChange={(e) => setFechaAdj(e.target.value)}
                                    className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus:outline-hidden"
                                    style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                                  />
                                </div>

                                <div className="grid gap-1 flex-1 min-w-[170px]">
                                  <label className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                                    Motivo
                                  </label>
                                  <input
                                    type="text"
                                    value={motivoAdj}
                                    onChange={(e) => setMotivoAdj(e.target.value)}
                                    placeholder="Ej.: compra a proveedor, venta mostrador, conteo físico..."
                                    className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-hidden"
                                    style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                                  />
                                </div>

                                <div className="flex items-center gap-2">
                                  <button
                                    onClick={() => handleRegisterAdjust(p.sku)}
                                    className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
                                    style={{ background: 'var(--accent)' }}
                                  >
                                    Registrar
                                  </button>
                                  <button
                                    onClick={() => setAbiertoSku(null)}
                                    className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold hover:opacity-80 transition-opacity whitespace-nowrap shrink-0"
                                    style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--muted)' }}
                                  >
                                    Cancelar
                                  </button>
                                </div>
                              </div>

                              {adjError && (
                                <p className="mt-2 text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--bad)' }}>
                                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                  <span>{adjError}</span>
                                </p>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 2. SUB-TAB: ORGANIZACIÓN (Segmentación en cascada: Familias -> Subfamilias -> Categorías -> Ítems) */}
      {subTab === 'organizacion' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {/* 1. Familias */}
          <div
            className="rounded-xl border p-4 shadow-xs space-y-3"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div>
              <h3 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
                1. Familias
              </h3>
              <p className="text-xs" style={{ color: 'var(--muted)' }}>
                Selecciona una familia para segmentar subfamilias, categorías e ítems.
              </p>
            </div>

            <form onSubmit={handleAddFamilia} className="flex gap-2">
              <input
                type="text"
                value={newFamilia}
                onChange={(e) => setNewFamilia(e.target.value)}
                placeholder="Nueva familia..."
                className="flex-1 min-w-0 rounded-lg border px-2.5 py-1.5 text-xs focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              />
              <button
                type="submit"
                className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                style={{ background: 'var(--accent)' }}
              >
                Agregar
              </button>
            </form>

            <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
              <button
                type="button"
                onClick={() => {
                  setOrgFamilia('todas');
                  setOrgSubfamilia('todas');
                  setOrgCategoria('todas');
                }}
                className={`w-full flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  orgFamilia === 'todas' ? 'ring-1 ring-emerald-500 border-emerald-500' : ''
                }`}
                style={{
                  background: orgFamilia === 'todas' ? 'var(--ok-bg)' : 'var(--bg)',
                  borderColor: orgFamilia === 'todas' ? 'var(--accent)' : 'var(--line)',
                  color: orgFamilia === 'todas' ? 'var(--accent)' : 'var(--ink)',
                }}
              >
                <span>Todas las familias</span>
                <span className="text-[11px] tabular-nums font-medium" style={{ color: 'var(--muted)' }}>
                  {productos.length} prod.
                </span>
              </button>

              {orgInventario.familias.map((fam) => {
                const count = productos.filter((p) => (p.familia || 'General') === fam).length;
                const isSelected = orgFamilia === fam;
                return (
                  <div
                    key={fam}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                      isSelected ? 'ring-1 ring-emerald-500 border-emerald-500' : ''
                    }`}
                    style={{
                      background: isSelected ? 'var(--ok-bg)' : 'var(--bg)',
                      borderColor: isSelected ? 'var(--accent)' : 'var(--line)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setOrgFamilia(fam);
                        setOrgSubfamilia('todas');
                        setOrgCategoria('todas');
                        setNewSubfamiliaParent(fam);
                      }}
                      className="text-left font-semibold truncate flex-1 cursor-pointer"
                      style={{ color: isSelected ? 'var(--accent)' : 'var(--ink)' }}
                    >
                      {fam}
                    </button>
                    <span className="text-[11px] tabular-nums shrink-0" style={{ color: 'var(--muted)' }}>
                      {count} prod.
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteFamilia(fam)}
                      title="Eliminar familia"
                      className="p-0.5 text-rose-500 hover:text-rose-700 shrink-0"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. Subfamilias */}
          <div
            className="rounded-xl border p-4 shadow-xs space-y-3"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div>
              <h3 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
                2. Subfamilias
              </h3>
              <p className="text-xs" style={{ color: 'var(--muted)' }}>
                {orgFamilia === 'todas'
                  ? 'Todas las subfamilias registradas.'
                  : `Subfamilias de ${orgFamilia}.`}
              </p>
            </div>

            <form onSubmit={handleAddSubfamilia} className="space-y-2">
              <select
                value={newSubfamiliaParent}
                onChange={(e) => setNewSubfamiliaParent(e.target.value)}
                className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              >
                {allFamilias.map((fam) => (
                  <option key={fam} value={fam}>
                    Familia: {fam}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newSubfamiliaNombre}
                  onChange={(e) => setNewSubfamiliaNombre(e.target.value)}
                  placeholder="Nueva subfamilia..."
                  className="flex-1 min-w-0 rounded-lg border px-2.5 py-1.5 text-xs focus:outline-hidden"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                />
                <button
                  type="submit"
                  className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                  style={{ background: 'var(--accent)' }}
                >
                  Agregar
                </button>
              </div>
            </form>

            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
              <button
                type="button"
                onClick={() => {
                  setOrgSubfamilia('todas');
                  setOrgCategoria('todas');
                }}
                className={`w-full flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  orgSubfamilia === 'todas' ? 'ring-1 ring-emerald-500 border-emerald-500' : ''
                }`}
                style={{
                  background: orgSubfamilia === 'todas' ? 'var(--ok-bg)' : 'var(--bg)',
                  borderColor: orgSubfamilia === 'todas' ? 'var(--accent)' : 'var(--line)',
                  color: orgSubfamilia === 'todas' ? 'var(--accent)' : 'var(--ink)',
                }}
              >
                <span>Todas las subfamilias</span>
                <span className="text-[11px] tabular-nums font-medium" style={{ color: 'var(--muted)' }}>
                  {orgFilteredByFam.length} prod.
                </span>
              </button>

              {orgVisibleSubfamilias.length === 0 ? (
                <div
                  className="rounded-lg border border-dashed py-4 px-2.5 text-center text-xs"
                  style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}
                >
                  Sin subfamilias para <strong>{orgFamilia}</strong>.
                </div>
              ) : (
                orgVisibleSubfamilias.map((sub) => {
                  const count = orgFilteredByFam.filter(
                    (p) => (p.subfamilia || 'General') === sub.nombre
                  ).length;
                  const isSelected = orgSubfamilia === sub.nombre;
                  return (
                    <div
                      key={sub.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                        isSelected ? 'ring-1 ring-emerald-500 border-emerald-500' : ''
                      }`}
                      style={{
                        background: isSelected ? 'var(--ok-bg)' : 'var(--bg)',
                        borderColor: isSelected ? 'var(--accent)' : 'var(--line)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setOrgSubfamilia(sub.nombre);
                          setOrgCategoria('todas');
                        }}
                        className="text-left truncate flex-1 cursor-pointer"
                      >
                        <span
                          className="font-semibold block truncate"
                          style={{ color: isSelected ? 'var(--accent)' : 'var(--ink)' }}
                        >
                          {sub.nombre}
                        </span>
                        <span className="text-[10.5px] block truncate" style={{ color: 'var(--muted)' }}>
                          {sub.familia}
                        </span>
                      </button>
                      <span className="text-[11px] tabular-nums shrink-0" style={{ color: 'var(--muted)' }}>
                        {count}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteSubfamilia(sub.id)}
                        title="Eliminar subfamilia"
                        className="p-0.5 text-rose-500 hover:text-rose-700 shrink-0"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* 3. Categorías */}
          <div
            className="rounded-xl border p-4 shadow-xs space-y-3"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div>
              <h3 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
                3. Categorías
              </h3>
              <p className="text-xs" style={{ color: 'var(--muted)' }}>
                {orgFamilia === 'todas' && orgSubfamilia === 'todas'
                  ? 'Todas las categorías disponibles.'
                  : 'Categorías presentes en la selección actual.'}
              </p>
            </div>

            <form onSubmit={handleAddCategoria} className="flex gap-2">
              <input
                type="text"
                value={newCategoria}
                onChange={(e) => setNewCategoria(e.target.value)}
                placeholder="Nueva categoría..."
                className="flex-1 min-w-0 rounded-lg border px-2.5 py-1.5 text-xs focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              />
              <button
                type="submit"
                className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                style={{ background: 'var(--accent)' }}
              >
                Agregar
              </button>
            </form>

            <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
              <button
                type="button"
                onClick={() => setOrgCategoria('todas')}
                className={`w-full flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  orgCategoria === 'todas' ? 'ring-1 ring-emerald-500 border-emerald-500' : ''
                }`}
                style={{
                  background: orgCategoria === 'todas' ? 'var(--ok-bg)' : 'var(--bg)',
                  borderColor: orgCategoria === 'todas' ? 'var(--accent)' : 'var(--line)',
                  color: orgCategoria === 'todas' ? 'var(--accent)' : 'var(--ink)',
                }}
              >
                <span>Todas las categorías</span>
                <span className="text-[11px] tabular-nums font-medium" style={{ color: 'var(--muted)' }}>
                  {orgFilteredBySub.length} prod.
                </span>
              </button>

              {orgVisibleCategorias.length === 0 ? (
                <div
                  className="rounded-lg border border-dashed py-4 px-2.5 text-center text-xs"
                  style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}
                >
                  Sin categorías en esta selección.
                </div>
              ) : (
                orgVisibleCategorias.map((cat) => {
                  const count = orgFilteredBySub.filter(
                    (p) => (p.categoria || 'General') === cat
                  ).length;
                  const isSelected = orgCategoria === cat;
                  const canDelete = orgInventario.categorias.includes(cat);
                  return (
                    <div
                      key={cat}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                        isSelected ? 'ring-1 ring-emerald-500 border-emerald-500' : ''
                      }`}
                      style={{
                        background: isSelected ? 'var(--ok-bg)' : 'var(--bg)',
                        borderColor: isSelected ? 'var(--accent)' : 'var(--line)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setOrgCategoria(cat)}
                        className="text-left font-semibold truncate flex-1 cursor-pointer"
                        style={{ color: isSelected ? 'var(--accent)' : 'var(--ink)' }}
                      >
                        {cat}
                      </button>
                      <span className="text-[11px] tabular-nums shrink-0" style={{ color: 'var(--muted)' }}>
                        {count} prod.
                      </span>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDeleteCategoria(cat)}
                          title="Eliminar categoría"
                          className="p-0.5 text-rose-500 hover:text-rose-700 shrink-0"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* 4. Cuadro de Ítems segmentados */}
          <div
            className="rounded-xl border p-4 shadow-xs space-y-3"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold truncate" style={{ color: 'var(--ink)' }}>
                  4. Ítems ({orgSelectedItems.length})
                </h3>
                <p className="text-xs truncate" style={{ color: 'var(--muted)' }}>
                  {[
                    orgFamilia === 'todas' ? 'Todas las familias' : orgFamilia,
                    orgSubfamilia === 'todas' ? null : orgSubfamilia,
                    orgCategoria === 'todas' ? null : orgCategoria,
                  ]
                    .filter(Boolean)
                    .join(' › ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOrgFamilia('todas');
                  setOrgSubfamilia('todas');
                  setOrgCategoria('todas');
                }}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  orgFamilia === 'todas' && orgSubfamilia === 'todas' && orgCategoria === 'todas'
                    ? 'ring-1 ring-emerald-500 border-emerald-500'
                    : 'hover:bg-black/5 dark:hover:bg-white/5'
                }`}
                style={{
                  background:
                    orgFamilia === 'todas' && orgSubfamilia === 'todas' && orgCategoria === 'todas'
                      ? 'var(--ok-bg)'
                      : 'var(--bg)',
                  borderColor:
                    orgFamilia === 'todas' && orgSubfamilia === 'todas' && orgCategoria === 'todas'
                      ? 'var(--accent)'
                      : 'var(--line)',
                  color:
                    orgFamilia === 'todas' && orgSubfamilia === 'todas' && orgCategoria === 'todas'
                      ? 'var(--accent)'
                      : 'var(--ink)',
                }}
              >
                Todos ({productos.length})
              </button>
            </div>

            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {orgSelectedItems.length === 0 ? (
                <div
                  className="rounded-lg border border-dashed py-8 px-3 text-center text-xs"
                  style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}
                >
                  No hay ítems que coincidan con este segmento.
                </div>
              ) : (
                orgSelectedItems.map((p) => {
                  const [label, tagClass] = getEstado(p);
                  return (
                    <div
                      key={p.id}
                      className="rounded-lg border p-2.5 text-xs space-y-1"
                      style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold leading-snug" style={{ color: 'var(--ink)' }}>
                          {p.nombre}
                        </span>
                        <span className={`tag ${tagClass} shrink-0 text-[10px]`}>
                          {label}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--muted)' }}>
                        <span className="font-mono">{p.sku}</span>
                        <span className="tabular-nums font-bold" style={{ color: 'var(--ink)' }}>
                          {p.stock} {p.unidad} · {usd(p.precio)}
                        </span>
                      </div>
                      <div className="text-[10.5px] truncate" style={{ color: 'var(--muted)' }}>
                        {p.familia || 'General'} / {p.subfamilia || 'General'} · {p.categoria || 'General'}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. SUB-TAB: MOVIMIENTO (Movimientos del inventario) */}
      {subTab === 'movimiento' && (
        <div
          className="rounded-xl border p-4 sm:p-5 shadow-xs space-y-4"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                <RefreshCw className="h-5 w-5" style={{ color: 'var(--accent)' }} />
                <span>Movimientos de inventario</span>
              </h2>
              <p className="text-xs sm:text-sm" style={{ color: 'var(--muted)' }}>
                Historial cronológico de entradas, salidas y ajustes de stock ({movimientos.length} registros).
              </p>
            </div>
          </div>

          {/* Date Range Filter Bar (Fecha inicio & Fecha final) */}
          <div
            className="rounded-lg border p-3 flex flex-wrap items-end gap-3"
            style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}
          >
            <div className="grid gap-1 min-w-[165px]">
              <label className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--ink)' }}>
                <Calendar className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                <span>Fecha de inicio</span>
              </label>
              <input
                type="date"
                value={movStartDate}
                onChange={(e) => setMovStartDate(e.target.value)}
                className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus:outline-hidden"
                style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              />
            </div>

            <div className="grid gap-1 min-w-[165px]">
              <label className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--ink)' }}>
                <Calendar className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                <span>Fecha final</span>
              </label>
              <input
                type="date"
                value={movEndDate}
                onChange={(e) => setMovEndDate(e.target.value)}
                className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus:outline-hidden"
                style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              />
            </div>

            {(movStartDate || movEndDate) && (
              <button
                type="button"
                onClick={() => {
                  setMovStartDate('');
                  setMovEndDate('');
                }}
                className="rounded-lg border px-3 py-1.5 text-xs font-semibold hover:opacity-80 whitespace-nowrap shrink-0 cursor-pointer"
                style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              >
                Limpiar fechas
              </button>
            )}

            <div className="ml-auto text-xs font-medium self-center" style={{ color: 'var(--muted)' }}>
              Mostrando <strong className="tabular-nums" style={{ color: 'var(--ink)' }}>{filteredMovimientos.length}</strong> de {movimientos.length} movimientos
            </div>
          </div>

          {/* Filter & Search Movements */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-2.5 h-4 w-4" style={{ color: 'var(--muted)' }} />
              <input
                type="search"
                value={movSearch}
                onChange={(e) => setMovSearch(e.target.value)}
                placeholder="Buscar movimiento por SKU, producto o motivo..."
                className="w-full rounded-lg border py-1.5 pl-9 pr-3 text-sm focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              />
            </div>

            <div className="flex items-center gap-1.5">
              {(['todos', 'Entrada', 'Salida', 'Ajuste'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setMovTipoFilter(t)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 ${
                    movTipoFilter === t ? 'text-white border-transparent' : ''
                  }`}
                  style={{
                    background: movTipoFilter === t ? 'var(--accent)' : 'var(--bg)',
                    borderColor: movTipoFilter === t ? 'transparent' : 'var(--line)',
                    color: movTipoFilter === t ? '#ffffff' : 'var(--ink)',
                  }}
                >
                  {t === 'todos' ? 'Todos' : t}
                </button>
              ))}
            </div>
          </div>

          {/* Movements Table */}
          <div className="overflow-x-auto rounded-lg border" style={{ borderColor: 'var(--line)' }}>
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b" style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}>
                  <th className="py-2.5 px-3 font-semibold text-xs" style={{ color: 'var(--muted)' }}>
                    Fecha
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-xs" style={{ color: 'var(--muted)' }}>
                    Producto
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-xs" style={{ color: 'var(--muted)' }}>
                    Tipo
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-xs text-right" style={{ color: 'var(--muted)' }}>
                    Cantidad
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-xs" style={{ color: 'var(--muted)' }}>
                    Motivo
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-xs text-right" style={{ color: 'var(--muted)' }}>
                    Stock restante
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--line)' }}>
                {filteredMovimientos.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-sm" style={{ color: 'var(--muted)' }}>
                      No hay movimientos que coincidan con los filtros.
                    </td>
                  </tr>
                ) : (
                  filteredMovimientos.map((m) => (
                    <tr key={m.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                      <td className="py-2.5 px-3 text-xs font-mono whitespace-nowrap" style={{ color: 'var(--muted)' }}>
                        {m.fecha}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="font-semibold block" style={{ color: 'var(--ink)' }}>
                          {m.nombre}
                        </span>
                        <span className="text-xs font-mono" style={{ color: 'var(--muted)' }}>
                          {m.sku}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="text-xs font-semibold px-2 py-0.5 rounded bg-black/5 dark:bg-white/5" style={{ color: 'var(--ink)' }}>
                          {m.tipo}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {m.signo > 0 ? (
                          <span
                            className="inline-flex items-center font-bold text-xs px-2 py-0.5 rounded"
                            style={{ background: 'var(--ok-bg)', color: 'var(--accent)' }}
                          >
                            <ArrowUpRight className="h-3 w-3 mr-0.5" />
                            +{m.cant}
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center font-bold text-xs px-2 py-0.5 rounded"
                            style={{ background: 'var(--bad-bg)', color: 'var(--bad)' }}
                          >
                            <ArrowDownRight className="h-3 w-3 mr-0.5" />
                            −{m.cant}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-xs" style={{ color: 'var(--muted)' }}>
                        {m.motivo || 'Sin motivo registrado'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-sm tabular-nums" style={{ color: 'var(--ink)' }}>
                        {m.quedan}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="pt-2 text-xs" style={{ color: 'var(--muted)' }}>
            <strong>Nota:</strong> El historial solo se agrega. Para corregir un error, registra otro movimiento compensatorio.
          </div>
        </div>
      )}

      {/* 4. SUB-TAB: ALERTA (Stock bajo y Agotados) */}
      {subTab === 'alerta' && (
        <div
          className="rounded-xl border p-4 sm:p-5 shadow-xs space-y-4"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                <AlertTriangle className="h-5 w-5 text-amber-500" />
                <span>Alertas de stock bajo y agotados</span>
              </h2>
              <p className="text-xs sm:text-sm" style={{ color: 'var(--muted)' }}>
                {outOfStockProducts.length} agotados y {lowOnlyProducts.length} con stock bajo por debajo o igual al mínimo.
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAlertaFilter('todas')}
                className={`rounded-lg border px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 ${
                  alertaFilter === 'todas' ? 'text-white border-transparent' : ''
                }`}
                style={{
                  background: alertaFilter === 'todas' ? 'var(--accent)' : 'var(--bg)',
                  borderColor: alertaFilter === 'todas' ? 'transparent' : 'var(--line)',
                  color: alertaFilter === 'todas' ? '#ffffff' : 'var(--ink)',
                }}
              >
                Todas ({lowStockCount})
              </button>
              <button
                type="button"
                onClick={() => setAlertaFilter('agotados')}
                className={`rounded-lg border px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 ${
                  alertaFilter === 'agotados' ? 'text-white border-transparent' : ''
                }`}
                style={{
                  background: alertaFilter === 'agotados' ? 'var(--bad)' : 'var(--bg)',
                  borderColor: alertaFilter === 'agotados' ? 'transparent' : 'var(--line)',
                  color: alertaFilter === 'agotados' ? '#ffffff' : 'var(--ink)',
                }}
              >
                Agotados ({outOfStockProducts.length})
              </button>
              <button
                type="button"
                onClick={() => setAlertaFilter('bajo')}
                className={`rounded-lg border px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 ${
                  alertaFilter === 'bajo' ? 'text-white border-transparent' : ''
                }`}
                style={{
                  background: alertaFilter === 'bajo' ? '#D97706' : 'var(--bg)',
                  borderColor: alertaFilter === 'bajo' ? 'transparent' : 'var(--line)',
                  color: alertaFilter === 'bajo' ? '#ffffff' : 'var(--ink)',
                }}
              >
                Stock bajo ({lowOnlyProducts.length})
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border" style={{ borderColor: 'var(--line)' }}>
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b" style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}>
                  <th className="py-2.5 px-3 font-semibold text-xs" style={{ color: 'var(--muted)' }}>
                    Producto
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-xs" style={{ color: 'var(--muted)' }}>
                    Clasificación
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-xs text-right" style={{ color: 'var(--muted)' }}>
                    Stock actual
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-xs text-right" style={{ color: 'var(--muted)' }}>
                    Mínimo
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-xs" style={{ color: 'var(--muted)' }}>
                    Estado
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-xs text-right" style={{ color: 'var(--muted)' }}>
                    Reabastecer rápido
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--line)' }}>
                {alertProducts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm" style={{ color: 'var(--muted)' }}>
                      No hay productos en alerta. Todo el inventario tiene stock suficiente.
                    </td>
                  </tr>
                ) : (
                  alertProducts.map((p) => {
                    const [label, tagClass] = getEstado(p);
                    const defaultQty = Math.max(1, p.min - p.stock + 2);
                    const qtyVal = restockQtyBySku[p.sku] ?? defaultQty;

                    return (
                      <tr key={p.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                        <td className="py-2.5 px-3">
                          <span className="font-semibold block" style={{ color: 'var(--ink)' }}>
                            {p.nombre}
                          </span>
                          <span className="text-xs font-mono" style={{ color: 'var(--muted)' }}>
                            {p.sku} · {p.unidad}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-xs" style={{ color: 'var(--muted)' }}>
                          {p.familia || 'General'} / {p.subfamilia || 'General'}
                          <span className="block text-[11px]">{p.categoria || 'General'}</span>
                        </td>
                        <td
                          className="py-2.5 px-3 text-right font-bold tabular-nums"
                          style={{ color: p.stock <= 0 ? 'var(--bad)' : 'var(--warn)' }}
                        >
                          {p.stock}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: 'var(--muted)' }}>
                          {p.min}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={`tag ${tagClass}`}>{label}</span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <input
                              type="number"
                              min="1"
                              value={qtyVal}
                              onChange={(e) =>
                                setRestockQtyBySku((prev) => ({
                                  ...prev,
                                  [p.sku]: Math.max(1, parseInt(e.target.value, 10) || 1),
                                }))
                              }
                              className="w-16 rounded-md border px-2 py-1 text-xs font-semibold text-center tabular-nums focus:outline-hidden"
                              style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                              aria-label={`Cantidad a reponer para ${p.nombre}`}
                            />
                            <button
                              type="button"
                              onClick={() => handleOpenRestockModal(p)}
                              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold text-white whitespace-nowrap shrink-0 hover:opacity-90 cursor-pointer"
                              style={{ background: 'var(--accent)' }}
                            >
                              <PackagePlus className="h-3.5 w-3.5" />
                              <span>Reponer</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEditClick(p)}
                              title="Editar producto"
                              className="rounded-md border p-1 text-xs"
                              style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--muted)' }}
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Product Creation / Edit Modal */}
      <ProductModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingProduct(null);
        }}
        onSave={handleSaveModal}
        producto={editingProduct}
        orgInventario={orgInventario}
      />

      {/* Delete Confirmation Dialog */}
      {productToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div
            className="w-full max-w-md rounded-xl border p-5 shadow-xl animate-in zoom-in-95 duration-100"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <h4 className="text-base font-bold mb-2" style={{ color: 'var(--ink)' }}>
              ¿Eliminar producto?
            </h4>
            <p className="text-sm mb-4" style={{ color: 'var(--muted)' }}>
              Estás a punto de eliminar <strong>{productToDelete.nombre}</strong> (SKU: {productToDelete.sku}). Esta acción no se puede deshacer.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setProductToDelete(null)}
                className="rounded-lg border px-3.5 py-1.5 text-xs font-semibold"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  onDeleteProduct(productToDelete.id);
                  setProductToDelete(null);
                }}
                className="rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white"
                style={{ background: 'var(--bad)' }}
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restock Window Modal (with Replenishment Date Control) */}
      {restockModalProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs animate-in fade-in duration-100">
          <div
            className="w-full max-w-md rounded-xl border p-5 shadow-2xl animate-in zoom-in-95 duration-100"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div className="flex items-start justify-between gap-2 pb-3 mb-4 border-b" style={{ borderColor: 'var(--line)' }}>
              <div>
                <h4 className="text-base font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                  <PackagePlus className="h-4.5 w-4.5" style={{ color: 'var(--accent)' }} />
                  <span>Registrar reposición de stock</span>
                </h4>
                <p className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
                  {restockModalProduct.nombre} · <span className="font-mono">{restockModalProduct.sku}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRestockModalProduct(null)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmRestockModal} className="space-y-3.5">
              <div
                className="rounded-lg border p-3 flex items-center justify-between text-xs"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}
              >
                <div>
                  <span className="block" style={{ color: 'var(--muted)' }}>Stock actual</span>
                  <strong className="text-sm tabular-nums" style={{ color: restockModalProduct.stock <= restockModalProduct.min ? 'var(--bad)' : 'var(--ink)' }}>
                    {restockModalProduct.stock} {restockModalProduct.unidad}
                  </strong>
                </div>
                <div className="text-center">
                  <span className="block" style={{ color: 'var(--muted)' }}>Mínimo alerta</span>
                  <strong className="text-sm tabular-nums" style={{ color: 'var(--ink)' }}>
                    {restockModalProduct.min}
                  </strong>
                </div>
                <div className="text-right">
                  <span className="block" style={{ color: 'var(--muted)' }}>Stock resultante</span>
                  <strong className="text-sm tabular-nums" style={{ color: 'var(--accent)' }}>
                    {restockModalProduct.stock + (restockModalQty || 0)} {restockModalProduct.unidad}
                  </strong>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1 flex items-center gap-1" style={{ color: 'var(--ink)' }}>
                    <Calendar className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                    <span>Día de reposición *</span>
                  </label>
                  <input
                    type="date"
                    value={restockModalFecha}
                    onChange={(e) => setRestockModalFecha(e.target.value)}
                    className="w-full rounded-lg border px-3 py-2 text-xs sm:text-sm font-semibold focus:outline-hidden"
                    style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                    Cantidad a ingresar *
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={restockModalQty}
                    onChange={(e) => setRestockModalQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-full rounded-lg border px-3 py-2 text-xs sm:text-sm font-bold tabular-nums focus:outline-hidden"
                    style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                  Motivo / Proveedor / Factura
                </label>
                <input
                  type="text"
                  value={restockModalMotivo}
                  onChange={(e) => setRestockModalMotivo(e.target.value)}
                  placeholder="Ej.: Ingreso factura #001-234 · Proveedor..."
                  className="w-full rounded-lg border px-3 py-2 text-xs sm:text-sm focus:outline-hidden"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                />
              </div>

              {restockModalError && (
                <p className="text-xs font-semibold" style={{ color: 'var(--bad)' }}>
                  {restockModalError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--line)' }}>
                <button
                  type="button"
                  onClick={() => setRestockModalProduct(null)}
                  className="rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer"
                  style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold text-white shadow-xs cursor-pointer hover:opacity-90"
                  style={{ background: 'var(--accent)' }}
                >
                  <PackagePlus className="h-4 w-4" />
                  <span>Confirmar reposición</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
