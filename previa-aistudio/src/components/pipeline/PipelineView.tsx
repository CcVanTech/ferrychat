import React, { useState } from 'react';
import {
  Kanban,
  Plus,
  ArrowRight,
  ArrowLeft,
  DollarSign,
  Trash2,
  Truck,
  X,
  Save,
  Search,
  Phone,
  MapPin,
  FlaskConical,
  Tag,
  Percent,
  BarChart3,
  Copy,
  Check,
  Edit2,
  Power,
  Package,
  Share2,
  Bell,
  Wallet,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import {
  Lead,
  Contacto,
  ClasificacionCliente,
  OpcionLaboratorio,
  Producto,
  Promocion,
} from '@/types';
import { INITIAL_OPCIONES_LAB, INITIAL_PROMOCIONES } from '@/lib/constants';
import { isLeadUnpaid } from '@/lib/storage';

interface PipelineViewProps {
  leads: Lead[];
  contactos?: Contacto[];
  productos?: Producto[];
  promociones?: Promocion[];
  opcionesLab?: OpcionLaboratorio[];
  onAddLead: (lead: Omit<Lead, 'id'>) => void;
  onUpdateLead: (lead: Lead) => void;
  onDeleteLead: (id: string) => void;
  onAddPromocion?: (p: Omit<Promocion, 'id' | 'usosCount' | 'fechaCreacion'>) => void;
  onUpdatePromocion?: (p: Promocion) => void;
  onDeletePromocion?: (id: string) => void;
  onRegistrarPago?: (params: {
    pedidoId?: number;
    leadId?: string;
    nuevoAbonoTotal?: number;
    marcarCompleto?: boolean;
    recordatorioFecha?: string;
    recordatorioNota?: string;
  }) => void;
  onEnviarRecordatorioCobro?: (params: {
    clienteNombre: string;
    telefono: string;
    saldoPendiente: number;
    montoTotal?: number;
    montoAbonado?: number;
    fechaRecordatorio?: string;
    nota?: string;
    pedidoId?: number;
    leadId?: string;
  }) => { convId: string };
  onNavigateToEnvios: (clientName?: string) => void;
  onUpdateContactoClasificacion?: (contactoId: string, clasificacion: ClasificacionCliente) => void;
}

type PipelineSubTab = 'pipeline' | 'promociones' | 'metricas';

const STAGES: Array<{ key: Lead['etapa']; label: string; color: string }> = [
  { key: 'nuevo', label: 'Nuevo lead', color: '#6366F1' },
  { key: 'conversacion', label: 'En conversación', color: '#0EA5E9' },
  { key: 'cotizacion', label: 'Cotización', color: '#F59E0B' },
  { key: 'negociacion', label: 'Negociación', color: '#8B5CF6' },
  { key: 'ganado', label: 'Venta ganada', color: '#10B981' },
  { key: 'perdido', label: 'Perdido', color: '#EF4444' },
];

const REDES_SOCIALES = ['Instagram', 'TikTok', 'Facebook', 'WhatsApp', 'YouTube', 'General'];

export const PipelineView: React.FC<PipelineViewProps> = ({
  leads,
  contactos,
  productos = [],
  promociones = INITIAL_PROMOCIONES,
  opcionesLab = INITIAL_OPCIONES_LAB,
  onAddLead,
  onUpdateLead,
  onDeleteLead,
  onAddPromocion,
  onUpdatePromocion,
  onDeletePromocion,
  onRegistrarPago,
  onEnviarRecordatorioCobro,
  onNavigateToEnvios,
}) => {
  const [subTab, setSubTab] = useState<PipelineSubTab>('pipeline');

  // Pipeline tab states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStage, setFilterStage] = useState<'todos' | 'proceso' | 'ganado'>('todos');
  const [filterPago, setFilterPago] = useState<'todos' | 'completo' | 'abono'>('todos');
  const [pipelineFeedback, setPipelineFeedback] = useState<string | null>(null);

  // Payment collection modal state
  const [paymentLead, setPaymentLead] = useState<Lead | null>(null);
  const [paymentAbonoExtra, setPaymentAbonoExtra] = useState<string>('');
  const [paymentRecDate, setPaymentRecDate] = useState<string>('');
  const [paymentRecNote, setPaymentRecNote] = useState<string>('');

  // Deal form state
  const [contactoNombre, setContactoNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [titulo, setTitulo] = useState('');
  const [monto, setMonto] = useState<number | string>(100);
  const [prioridad, setPrioridad] = useState<Lead['prioridad']>('media');
  const [etapa, setEtapa] = useState<Lead['etapa']>('nuevo');
  const [notas, setNotas] = useState('');

  // Promociones states
  const [promoSearch, setPromoSearch] = useState('');
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [isPromoModalOpen, setIsPromoModalOpen] = useState(false);
  const [editingPromo, setEditingPromo] = useState<Promocion | null>(null);
  const [promoToDelete, setPromoToDelete] = useState<Promocion | null>(null);

  // Promo modal form fields
  const [promoCodigo, setPromoCodigo] = useState('');
  const [promoDescripcion, setPromoDescripcion] = useState('');
  const [promoRedSocial, setPromoRedSocial] = useState('Instagram');
  const [promoTipo, setPromoTipo] = useState<'porcentaje' | 'dolares'>('porcentaje');
  const [promoValor, setPromoValor] = useState<number | string>(10);
  const [promoAplicaATodos, setPromoAplicaATodos] = useState(true);
  const [promoSkus, setPromoSkus] = useState<string[]>([]);
  const [promoActiva, setPromoActiva] = useState(true);
  const [promoProdSearch, setPromoProdSearch] = useState('');
  const [promoProdCatFilter, setPromoProdCatFilter] = useState('todas');
  const [promoFormError, setPromoFormError] = useState<string | null>(null);

  const totalPipelineValue = leads
    .filter((l) => l.etapa !== 'perdido' && l.etapa !== 'ganado')
    .reduce((sum, l) => sum + (l.monto || 0), 0);

  const totalWonValue = leads
    .filter((l) => l.etapa === 'ganado')
    .reduce((sum, l) => sum + (l.monto || 0), 0);

  const abonoLeads = leads.filter((l) => isLeadUnpaid(l));
  const totalPorCobrar = abonoLeads.reduce(
    (sum, l) => sum + (l.saldoPendiente ?? Math.max(0, (l.monto || 0) - (l.montoAbonado || 0))),
    0
  );

  const openPaymentModal = (lead: Lead) => {
    setPaymentLead(lead);
    const pending = lead.saldoPendiente ?? Math.max(0, lead.monto - (lead.montoAbonado ?? 0));
    setPaymentAbonoExtra(pending > 0 ? pending.toFixed(2) : '');
    setPaymentRecDate(lead.recordatorioCobroFecha || new Date().toISOString().split('T')[0]);
    setPaymentRecNote(lead.recordatorioCobroNota || '');
  };

  const filteredLeads = leads.filter((l) => {
    const q = searchQuery.toLowerCase();
    const matchSearch =
      !q ||
      l.contactoNombre.toLowerCase().includes(q) ||
      l.titulo.toLowerCase().includes(q) ||
      l.telefono.includes(q) ||
      (l.promoCodigo && l.promoCodigo.toLowerCase().includes(q));

    if (!matchSearch) return false;

    if (filterStage === 'proceso' && (l.etapa === 'ganado' || l.etapa === 'perdido')) {
      return false;
    }
    if (filterStage === 'ganado' && l.etapa !== 'ganado') {
      return false;
    }
    if (filterPago === 'completo') {
      return l.etapa === 'ganado' && !isLeadUnpaid(l);
    }
    if (filterPago === 'abono') {
      return isLeadUnpaid(l);
    }
    return true;
  });

  const handleMoveStage = (lead: Lead, direction: 1 | -1) => {
    const currentIndex = STAGES.findIndex((s) => s.key === lead.etapa);
    const nextIndex = currentIndex + direction;
    if (nextIndex >= 0 && nextIndex < STAGES.length) {
      onUpdateLead({
        ...lead,
        etapa: STAGES[nextIndex].key,
      });
    }
  };

  const handleSaveLead = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactoNombre.trim() || !titulo.trim()) return;

    onAddLead({
      contactoNombre: contactoNombre.trim(),
      telefono: telefono.trim(),
      titulo: titulo.trim(),
      monto: typeof monto === 'string' ? parseFloat(monto) || 0 : monto,
      prioridad,
      etapa,
      notas: notas.trim(),
      fecha: new Date().toISOString().split('T')[0],
    });

    setIsModalOpen(false);
    setContactoNombre('');
    setTelefono('');
    setTitulo('');
    setMonto(100);
    setNotas('');
  };

  /* ---------------- PROMOCIONES HANDLERS ---------------- */
  const openNewPromoModal = () => {
    setEditingPromo(null);
    setPromoCodigo('');
    setPromoDescripcion('');
    setPromoRedSocial('Instagram');
    setPromoTipo('porcentaje');
    setPromoValor(10);
    setPromoAplicaATodos(true);
    setPromoSkus([]);
    setPromoActiva(true);
    setPromoProdSearch('');
    setPromoProdCatFilter('todas');
    setPromoFormError(null);
    setIsPromoModalOpen(true);
  };

  const openEditPromoModal = (promo: Promocion) => {
    setEditingPromo(promo);
    setPromoCodigo(promo.codigo);
    setPromoDescripcion(promo.descripcion);
    setPromoRedSocial(promo.redSocial || 'Instagram');
    setPromoTipo(promo.tipoDescuento);
    setPromoValor(promo.valor);
    setPromoAplicaATodos(promo.aplicaATodos);
    setPromoSkus([...promo.productosSkus]);
    setPromoActiva(promo.activa);
    setPromoProdSearch('');
    setPromoProdCatFilter('todas');
    setPromoFormError(null);
    setIsPromoModalOpen(true);
  };

  const togglePromoSku = (sku: string) => {
    setPromoSkus((prev) =>
      prev.includes(sku) ? prev.filter((item) => item !== sku) : [...prev, sku]
    );
  };

  const handleSavePromo = (e: React.FormEvent) => {
    e.preventDefault();
    setPromoFormError(null);

    const cleanCode = promoCodigo.trim().toUpperCase().replace(/\s+/g, '');
    if (!cleanCode) {
      setPromoFormError('Ingresa un código promocional (ej.: INSTA15).');
      return;
    }

    const numericVal = typeof promoValor === 'string' ? parseFloat(promoValor) : promoValor;
    if (!numericVal || numericVal <= 0) {
      setPromoFormError('El valor del descuento debe ser mayor a 0.');
      return;
    }
    if (promoTipo === 'porcentaje' && numericVal > 100) {
      setPromoFormError('El descuento porcentual no puede superar el 100%.');
      return;
    }
    if (!promoAplicaATodos && promoSkus.length === 0) {
      setPromoFormError('Selecciona al menos un producto para esta promoción o marca "Todos los productos".');
      return;
    }

    const duplicate = promociones.find(
      (pr) => pr.codigo.toUpperCase() === cleanCode && pr.id !== editingPromo?.id
    );
    if (duplicate) {
      setPromoFormError(`Ya existe una promoción con el código "${cleanCode}".`);
      return;
    }

    if (editingPromo && onUpdatePromocion) {
      onUpdatePromocion({
        ...editingPromo,
        codigo: cleanCode,
        descripcion: promoDescripcion.trim() || `Descuento ${promoRedSocial}`,
        redSocial: promoRedSocial,
        tipoDescuento: promoTipo,
        valor: numericVal,
        aplicaATodos: promoAplicaATodos,
        productosSkus: promoAplicaATodos ? [] : promoSkus,
        activa: promoActiva,
      });
    } else if (onAddPromocion) {
      onAddPromocion({
        codigo: cleanCode,
        descripcion: promoDescripcion.trim() || `Descuento ${promoRedSocial}`,
        redSocial: promoRedSocial,
        tipoDescuento: promoTipo,
        valor: numericVal,
        aplicaATodos: promoAplicaATodos,
        productosSkus: promoAplicaATodos ? [] : promoSkus,
        activa: promoActiva,
      });
    }

    setIsPromoModalOpen(false);
  };

  const handleCopyCode = (promo: Promocion) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(promo.codigo).catch(() => {});
    }
    setCopiedCodeId(promo.id);
    setTimeout(() => setCopiedCodeId(null), 1600);
  };

  const filteredPromos = promociones.filter((p) => {
    const q = promoSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      p.codigo.toLowerCase().includes(q) ||
      p.descripcion.toLowerCase().includes(q) ||
      (p.redSocial && p.redSocial.toLowerCase().includes(q))
    );
  });

  const promoCategories = [
    'todas',
    ...Array.from(new Set(productos.map((p) => p.categoria || 'General'))),
  ];

  const filteredModalProducts = productos.filter((p) => {
    const q = promoProdSearch.trim().toLowerCase();
    const matchQ =
      !q ||
      p.sku.toLowerCase().includes(q) ||
      p.nombre.toLowerCase().includes(q) ||
      (p.familia && p.familia.toLowerCase().includes(q));
    const matchCat =
      promoProdCatFilter === 'todas' || (p.categoria || 'General') === promoProdCatFilter;
    return matchQ && matchCat;
  });

  // Metrics data
  const activePromosCount = promociones.filter((p) => p.activa).length;
  const totalPromoRedemptions = promociones.reduce((acc, p) => acc + (p.usosCount || 0), 0);
  const wonCount = leads.filter((l) => l.etapa === 'ganado').length;
  const lostCount = leads.filter((l) => l.etapa === 'perdido').length;
  const closeRate = wonCount + lostCount > 0 ? Math.round((wonCount / (wonCount + lostCount)) * 100) : 100;

  return (
    <section className="max-w-7xl mx-auto py-5 px-4 sm:px-6 space-y-4">
      {/* 3 Sub-Navigation Buttons for Pipeline */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl border shadow-2xs"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          role="tablist"
          aria-label="Secciones de Pipeline"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'pipeline'}
            onClick={() => setSubTab('pipeline')}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'pipeline'
                ? 'text-white shadow-xs'
                : 'hover:bg-black/5 dark:hover:bg-white/5'
            }`}
            style={{
              background: subTab === 'pipeline' ? 'var(--accent)' : 'transparent',
              color: subTab === 'pipeline' ? '#FFFFFF' : 'var(--ink)',
            }}
          >
            <Kanban className="h-4 w-4" />
            <span>Pipeline</span>
            <span
              className="text-[11px] font-extrabold px-1.5 py-0.2 rounded-full tabular-nums"
              style={{
                background: subTab === 'pipeline' ? 'rgba(255,255,255,0.22)' : 'var(--bg)',
                color: subTab === 'pipeline' ? '#FFFFFF' : 'var(--muted)',
              }}
            >
              {leads.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'promociones'}
            onClick={() => setSubTab('promociones')}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'promociones'
                ? 'text-white shadow-xs'
                : 'hover:bg-black/5 dark:hover:bg-white/5'
            }`}
            style={{
              background: subTab === 'promociones' ? 'var(--accent)' : 'transparent',
              color: subTab === 'promociones' ? '#FFFFFF' : 'var(--ink)',
            }}
          >
            <Tag className="h-4 w-4" />
            <span>Promociones</span>
            <span
              className="text-[11px] font-extrabold px-1.5 py-0.2 rounded-full tabular-nums"
              style={{
                background: subTab === 'promociones' ? 'rgba(255,255,255,0.22)' : 'var(--bg)',
                color: subTab === 'promociones' ? '#FFFFFF' : 'var(--muted)',
              }}
            >
              {activePromosCount}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'metricas'}
            onClick={() => setSubTab('metricas')}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'metricas'
                ? 'text-white shadow-xs'
                : 'hover:bg-black/5 dark:hover:bg-white/5'
            }`}
            style={{
              background: subTab === 'metricas' ? 'var(--accent)' : 'transparent',
              color: subTab === 'metricas' ? '#FFFFFF' : 'var(--ink)',
            }}
          >
            <BarChart3 className="h-4 w-4" />
            <span>Métricas</span>
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: PIPELINE KANBAN                                              */}
      {/* =================================================================== */}
      {subTab === 'pipeline' && (
        <div>
          {/* Top Banner Stats & Controls */}
          <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-lg font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                <Kanban className="h-5 w-5" style={{ color: 'var(--accent)' }} />
                <span>Pipeline de Ventas</span>
              </h2>
              <p className="text-xs sm:text-sm" style={{ color: 'var(--muted)' }}>
                Seguimiento comercial ajustado a pantalla sin desplazamiento horizontal.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar trato o cliente..."
                  className="rounded-lg border pl-8 pr-2.5 py-1.5 text-xs focus:outline-hidden w-44 sm:w-52"
                  style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                />
              </div>

              <div className="flex items-center gap-1 bg-slate-200/80 dark:bg-slate-800 p-1 rounded-lg text-xs font-bold border border-slate-300 dark:border-slate-700">
                <button
                  onClick={() => setFilterStage('todos')}
                  className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filterStage === 'todos'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs font-extrabold'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  Todas ({leads.length})
                </button>
                <button
                  onClick={() => setFilterStage('proceso')}
                  className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filterStage === 'proceso'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs font-extrabold'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  En proceso (${totalPipelineValue.toFixed(0)})
                </button>
                <button
                  onClick={() => setFilterStage('ganado')}
                  className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filterStage === 'ganado'
                      ? 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-2xs font-extrabold'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  Ventas ganadas (${totalWonValue.toFixed(0)})
                </button>
              </div>

              {/* Clasificación por Pago completo vs Solo abono */}
              <div className="flex items-center gap-1 bg-slate-200/80 dark:bg-slate-800 p-1 rounded-lg text-xs font-bold border border-slate-300 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setFilterPago('todos')}
                  className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filterPago === 'todos'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs font-extrabold'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  Todos pagos
                </button>
                <button
                  type="button"
                  onClick={() => setFilterPago('completo')}
                  className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filterPago === 'completo'
                      ? 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-2xs font-extrabold'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  Pago completo
                </button>
                <button
                  type="button"
                  onClick={() => setFilterPago('abono')}
                  className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    filterPago === 'abono'
                      ? 'bg-amber-500 text-white shadow-2xs font-extrabold'
                      : 'text-amber-800 dark:text-amber-300 hover:opacity-85'
                  }`}
                >
                  Solo abono ({abonoLeads.length})
                </button>
              </div>

              <button
                onClick={() => setIsModalOpen(true)}
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs sm:text-sm font-semibold text-white shadow-xs hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                style={{ background: 'var(--accent)' }}
              >
                <Plus className="h-4 w-4" />
                <span>Nuevo trato</span>
              </button>
            </div>
          </div>

          {pipelineFeedback && (
            <div
              className="mb-3 rounded-lg border px-3 py-2 text-xs font-bold flex items-center justify-between gap-2"
              style={{ background: 'var(--ok-bg)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
            >
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{pipelineFeedback}</span>
              </span>
              <button type="button" onClick={() => setPipelineFeedback(null)} className="cursor-pointer opacity-75 hover:opacity-100">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Kanban Columns */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2 w-full">
            {STAGES.map((col, colIdx) => {
              const colLeads = filteredLeads.filter((l) => l.etapa === col.key);
              const colTotal = colLeads.reduce((s, l) => s + (l.monto || 0), 0);
              const isWonColumn = col.key === 'ganado';

              return (
                <div
                  key={col.key}
                  className={`rounded-xl border p-2 flex flex-col min-w-0 transition-colors ${
                    isWonColumn ? 'bg-emerald-500/5 border-emerald-500/30' : ''
                  }`}
                  style={{
                    background: isWonColumn ? undefined : 'var(--surface)',
                    borderColor: isWonColumn ? undefined : 'var(--line)',
                    minHeight: '520px',
                  }}
                >
                  {/* Column Header */}
                  <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b" style={{ borderColor: 'var(--line)' }}>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ background: col.color }}
                      />
                      <span className="text-xs font-bold truncate" style={{ color: 'var(--ink)' }}>
                        {col.label}
                      </span>
                    </div>
                    <span
                      className="text-[10px] font-bold px-1.5 py-0.2 rounded-full shrink-0 tabular-nums"
                      style={{
                        background: isWonColumn ? 'var(--ok-bg)' : 'rgba(0,0,0,0.05)',
                        color: isWonColumn ? 'var(--accent)' : 'var(--muted)',
                      }}
                    >
                      {colLeads.length}
                    </span>
                  </div>

                  <div className="text-[11px] font-bold mb-2 flex items-center justify-between text-slate-700 dark:text-slate-300">
                    <span>Subtotal:</span>
                    <span className={`tabular-nums ${isWonColumn ? 'text-emerald-700 dark:text-emerald-300 font-extrabold' : 'font-extrabold text-slate-900 dark:text-slate-100'}`}>
                      ${colTotal.toFixed(0)}
                    </span>
                  </div>

                  {/* Cards in column */}
                  <div className="space-y-2 flex-1 overflow-y-auto pr-0.5">
                    {colLeads.length === 0 ? (
                      <div className="py-8 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Sin tratos
                      </div>
                    ) : (
                      colLeads.map((lead) => {
                        const isWon = lead.etapa === 'ganado';
                        return (
                          <div
                            key={lead.id}
                            className={`rounded-lg border p-2.5 shadow-2xs transition-all hover:shadow-xs group ${
                              isWon
                                ? 'bg-white dark:bg-slate-800 border-emerald-500 ring-1 ring-emerald-500/20'
                                : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-1 mb-1">
                              <span className="font-extrabold text-xs truncate block text-slate-900 dark:text-slate-50">
                                {lead.contactoNombre}
                              </span>
                              <button
                                onClick={() => onDeleteLead(lead.id)}
                                className="opacity-0 group-hover:opacity-100 p-0.5 text-rose-500 hover:text-rose-700 transition-opacity shrink-0"
                                title="Eliminar trato"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            <p className="text-[11.5px] line-clamp-2 mb-1.5 font-bold leading-snug text-slate-800 dark:text-slate-200">
                              {lead.titulo}
                            </p>

                            {lead.telefono && (
                              <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                <Phone className="h-3 w-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                <span className="truncate">{lead.telefono}</span>
                              </div>
                            )}

                            {(() => {
                              if (!contactos) return null;
                              const contact = contactos.find(
                                (c) =>
                                  c.id === lead.contactoId ||
                                  c.nombre.toLowerCase() === lead.contactoNombre.toLowerCase() ||
                                  (lead.telefono && c.telefono.replace(/\s+/g, '') === lead.telefono.replace(/\s+/g, ''))
                              );
                              if (!contact) return null;
                              const arq = opcionesLab.find((cl) => cl.key === (contact.clasificacion || 'general'));
                              const isGeneral = !contact.clasificacion || contact.clasificacion === 'general';
                              return (
                                <div className="flex items-center gap-1 mb-1.5">
                                  <span
                                    className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded-md border flex items-center gap-1 ${
                                      !isGeneral
                                        ? 'bg-indigo-50 text-indigo-800 dark:bg-indigo-950/80 dark:text-indigo-200 border-indigo-200 dark:border-indigo-800/60'
                                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800/80 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                                    }`}
                                    title={`Laboratorio: ${arq?.label || 'General'} - ${arq?.desc || ''}`}
                                  >
                                    <FlaskConical className="h-2.5 w-2.5 text-indigo-500 shrink-0" />
                                    <span className="truncate max-w-[140px]">{arq?.label || 'General'}</span>
                                  </span>
                                </div>
                              );
                            })()}

                            {lead.promoCodigo && (
                              <div className="mb-1 text-[10.5px] font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1">
                                <Tag className="h-3 w-3 shrink-0" />
                                <span>Código promo: {lead.promoCodigo}</span>
                              </div>
                            )}

                            {isLeadUnpaid(lead) ? (
                              <div
                                className="p-2 rounded-lg border text-[11px] space-y-1.5 mb-1.5"
                                style={{ background: 'var(--warn-bg)', borderColor: 'var(--warn)' }}
                              >
                                <div className="flex items-center justify-between font-bold tabular-nums">
                                  <span className="text-amber-900 dark:text-amber-200 flex items-center gap-1">
                                    <AlertTriangle className="h-3 w-3 shrink-0" />
                                    <span>Abono: ${(lead.montoAbonado ?? 0).toFixed(2)}</span>
                                  </span>
                                  <span className="font-black text-rose-700 dark:text-rose-300">
                                    Debe ${(lead.saldoPendiente ?? Math.max(0, lead.monto - (lead.montoAbonado ?? 0))).toFixed(2)}
                                  </span>
                                </div>
                                {lead.recordatorioCobroFecha && (
                                  <div className="text-[10.5px] font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1">
                                    <Bell className="h-3 w-3 shrink-0" />
                                    <span>Cobrar: {lead.recordatorioCobroFecha}</span>
                                  </div>
                                )}
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {onRegistrarPago && (
                                    <button
                                      type="button"
                                      onClick={() => openPaymentModal(lead)}
                                      className="rounded px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer whitespace-nowrap"
                                      style={{ background: 'var(--accent)' }}
                                    >
                                      Cobrar / Abonar
                                    </button>
                                  )}
                                  {onEnviarRecordatorioCobro && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const pending = lead.saldoPendiente ?? Math.max(0, lead.monto - (lead.montoAbonado ?? 0));
                                        onEnviarRecordatorioCobro({
                                          clienteNombre: lead.contactoNombre,
                                          telefono: lead.telefono,
                                          saldoPendiente: pending,
                                          montoTotal: lead.monto,
                                          montoAbonado: lead.montoAbonado,
                                          fechaRecordatorio: lead.recordatorioCobroFecha,
                                          nota: lead.recordatorioCobroNota,
                                          pedidoId: lead.pedidoId,
                                          leadId: lead.id,
                                        });
                                        setPipelineFeedback(`Recordatorio enviado por WhatsApp a ${lead.contactoNombre}.`);
                                      }}
                                      className="rounded border px-2 py-0.5 text-[10px] font-bold cursor-pointer whitespace-nowrap"
                                      style={{ background: 'var(--surface)', borderColor: 'var(--warn)', color: 'var(--warn)' }}
                                    >
                                      Recordatorio WA
                                    </button>
                                  )}
                                </div>
                              </div>
                            ) : (
                              isWon && (
                                <div className="mb-1 text-[10.5px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                                  <CheckCircle2 className="h-3 w-3 shrink-0" />
                                  <span>Pago completo</span>
                                </div>
                              )
                            )}

                            {isWon && lead.notas && (
                              <div className="p-1.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-[11px] font-medium leading-tight text-emerald-950 dark:text-emerald-100 mb-1.5 border border-emerald-300 dark:border-emerald-700">
                                <div className="flex items-start gap-1">
                                  <MapPin className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                  <span className="line-clamp-2">{lead.notas}</span>
                                </div>
                              </div>
                            )}

                            <div className="flex items-center justify-between text-xs font-bold pt-1.5 border-t border-slate-200 dark:border-slate-700">
                              <span className="text-emerald-700 dark:text-emerald-300 font-extrabold text-xs tabular-nums">
                                ${lead.monto.toFixed(2)}
                              </span>
                              <span
                                className={`text-[9.5px] uppercase font-extrabold px-1.5 py-0.5 rounded border ${
                                  lead.prioridad === 'alta'
                                    ? 'bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-950 dark:text-rose-200 dark:border-rose-800'
                                    : lead.prioridad === 'media'
                                    ? 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950 dark:text-amber-200 dark:border-amber-800'
                                    : 'bg-slate-200 text-slate-900 border-slate-300 dark:bg-slate-700 dark:text-slate-100 dark:border-slate-600'
                                }`}
                              >
                                {lead.prioridad}
                              </span>
                            </div>

                            {isWon && (
                              <button
                                onClick={() => onNavigateToEnvios(lead.contactoNombre)}
                                className="mt-2 w-full flex items-center justify-center gap-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-bold py-1 transition-colors shadow-2xs cursor-pointer"
                              >
                                <Truck className="h-3 w-3" />
                                <span>Imprimir en Envíos</span>
                              </button>
                            )}

                            <div className="mt-2 flex items-center justify-between gap-1 pt-1 border-t text-[10px]" style={{ borderColor: 'var(--line)' }}>
                              <button
                                onClick={() => handleMoveStage(lead, -1)}
                                disabled={colIdx === 0}
                                className="p-1 rounded text-slate-400 hover:text-slate-700 disabled:opacity-20"
                                title="Mover etapa anterior"
                              >
                                <ArrowLeft className="h-2.5 w-2.5" />
                              </button>

                              <span className="text-[9.5px] text-slate-400 font-mono">
                                {lead.fecha.slice(5)}
                              </span>

                              <button
                                onClick={() => handleMoveStage(lead, 1)}
                                disabled={colIdx === STAGES.length - 1}
                                className="p-1 rounded text-slate-400 hover:text-slate-700 disabled:opacity-20"
                                title="Mover siguiente etapa"
                              >
                                <ArrowRight className="h-2.5 w-2.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: PROMOCIONES & CÓDIGOS PARA REDES SOCIALES                    */}
      {/* =================================================================== */}
      {subTab === 'promociones' && (
        <div className="space-y-4">
          <div
            className="rounded-xl border p-4 sm:p-5 shadow-xs space-y-4"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                  <Tag className="h-5 w-5" style={{ color: 'var(--accent)' }} />
                  <span>Códigos promocionales para redes sociales</span>
                </h2>
                <p className="text-xs sm:text-sm" style={{ color: 'var(--muted)' }}>
                  Crea códigos con descuento porcentual (%) o en dólares ($) y elige exactamente a qué productos aplican.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="search"
                    value={promoSearch}
                    onChange={(e) => setPromoSearch(e.target.value)}
                    placeholder="Buscar código o red social..."
                    className="rounded-lg border pl-8 pr-2.5 py-1.5 text-xs focus:outline-hidden w-48 sm:w-60"
                    style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                  />
                </div>

                <button
                  type="button"
                  onClick={openNewPromoModal}
                  className="flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold text-white shadow-xs hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                  style={{ background: 'var(--accent)' }}
                >
                  <Plus className="h-4 w-4" />
                  <span>Nuevo código promocional</span>
                </button>
              </div>
            </div>

            {filteredPromos.length === 0 ? (
              <div
                className="rounded-xl border border-dashed py-12 text-center space-y-2"
                style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}
              >
                <Tag className="h-8 w-8 mx-auto opacity-40" />
                <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                  No hay códigos promocionales registrados
                </p>
                <p className="text-xs">
                  Crea un código para campañas de Instagram, TikTok, Facebook o WhatsApp y aplícalo al generar ventas.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {filteredPromos.map((promo) => {
                  const selectedProds = promo.aplicaATodos
                    ? []
                    : promo.productosSkus
                        .map((sku) => productos.find((pr) => pr.sku === sku))
                        .filter(Boolean) as Producto[];

                  return (
                    <div
                      key={promo.id}
                      className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-all shadow-2xs ${
                        !promo.activa ? 'opacity-70' : ''
                      }`}
                      style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}
                    >
                      <div className="space-y-2.5">
                        {/* Top row: Code + Copy + Active status */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className="font-mono font-black text-sm px-2.5 py-1 rounded-lg border tracking-wider"
                              style={{
                                background: 'var(--surface)',
                                borderColor: 'var(--accent)',
                                color: 'var(--accent)',
                              }}
                            >
                              {promo.codigo}
                            </span>

                            <button
                              type="button"
                              onClick={() => handleCopyCode(promo)}
                              title="Copiar código para redes sociales"
                              className="p-1.5 rounded-lg border hover:opacity-80 transition-opacity cursor-pointer"
                              style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--muted)' }}
                            >
                              {copiedCodeId === promo.id ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>

                          <span
                            className={`text-[11px] font-extrabold px-2 py-0.5 rounded-md border ${
                              promo.activa
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                                : 'bg-slate-200 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                            }`}
                          >
                            {promo.activa ? 'Activo' : 'Pausado'}
                          </span>
                        </div>

                        {/* Discount value + Social Network */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            {promo.tipoDescuento === 'porcentaje' ? (
                              <span className="inline-flex items-center gap-1 text-sm font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                                <Percent className="h-3.5 w-3.5" />
                                {promo.valor}% de descuento
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-sm font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                                <DollarSign className="h-3.5 w-3.5" />
                                ${promo.valor.toFixed(2)} USD de descuento
                              </span>
                            )}
                          </div>

                          {promo.redSocial && (
                            <span
                              className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md border"
                              style={{
                                background: 'var(--surface)',
                                borderColor: 'var(--line)',
                                color: 'var(--ink)',
                              }}
                            >
                              <Share2 className="h-3 w-3 text-indigo-500" />
                              {promo.redSocial}
                            </span>
                          )}
                        </div>

                        <p className="text-xs font-medium leading-snug" style={{ color: 'var(--muted)' }}>
                          {promo.descripcion}
                        </p>

                        {/* Products scope */}
                        <div
                          className="rounded-lg border p-2.5 text-xs space-y-1.5"
                          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
                        >
                          <div className="flex items-center justify-between font-bold" style={{ color: 'var(--ink)' }}>
                            <span className="flex items-center gap-1.5">
                              <Package className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                              <span>Productos incluidos:</span>
                            </span>
                            <span className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                              {promo.aplicaATodos ? 'Todo el catálogo' : `${promo.productosSkus.length} prod.`}
                            </span>
                          </div>

                          {!promo.aplicaATodos && (
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {selectedProds.slice(0, 4).map((sp) => (
                                <span
                                  key={sp.sku}
                                  className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded border truncate max-w-[160px]"
                                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                                  title={`${sp.sku} · ${sp.nombre}`}
                                >
                                  {sp.sku} · {sp.nombre}
                                </span>
                              ))}
                              {selectedProds.length > 4 && (
                                <span className="text-[10.5px] font-bold px-1.5 py-0.5" style={{ color: 'var(--muted)' }}>
                                  +{selectedProds.length - 4} más
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Footer Actions */}
                      <div
                        className="flex items-center justify-between gap-2 pt-2.5 border-t text-xs"
                        style={{ borderColor: 'var(--line)' }}
                      >
                        <span className="text-[11px] font-semibold tabular-nums" style={{ color: 'var(--muted)' }}>
                          Canjes: <strong style={{ color: 'var(--ink)' }}>{promo.usosCount}</strong>
                        </span>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onUpdatePromocion?.({ ...promo, activa: !promo.activa })}
                            title={promo.activa ? 'Pausar código' : 'Activar código'}
                            className="rounded-md border px-2 py-1 text-[11px] font-bold flex items-center gap-1 hover:opacity-80 cursor-pointer whitespace-nowrap shrink-0"
                            style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                          >
                            <Power className="h-3 w-3" />
                            <span>{promo.activa ? 'Pausar' : 'Activar'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditPromoModal(promo)}
                            title="Editar código y productos"
                            className="rounded-md border p-1.5 hover:opacity-80 cursor-pointer"
                            style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setPromoToDelete(promo)}
                            title="Eliminar promoción"
                            className="rounded-md border p-1.5 hover:opacity-80 cursor-pointer"
                            style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--bad)' }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: MÉTRICAS                                                     */}
      {/* =================================================================== */}
      {subTab === 'metricas' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="rounded-xl border p-4 shadow-2xs" style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}>
              <span className="text-xs font-semibold block" style={{ color: 'var(--muted)' }}>
                Pipeline en curso
              </span>
              <span className="text-xl font-black mt-1 block tabular-nums" style={{ color: 'var(--ink)' }}>
                ${totalPipelineValue.toFixed(2)}
              </span>
            </div>

            <div className="rounded-xl border p-4 shadow-2xs" style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}>
              <span className="text-xs font-semibold block" style={{ color: 'var(--muted)' }}>
                Ventas ganadas
              </span>
              <span className="text-xl font-black mt-1 block text-emerald-600 dark:text-emerald-400 tabular-nums">
                ${totalWonValue.toFixed(2)}
              </span>
            </div>

            <div className="rounded-xl border p-4 shadow-2xs" style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}>
              <span className="text-xs font-semibold block" style={{ color: 'var(--muted)' }}>
                Por cobrar (Abonos)
              </span>
              <span className="text-xl font-black mt-1 block text-amber-600 dark:text-amber-400 tabular-nums">
                ${totalPorCobrar.toFixed(2)}
              </span>
            </div>

            <div className="rounded-xl border p-4 shadow-2xs" style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}>
              <span className="text-xs font-semibold block" style={{ color: 'var(--muted)' }}>
                Efectividad de cierre
              </span>
              <span className="text-xl font-black mt-1 block tabular-nums" style={{ color: 'var(--ink)' }}>
                {closeRate}%
              </span>
            </div>

            <div className="rounded-xl border p-4 shadow-2xs" style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}>
              <span className="text-xs font-semibold block" style={{ color: 'var(--muted)' }}>
                Canjes de códigos promo
              </span>
              <span className="text-xl font-black mt-1 block text-indigo-600 dark:text-indigo-400 tabular-nums">
                {totalPromoRedemptions} usos
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Funnel por etapa */}
            <div className="rounded-xl border p-4 shadow-2xs space-y-3" style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}>
              <h3 className="text-sm font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                <BarChart3 className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                <span>Distribución por etapa del Pipeline</span>
              </h3>
              <div className="space-y-2.5">
                {STAGES.map((st) => {
                  const stageLeads = leads.filter((l) => l.etapa === st.key);
                  const stageVal = stageLeads.reduce((s, l) => s + (l.monto || 0), 0);
                  const pct = leads.length > 0 ? Math.round((stageLeads.length / leads.length) * 100) : 0;
                  return (
                    <div key={st.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                          <span className="h-2.5 w-2.5 rounded-full" style={{ background: st.color }} />
                          <span>{st.label}</span>
                        </span>
                        <span className="tabular-nums" style={{ color: 'var(--muted)' }}>
                          {stageLeads.length} tratos · <strong style={{ color: 'var(--ink)' }}>${stageVal.toFixed(2)}</strong>
                        </span>
                      </div>
                      <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--bg)' }}>
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${pct}%`, background: st.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Rendimiento de códigos promocionales */}
            <div className="rounded-xl border p-4 shadow-2xs space-y-3" style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}>
              <h3 className="text-sm font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                <Tag className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                <span>Rendimiento de promociones en redes</span>
              </h3>
              {promociones.length === 0 ? (
                <p className="text-xs py-6 text-center" style={{ color: 'var(--muted)' }}>
                  No hay códigos promocionales creados aún.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border" style={{ borderColor: 'var(--line)' }}>
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b" style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}>
                        <th className="py-2 px-3 font-semibold" style={{ color: 'var(--muted)' }}>Código</th>
                        <th className="py-2 px-3 font-semibold" style={{ color: 'var(--muted)' }}>Red</th>
                        <th className="py-2 px-3 font-semibold" style={{ color: 'var(--muted)' }}>Beneficio</th>
                        <th className="py-2 px-3 font-semibold text-right" style={{ color: 'var(--muted)' }}>Canjes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {promociones.map((pr) => (
                        <tr key={pr.id} className="border-b last:border-b-0" style={{ borderColor: 'var(--line)' }}>
                          <td className="py-2 px-3 font-mono font-bold" style={{ color: 'var(--ink)' }}>
                            {pr.codigo}
                          </td>
                          <td className="py-2 px-3" style={{ color: 'var(--muted)' }}>
                            {pr.redSocial || 'General'}
                          </td>
                          <td className="py-2 px-3 font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {pr.tipoDescuento === 'porcentaje' ? `${pr.valor}%` : `$${pr.valor.toFixed(2)}`}
                          </td>
                          <td className="py-2 px-3 text-right font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
                            {pr.usosCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: NUEVO TRATO PIPELINE                                         */}
      {/* =================================================================== */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-100">
          <div
            className="w-full max-w-md rounded-xl border p-5 shadow-xl animate-in zoom-in-95 duration-100"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div className="flex items-center justify-between border-b pb-3 mb-4" style={{ borderColor: 'var(--line)' }}>
              <h3 className="text-base font-bold" style={{ color: 'var(--ink)' }}>
                Nuevo trato / Oportunidad comercial
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveLead} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                  Nombre del cliente *
                </label>
                <input
                  type="text"
                  value={contactoNombre}
                  onChange={(e) => setContactoNombre(e.target.value)}
                  placeholder="Ej.: Constructora Andrade"
                  className="w-full rounded-lg border px-3 py-1.5 text-xs focus:outline-hidden"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                  Teléfono
                </label>
                <input
                  type="text"
                  value={telefono}
                  onChange={(e) => setTelefono(e.target.value)}
                  placeholder="Ej.: 0987654321"
                  className="w-full rounded-lg border px-3 py-1.5 text-xs focus:outline-hidden"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                  Título del trato / Cotización *
                </label>
                <input
                  type="text"
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  placeholder="Ej.: 10 galones pintura + rodillos"
                  className="w-full rounded-lg border px-3 py-1.5 text-xs focus:outline-hidden"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                    Monto estimado ($ USD)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={monto}
                    onChange={(e) => setMonto(e.target.value)}
                    className="w-full rounded-lg border px-3 py-1.5 text-xs focus:outline-hidden"
                    style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                    Prioridad
                  </label>
                  <select
                    value={prioridad}
                    onChange={(e) => setPrioridad(e.target.value as Lead['prioridad'])}
                    className="w-full rounded-lg border px-3 py-1.5 text-xs focus:outline-hidden"
                    style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                  >
                    <option value="alta">Alta</option>
                    <option value="media">Media</option>
                    <option value="baja">Baja</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                  Etapa inicial
                </label>
                <select
                  value={etapa}
                  onChange={(e) => setEtapa(e.target.value as Lead['etapa'])}
                  className="w-full rounded-lg border px-3 py-1.5 text-xs focus:outline-hidden"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                >
                  {STAGES.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                  Notas adicionales / Dirección
                </label>
                <textarea
                  rows={2}
                  value={notas}
                  onChange={(e) => setNotas(e.target.value)}
                  placeholder="Detalles sobre productos solicitados o entrega..."
                  className="w-full rounded-lg border px-3 py-1.5 text-xs focus:outline-hidden"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t" style={{ borderColor: 'var(--line)' }}>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-lg border px-3.5 py-1.5 text-xs font-semibold"
                  style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white"
                  style={{ background: 'var(--accent)' }}
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Guardar trato</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: CREAR / EDITAR CÓDIGO PROMOCIONAL                            */}
      {/* =================================================================== */}
      {isPromoModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-100">
          <div
            className="w-full max-w-2xl rounded-xl border p-5 shadow-xl max-h-[92vh] flex flex-col animate-in zoom-in-95 duration-100"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div className="flex items-center justify-between border-b pb-3 mb-4 shrink-0" style={{ borderColor: 'var(--line)' }}>
              <h3 className="text-base font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                <Tag className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                <span>{editingPromo ? `Editar promoción ${editingPromo.codigo}` : 'Nuevo código promocional'}</span>
              </h3>
              <button onClick={() => setIsPromoModalOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSavePromo} className="space-y-4 overflow-y-auto pr-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                    Código promocional *
                  </label>
                  <input
                    type="text"
                    value={promoCodigo}
                    onChange={(e) => setPromoCodigo(e.target.value.toUpperCase())}
                    placeholder="Ej.: INSTA15, TIKTOK10"
                    className="w-full rounded-lg border px-3 py-2 text-xs font-mono font-bold uppercase focus:outline-hidden"
                    style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                    Red social de origen
                  </label>
                  <select
                    value={promoRedSocial}
                    onChange={(e) => setPromoRedSocial(e.target.value)}
                    className="w-full rounded-lg border px-3 py-2 text-xs font-semibold focus:outline-hidden cursor-pointer"
                    style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                  >
                    {REDES_SOCIALES.map((red) => (
                      <option key={red} value={red}>
                        {red}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                  Descripción de la campaña
                </label>
                <input
                  type="text"
                  value={promoDescripcion}
                  onChange={(e) => setPromoDescripcion(e.target.value)}
                  placeholder="Ej.: Promoción Reels fin de semana en herramientas"
                  className="w-full rounded-lg border px-3 py-2 text-xs focus:outline-hidden"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                />
              </div>

              {/* Tipo de descuento y valor */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                    Tipo de descuento *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPromoTipo('porcentaje')}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 px-3 text-xs font-bold cursor-pointer transition-colors ${
                        promoTipo === 'porcentaje' ? 'ring-1 ring-emerald-500 border-emerald-500' : ''
                      }`}
                      style={{
                        background: promoTipo === 'porcentaje' ? 'var(--ok-bg)' : 'var(--bg)',
                        borderColor: promoTipo === 'porcentaje' ? 'var(--accent)' : 'var(--line)',
                        color: promoTipo === 'porcentaje' ? 'var(--accent)' : 'var(--ink)',
                      }}
                    >
                      <Percent className="h-3.5 w-3.5" />
                      <span>Porcentaje (%)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPromoTipo('dolares')}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 px-3 text-xs font-bold cursor-pointer transition-colors ${
                        promoTipo === 'dolares' ? 'ring-1 ring-emerald-500 border-emerald-500' : ''
                      }`}
                      style={{
                        background: promoTipo === 'dolares' ? 'var(--ok-bg)' : 'var(--bg)',
                        borderColor: promoTipo === 'dolares' ? 'var(--accent)' : 'var(--line)',
                        color: promoTipo === 'dolares' ? 'var(--accent)' : 'var(--ink)',
                      }}
                    >
                      <DollarSign className="h-3.5 w-3.5" />
                      <span>En dólares ($ USD)</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                    {promoTipo === 'porcentaje' ? 'Descuento (%)' : 'Descuento ($ USD)'} *
                  </label>
                  <input
                    type="number"
                    step={promoTipo === 'porcentaje' ? '1' : '0.01'}
                    min="0.01"
                    max={promoTipo === 'porcentaje' ? '100' : undefined}
                    value={promoValor}
                    onChange={(e) => setPromoValor(e.target.value)}
                    className="w-full rounded-lg border px-3 py-2 text-xs font-bold tabular-nums focus:outline-hidden"
                    style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                    required
                  />
                </div>
              </div>

              {/* Selección de productos que aplican */}
              <div className="rounded-xl border p-3.5 space-y-3" style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold block" style={{ color: 'var(--ink)' }}>
                      Productos que aplican a este código
                    </span>
                    <span className="text-[11px]" style={{ color: 'var(--muted)' }}>
                      Elige si aplica a todo el catálogo o solo a productos específicos de la promoción.
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPromoAplicaATodos(true)}
                    className={`rounded-lg border p-2.5 text-left text-xs font-bold cursor-pointer transition-colors ${
                      promoAplicaATodos ? 'ring-1 ring-emerald-500 border-emerald-500' : ''
                    }`}
                    style={{
                      background: promoAplicaATodos ? 'var(--ok-bg)' : 'var(--surface)',
                      borderColor: promoAplicaATodos ? 'var(--accent)' : 'var(--line)',
                      color: promoAplicaATodos ? 'var(--accent)' : 'var(--ink)',
                    }}
                  >
                    Todos los productos ({productos.length})
                  </button>

                  <button
                    type="button"
                    onClick={() => setPromoAplicaATodos(false)}
                    className={`rounded-lg border p-2.5 text-left text-xs font-bold cursor-pointer transition-colors ${
                      !promoAplicaATodos ? 'ring-1 ring-emerald-500 border-emerald-500' : ''
                    }`}
                    style={{
                      background: !promoAplicaATodos ? 'var(--ok-bg)' : 'var(--surface)',
                      borderColor: !promoAplicaATodos ? 'var(--accent)' : 'var(--line)',
                      color: !promoAplicaATodos ? 'var(--accent)' : 'var(--ink)',
                    }}
                  >
                    Productos seleccionados ({promoSkus.length})
                  </button>
                </div>

                {!promoAplicaATodos && (
                  <div className="space-y-2 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 min-w-[180px]">
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                        <input
                          type="text"
                          value={promoProdSearch}
                          onChange={(e) => setPromoProdSearch(e.target.value)}
                          placeholder="Filtrar productos por código o nombre..."
                          className="w-full rounded-lg border pl-8 pr-2.5 py-1.5 text-xs focus:outline-hidden"
                          style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                        />
                      </div>

                      <select
                        value={promoProdCatFilter}
                        onChange={(e) => setPromoProdCatFilter(e.target.value)}
                        className="rounded-lg border px-2.5 py-1.5 text-xs focus:outline-hidden"
                        style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                      >
                        {promoCategories.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat === 'todas' ? 'Todas las categorías' : cat}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => setPromoSkus(filteredModalProducts.map((p) => p.sku))}
                        className="text-[11px] font-bold px-2 py-1 rounded border hover:opacity-80 cursor-pointer whitespace-nowrap shrink-0"
                        style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--accent)' }}
                      >
                        Marcar visibles
                      </button>

                      {promoSkus.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setPromoSkus([])}
                          className="text-[11px] font-bold px-2 py-1 rounded border hover:opacity-80 cursor-pointer whitespace-nowrap shrink-0"
                          style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--bad)' }}
                        >
                          Limpiar
                        </button>
                      )}
                    </div>

                    <div
                      className="max-h-48 overflow-y-auto rounded-lg border divide-y"
                      style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
                    >
                      {filteredModalProducts.length === 0 ? (
                        <div className="p-4 text-center text-xs" style={{ color: 'var(--muted)' }}>
                          No hay productos que coincidan con la búsqueda.
                        </div>
                      ) : (
                        filteredModalProducts.map((prod) => {
                          const checked = promoSkus.includes(prod.sku);
                          return (
                            <label
                              key={prod.id}
                              className="flex items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => togglePromoSku(prod.sku)}
                                  className="h-4 w-4 rounded accent-emerald-600 shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="font-semibold truncate" style={{ color: 'var(--ink)' }}>
                                    <span className="font-mono text-emerald-700 dark:text-emerald-400 mr-1.5">
                                      [{prod.sku}]
                                    </span>
                                    {prod.nombre}
                                  </div>
                                  <div className="text-[10.5px]" style={{ color: 'var(--muted)' }}>
                                    {prod.categoria || 'General'} · Stock: {prod.stock}
                                  </div>
                                </div>
                              </div>
                              <span className="font-bold tabular-nums shrink-0" style={{ color: 'var(--ink)' }}>
                                ${prod.precio.toFixed(2)}
                              </span>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer" style={{ color: 'var(--ink)' }}>
                <input
                  type="checkbox"
                  checked={promoActiva}
                  onChange={(e) => setPromoActiva(e.target.checked)}
                  className="h-4 w-4 rounded accent-emerald-600"
                />
                <span>Código promocional activo y disponible para aplicar en ventas</span>
              </label>

              {promoFormError && (
                <p className="text-xs font-semibold" style={{ color: 'var(--bad)' }}>
                  {promoFormError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t" style={{ borderColor: 'var(--line)' }}>
                <button
                  type="button"
                  onClick={() => setIsPromoModalOpen(false)}
                  className="rounded-lg border px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold text-white shadow-xs cursor-pointer"
                  style={{ background: 'var(--accent)' }}
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{editingPromo ? 'Guardar cambios' : 'Crear promoción'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL CONFIRMAR ELIMINACIÓN DE PROMOCIÓN                             */}
      {/* =================================================================== */}
      {promoToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div
            className="w-full max-w-sm rounded-xl border p-5 shadow-xl"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <h4 className="text-base font-bold mb-2" style={{ color: 'var(--ink)' }}>
              ¿Eliminar código {promoToDelete.codigo}?
            </h4>
            <p className="text-xs mb-4 leading-relaxed" style={{ color: 'var(--muted)' }}>
              Los clientes ya no podrán aplicar este código de descuento al registrar ventas.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPromoToDelete(null)}
                className="rounded-lg border px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeletePromocion?.(promoToDelete.id);
                  setPromoToDelete(null);
                }}
                className="rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                style={{ background: 'var(--bad)' }}
              >
                Sí, eliminar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: REGISTRAR COBRO / ABONO Y RECORDATORIO                       */}
      {/* =================================================================== */}
      {paymentLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs">
          <div
            className="w-full max-w-md rounded-xl border p-5 shadow-xl space-y-4 animate-in zoom-in-95 duration-100"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--line)' }}>
              <h4 className="text-base font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                <Wallet className="h-4 w-4 text-amber-600" />
                <span>Cobro y recordatorio · {paymentLead.contactoNombre}</span>
              </h4>
              <button type="button" onClick={() => setPaymentLead(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-lg border p-3 text-xs space-y-1 tabular-nums" style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}>
              <div className="flex justify-between">
                <span style={{ color: 'var(--muted)' }}>Total de la venta:</span>
                <strong style={{ color: 'var(--ink)' }}>${paymentLead.monto.toFixed(2)} USD</strong>
              </div>
              <div className="flex justify-between">
                <span style={{ color: 'var(--muted)' }}>Abonado hasta ahora:</span>
                <strong className="text-emerald-600 dark:text-emerald-400">${(paymentLead.montoAbonado ?? 0).toFixed(2)} USD</strong>
              </div>
              <div className="flex justify-between pt-1 border-t" style={{ borderColor: 'var(--line)' }}>
                <span className="font-bold text-rose-600 dark:text-rose-400">Saldo pendiente actual:</span>
                <strong className="text-rose-600 dark:text-rose-400">
                  ${(paymentLead.saldoPendiente ?? Math.max(0, paymentLead.monto - (paymentLead.montoAbonado ?? 0))).toFixed(2)} USD
                </strong>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                  Nuevo pago / abono adicional recibido ($ USD)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={paymentAbonoExtra}
                  onChange={(e) => setPaymentAbonoExtra(e.target.value)}
                  className="w-full rounded-lg border px-3 py-1.5 text-xs font-bold tabular-nums focus:outline-hidden"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1 flex items-center gap-1" style={{ color: 'var(--ink)' }}>
                  <Bell className="h-3.5 w-3.5 text-amber-600" />
                  <span>Fecha de recordatorio de cobro</span>
                </label>
                <input
                  type="date"
                  value={paymentRecDate}
                  onChange={(e) => setPaymentRecDate(e.target.value)}
                  className="w-full rounded-lg border px-3 py-1.5 text-xs font-semibold focus:outline-hidden"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                  Nota del recordatorio
                </label>
                <input
                  type="text"
                  value={paymentRecNote}
                  onChange={(e) => setPaymentRecNote(e.target.value)}
                  placeholder="Ej.: Cobrar transferencia antes del despacho"
                  className="w-full rounded-lg border px-3 py-1.5 text-xs focus:outline-hidden"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                />
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--line)' }}>
              <button
                type="button"
                onClick={() => setPaymentLead(null)}
                className="rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const extra = Math.max(0, parseFloat(paymentAbonoExtra) || 0);
                  const nuevoTotal = (paymentLead.montoAbonado ?? 0) + extra;
                  onRegistrarPago?.({
                    leadId: paymentLead.id,
                    pedidoId: paymentLead.pedidoId,
                    nuevoAbonoTotal: nuevoTotal,
                    marcarCompleto: nuevoTotal >= paymentLead.monto - 0.009,
                    recordatorioFecha: paymentRecDate,
                    recordatorioNota: paymentRecNote.trim(),
                  });
                  setPipelineFeedback(`Pago / recordatorio actualizado para ${paymentLead.contactoNombre}.`);
                  setPaymentLead(null);
                }}
                className="rounded-lg border px-3 py-1.5 text-xs font-bold cursor-pointer"
                style={{ background: 'var(--warn-bg)', borderColor: 'var(--warn)', color: 'var(--warn)' }}
              >
                Guardar abono / recordatorio
              </button>
              <button
                type="button"
                onClick={() => {
                  onRegistrarPago?.({
                    leadId: paymentLead.id,
                    pedidoId: paymentLead.pedidoId,
                    marcarCompleto: true,
                  });
                  setPipelineFeedback(`${paymentLead.contactoNombre} marcado como Pago completo.`);
                  setPaymentLead(null);
                }}
                className="rounded-lg px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                style={{ background: 'var(--accent)' }}
              >
                Marcar pago completo
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
