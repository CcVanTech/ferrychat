import React, { useState, useMemo } from 'react';
import {
  Users,
  Search,
  Plus,
  Phone,
  Mail,
  MapPin,
  MessageSquare,
  Truck,
  Edit2,
  Trash2,
  X,
  Save,
  FlaskConical,
  Star,
  IdCard,
  ShoppingBag,
  History,
  CheckCircle2,
  Clock,
  Wallet,
  Bell,
  Package,
  Tag,
  Calendar,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Archive,
} from 'lucide-react';
import {
  Contacto,
  ClasificacionCliente,
  DireccionContacto,
  OpcionLaboratorio,
  PedidoEnvio,
  Lead,
} from '@/types';
import { getContactDirecciones } from '@/lib/constants';
import { isOrderUnpaid } from '@/lib/storage';

interface ContactosViewProps {
  contactos: Contacto[];
  pedidos?: PedidoEnvio[];
  leads?: Lead[];
  opcionesLab: OpcionLaboratorio[];
  onAddContacto: (c: Omit<Contacto, 'id'>) => void;
  onUpdateContacto: (c: Contacto) => void;
  onDeleteContacto: (id: string) => void;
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
  onNavigateToBandeja: (contactId?: string) => void;
  onNavigateToEnvios: (clientName?: string) => void;
}

type ContactosSubTab = 'directorio' | 'historial' | 'historico';

const cleanPhoneStr = (tel?: string) => (tel || '').replace(/\D/g, '');
const getClientKey = (nombre: string, tel?: string) => {
  const digits = cleanPhoneStr(tel);
  return digits ? `tel:${digits}` : `nom:${nombre.trim().toLowerCase()}`;
};

const toLocalIsoDate = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const normalizeDateKey = (raw?: string) => {
  if (!raw) return '';
  const match = raw.trim().match(/^\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : '';
};

const formatSpanishDayLabel = (isoDate: string) => {
  if (!isoDate) return 'Sin fecha registrada';
  const parsed = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  const formatted = parsed.toLocaleDateString('es-EC', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
};

const formatSpanishMonthLabel = (isoMonth: string) => {
  if (!isoMonth || !/^\d{4}-\d{2}$/.test(isoMonth)) return 'Sin fecha registrada';
  const parsed = new Date(`${isoMonth}-15T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoMonth;
  const formatted = parsed.toLocaleDateString('es-EC', {
    month: 'long',
    year: 'numeric',
  });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
};

export const ContactosView: React.FC<ContactosViewProps> = ({
  contactos,
  pedidos = [],
  leads = [],
  opcionesLab,
  onAddContacto,
  onUpdateContacto,
  onDeleteContacto,
  onRegistrarPago,
  onEnviarRecordatorioCobro,
  onNavigateToBandeja,
  onNavigateToEnvios,
}) => {
  const [subTab, setSubTab] = useState<ContactosSubTab>('directorio');
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingContacto, setEditingContacto] = useState<Contacto | null>(null);

  // Historial de compra states (defaults to today's day history; older records stay archived)
  const [histSearch, setHistSearch] = useState('');
  const [histEnvioFilter, setHistEnvioFilter] = useState<'todos' | 'por_enviar' | 'enviados'>('todos');
  const [histPagoFilter, setHistPagoFilter] = useState<'todos' | 'completo' | 'abono'>('todos');
  const [histDateFrom, setHistDateFrom] = useState(() => toLocalIsoDate(new Date()));
  const [histDateTo, setHistDateTo] = useState(() => toLocalIsoDate(new Date()));
  const [histGroupMode, setHistGroupMode] = useState<'dia' | 'mes' | 'lista'>('dia');
  const [histDateField, setHistDateField] = useState<'compra' | 'envio'>('compra');
  const [collapsedDateGroups, setCollapsedDateGroups] = useState<Record<string, boolean>>({});
  const [histFeedback, setHistFeedback] = useState<string | null>(null);

  // Histórico de ventas states
  const [historicSearch, setHistoricSearch] = useState('');
  const [selectedHistoricClientKey, setSelectedHistoricClientKey] = useState<string>('');

  // Form states
  const [cedula, setCedula] = useState('');
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [email, setEmail] = useState('');
  const [clasificacion, setClasificacion] = useState<ClasificacionCliente>(opcionesLab[0]?.key || 'general');

  // Multi-address states inside modal
  const [direcciones, setDirecciones] = useState<DireccionContacto[]>([]);
  const [showDirForm, setShowDirForm] = useState(false);
  const [editingDirId, setEditingDirId] = useState<string | null>(null);

  // Active address sub-form fields
  const [dirEtiqueta, setDirEtiqueta] = useState('Casa');
  const [dirCp, setDirCp] = useState('');
  const [dirNum, setDirNum] = useState('');
  const [dirCs, setDirCs] = useState('');
  const [dirSec, setDirSec] = useState('');
  const [dirCi, setDirCi] = useState('Quito');
  const [dirPr, setDirPr] = useState('Pichincha');
  const [dirRef, setDirRef] = useState('');
  const [dirEsPrincipal, setDirEsPrincipal] = useState(false);

  const findContact = (nombre: string, tel?: string) => {
    const digits = cleanPhoneStr(tel);
    const normName = nombre.trim().toLowerCase();
    return contactos.find((c) => {
      const cDigits = cleanPhoneStr(c.telefono);
      if (digits && cDigits && digits === cDigits) return true;
      return c.nombre.trim().toLowerCase() === normName;
    });
  };

  // Unified purchase/sales records combining PedidoEnvio + matching Lead/Contacto
  const purchaseRecords = useMemo(() => {
    const records = [...pedidos]
      .sort((a, b) => {
        const fa = a.fecha || '';
        const fb = b.fecha || '';
        if (fa !== fb) return fb.localeCompare(fa);
        return b.id - a.id;
      })
      .map((p) => {
        const contacto = findContact(p.d.n, p.d.t);
        const linkedLead = leads.find(
          (l) =>
            l.pedidoId === p.id ||
            (l.etapa === 'ganado' && l.notas && l.notas.includes(`#${p.id}`))
        );
        const items = p.items || [];
        const total =
          p.total ??
          items.reduce((sum, it) => sum + Number(it.cant || 0) * Number(it.precio || 0), 0);
        const unpaid = isOrderUnpaid(p);
        const abonado =
          !unpaid
            ? total
            : Math.min(total, Math.max(0, Number(p.montoAbonado ?? 0)));
        const saldo = !unpaid ? 0 : Math.max(0, Number(p.saldoPendiente ?? total - abonado));
        const enviado = Boolean(
          p.imp || p.estado === 'en_camino' || p.estado === 'entregado'
        );

        return {
          key: `ped-${p.id}`,
          pedidoId: p.id as number | undefined,
          leadId: linkedLead?.id,
          clientKey: getClientKey(contacto?.nombre || p.d.n, contacto?.telefono || p.d.t),
          clienteNombre: contacto?.nombre || p.d.n,
          clienteCedula: contacto?.cedula || '',
          clienteTelefono: p.d.t || contacto?.telefono || '',
          ciudad: p.d.ci || contacto?.ciudad || '',
          fecha: p.fecha || p.fechaEnvio || '',
          fechaEnvio: p.fechaEnvio,
          estadoEnvioRaw: p.estado || (p.imp ? 'en_camino' : 'pendiente'),
          enviado,
          unpaid,
          estadoPago: (p.estadoPago || (unpaid ? 'abono' : 'completo')) as 'completo' | 'abono' | 'pendiente',
          total,
          abonado,
          saldo,
          recordatorioCobroFecha: p.recordatorioCobroFecha,
          recordatorioCobroNota: p.recordatorioCobroNota,
          recordatorioEnviado: p.recordatorioEnviado,
          promoCodigo: linkedLead?.promoCodigo,
          items,
          tituloFallback: linkedLead?.titulo || `Pedido #${p.id}`,
        };
      });

    // Include any standalone won leads that do not match an existing PedidoEnvio
    const existingIds = new Set(pedidos.map((p) => p.id));
    leads
      .filter((l) => {
        if (l.etapa !== 'ganado') return false;
        if (l.pedidoId && existingIds.has(l.pedidoId)) return false;
        if (l.notas && pedidos.some((p) => l.notas!.includes(`#${p.id}`))) return false;
        return true;
      })
      .forEach((l) => {
        const contacto = findContact(l.contactoNombre, l.telefono);
        const total = l.monto || 0;
        const unpaid = l.estadoPago === 'abono' || l.estadoPago === 'pendiente' || (l.saldoPendiente ?? 0) > 0.01;
        const abonado = !unpaid ? total : Math.min(total, Math.max(0, Number(l.montoAbonado ?? 0)));
        const saldo = !unpaid ? 0 : Math.max(0, Number(l.saldoPendiente ?? total - abonado));
        records.push({
          key: `lead-${l.id}`,
          pedidoId: l.pedidoId,
          leadId: l.id,
          clientKey: getClientKey(contacto?.nombre || l.contactoNombre, contacto?.telefono || l.telefono),
          clienteNombre: contacto?.nombre || l.contactoNombre,
          clienteCedula: contacto?.cedula || '',
          clienteTelefono: l.telefono || contacto?.telefono || '',
          ciudad: contacto?.ciudad || '',
          fecha: l.fecha || '',
          fechaEnvio: undefined,
          estadoEnvioRaw: 'entregado',
          enviado: true,
          unpaid,
          estadoPago: (l.estadoPago || (unpaid ? 'abono' : 'completo')) as 'completo' | 'abono' | 'pendiente',
          total,
          abonado,
          saldo,
          recordatorioCobroFecha: l.recordatorioCobroFecha,
          recordatorioCobroNota: l.recordatorioCobroNota,
          recordatorioEnviado: l.recordatorioEnviado,
          promoCodigo: l.promoCodigo,
          items: [],
          tituloFallback: l.titulo,
        });
      });

    return records.sort((a, b) => {
      const fa = a.fecha || '';
      const fb = b.fecha || '';
      if (fa !== fb) return fb.localeCompare(fa);
      return (b.pedidoId ?? 0) - (a.pedidoId ?? 0);
    });
  }, [pedidos, leads, contactos]);

  const getRecordDateKey = (r: (typeof purchaseRecords)[number]) => {
    const raw = histDateField === 'envio' ? (r.fechaEnvio || r.fecha) : r.fecha;
    return normalizeDateKey(raw);
  };

  // Records matching the active date range (used for summary cards + filtered list)
  const dateScopedPurchases = useMemo(() => {
    return purchaseRecords.filter((r) => {
      const dKey = getRecordDateKey(r);
      if (histDateFrom && (!dKey || dKey < histDateFrom)) return false;
      if (histDateTo && (!dKey || dKey > histDateTo)) return false;
      return true;
    });
  }, [purchaseRecords, histDateFrom, histDateTo, histDateField]);

  // Historial de compra filtered list & counters
  const totalPorEnviar = dateScopedPurchases.filter((r) => !r.enviado).length;
  const totalEnviados = dateScopedPurchases.filter((r) => r.enviado).length;
  const totalPagoCompleto = dateScopedPurchases.filter((r) => !r.unpaid).length;
  const totalSoloAbono = dateScopedPurchases.filter((r) => r.unpaid).length;
  const totalSaldoPendiente = dateScopedPurchases
    .filter((r) => r.unpaid)
    .reduce((sum, r) => sum + r.saldo, 0);
  const totalMontoPeriodo = dateScopedPurchases.reduce((sum, r) => sum + r.total, 0);
  const archivedOutsideRangeCount = Math.max(0, purchaseRecords.length - dateScopedPurchases.length);

  const filteredPurchases = useMemo(() => {
    const filtered = dateScopedPurchases.filter((r) => {
      const q = histSearch.trim().toLowerCase();
      const matchQ =
        !q ||
        r.clienteNombre.toLowerCase().includes(q) ||
        r.clienteCedula.toLowerCase().includes(q) ||
        r.clienteTelefono.toLowerCase().includes(q) ||
        (r.pedidoId && String(r.pedidoId).includes(q)) ||
        r.tituloFallback.toLowerCase().includes(q) ||
        r.items.some(
          (it) => it.nombre.toLowerCase().includes(q) || it.sku.toLowerCase().includes(q)
        );
      const matchEnvio =
        histEnvioFilter === 'todos' ||
        (histEnvioFilter === 'por_enviar' && !r.enviado) ||
        (histEnvioFilter === 'enviados' && r.enviado);
      const matchPago =
        histPagoFilter === 'todos' ||
        (histPagoFilter === 'completo' && !r.unpaid) ||
        (histPagoFilter === 'abono' && r.unpaid);
      return matchQ && matchEnvio && matchPago;
    });

    if (histDateField === 'envio') {
      return [...filtered].sort((a, b) => {
        const da = getRecordDateKey(a);
        const db = getRecordDateKey(b);
        if (da !== db) return db.localeCompare(da);
        return (b.pedidoId ?? 0) - (a.pedidoId ?? 0);
      });
    }
    return filtered;
  }, [dateScopedPurchases, histSearch, histEnvioFilter, histPagoFilter, histDateField]);

  const archiveSearchMatches = useMemo(() => {
    const q = histSearch.trim().toLowerCase();
    if (!q || archivedOutsideRangeCount === 0) return 0;
    const scopedKeys = new Set(dateScopedPurchases.map((r) => r.key));
    return purchaseRecords.filter((r) => {
      if (scopedKeys.has(r.key)) return false;
      return (
        r.clienteNombre.toLowerCase().includes(q) ||
        r.clienteCedula.toLowerCase().includes(q) ||
        r.clienteTelefono.toLowerCase().includes(q) ||
        (r.pedidoId && String(r.pedidoId).includes(q)) ||
        r.tituloFallback.toLowerCase().includes(q) ||
        r.items.some(
          (it) => it.nombre.toLowerCase().includes(q) || it.sku.toLowerCase().includes(q)
        )
      );
    }).length;
  }, [histSearch, archivedOutsideRangeCount, dateScopedPurchases, purchaseRecords]);

  // Separated groups by date (day or month)
  const groupedPurchases = useMemo(() => {
    if (histGroupMode === 'lista') {
      return [
        {
          groupKey: 'all',
          label: 'Pedidos del período',
          badge: null as string | null,
          records: filteredPurchases,
          totalMonto: filteredPurchases.reduce((s, r) => s + r.total, 0),
          porEnviar: filteredPurchases.filter((r) => !r.enviado).length,
          soloAbono: filteredPurchases.filter((r) => r.unpaid).length,
        },
      ];
    }

    const todayIso = toLocalIsoDate(new Date());
    const yesterdayDate = new Date();
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterdayIso = toLocalIsoDate(yesterdayDate);

    const map = new Map<string, (typeof filteredPurchases)>();
    filteredPurchases.forEach((r) => {
      const fullDate = getRecordDateKey(r);
      const key =
        histGroupMode === 'mes'
          ? (fullDate ? fullDate.slice(0, 7) : 'sin-fecha')
          : (fullDate || 'sin-fecha');
      const arr = map.get(key) || [];
      arr.push(r);
      map.set(key, arr);
    });

    return Array.from(map.entries())
      .sort(([ka], [kb]) => {
        if (ka === 'sin-fecha') return 1;
        if (kb === 'sin-fecha') return -1;
        return kb.localeCompare(ka);
      })
      .map(([groupKey, recs]) => {
        let label = 'Sin fecha registrada';
        let badge: string | null = null;
        if (groupKey !== 'sin-fecha') {
          if (histGroupMode === 'mes') {
            label = formatSpanishMonthLabel(groupKey);
          } else {
            label = formatSpanishDayLabel(groupKey);
            if (groupKey === todayIso) badge = 'Hoy';
            else if (groupKey === yesterdayIso) badge = 'Ayer';
          }
        }
        return {
          groupKey,
          label,
          badge,
          records: recs,
          totalMonto: recs.reduce((s, r) => s + r.total, 0),
          porEnviar: recs.filter((r) => !r.enviado).length,
          soloAbono: recs.filter((r) => r.unpaid).length,
        };
      });
  }, [filteredPurchases, histGroupMode, histDateField]);

  const applyHistDatePreset = (preset: 'hoy' | 'ayer_hoy' | '7d' | 'mes' | 'archivo') => {
    const now = new Date();
    const todayStr = toLocalIsoDate(now);
    if (preset === 'archivo') {
      setHistDateFrom('');
      setHistDateTo('');
      return;
    }
    if (preset === 'hoy') {
      setHistDateFrom(todayStr);
      setHistDateTo(todayStr);
      return;
    }
    if (preset === 'ayer_hoy') {
      const yest = new Date(now);
      yest.setDate(yest.getDate() - 1);
      setHistDateFrom(toLocalIsoDate(yest));
      setHistDateTo(todayStr);
      return;
    }
    if (preset === '7d') {
      const start = new Date(now);
      start.setDate(start.getDate() - 6);
      setHistDateFrom(toLocalIsoDate(start));
      setHistDateTo(todayStr);
      return;
    }
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    setHistDateFrom(toLocalIsoDate(monthStart));
    setHistDateTo(todayStr);
  };

  // Histórico de ventas grouped by client
  const historicClients = useMemo(() => {
    const map = new Map<
      string,
      {
        clientKey: string;
        nombre: string;
        telefono: string;
        cedula: string;
        ordersCount: number;
        totalSpent: number;
        lastDate: string;
        pendingShipCount: number;
        unpaidCount: number;
        records: typeof purchaseRecords;
      }
    >();

    purchaseRecords.forEach((r) => {
      const existing = map.get(r.clientKey);
      if (existing) {
        existing.ordersCount += 1;
        existing.totalSpent += r.total;
        if (r.fecha > existing.lastDate) existing.lastDate = r.fecha;
        if (!r.enviado) existing.pendingShipCount += 1;
        if (r.unpaid) existing.unpaidCount += 1;
        existing.records.push(r);
      } else {
        map.set(r.clientKey, {
          clientKey: r.clientKey,
          nombre: r.clienteNombre,
          telefono: r.clienteTelefono,
          cedula: r.clienteCedula,
          ordersCount: 1,
          totalSpent: r.total,
          lastDate: r.fecha,
          pendingShipCount: r.enviado ? 0 : 1,
          unpaidCount: r.unpaid ? 1 : 0,
          records: [r],
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => b.totalSpent - a.totalSpent);
  }, [purchaseRecords]);

  const filteredHistoricClients = historicClients.filter((cl) => {
    const q = historicSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      cl.nombre.toLowerCase().includes(q) ||
      cl.telefono.toLowerCase().includes(q) ||
      cl.cedula.toLowerCase().includes(q)
    );
  });

  const effectiveHistoricClientKey = useMemo(() => {
    const q = historicSearch.trim();
    if (q) {
      if (
        selectedHistoricClientKey &&
        filteredHistoricClients.some((cl) => cl.clientKey === selectedHistoricClientKey)
      ) {
        return selectedHistoricClientKey;
      }
      return filteredHistoricClients[0]?.clientKey || '';
    }
    if (
      selectedHistoricClientKey &&
      (historicClients.some((cl) => cl.clientKey === selectedHistoricClientKey) ||
        contactos.some((c) => getClientKey(c.nombre, c.telefono) === selectedHistoricClientKey))
    ) {
      return selectedHistoricClientKey;
    }
    return filteredHistoricClients[0]?.clientKey || '';
  }, [historicSearch, selectedHistoricClientKey, filteredHistoricClients, historicClients, contactos]);

  const activeHistoricRecords = useMemo(() => {
    if (!effectiveHistoricClientKey) return [];
    return purchaseRecords.filter((r) => r.clientKey === effectiveHistoricClientKey);
  }, [purchaseRecords, effectiveHistoricClientKey]);

  const selectedHistoricClientInfo = !effectiveHistoricClientKey
    ? null
    : historicClients.find((cl) => cl.clientKey === effectiveHistoricClientKey) ||
      (() => {
        const matched = contactos.find(
          (c) => getClientKey(c.nombre, c.telefono) === effectiveHistoricClientKey
        );
        return matched
          ? {
              clientKey: effectiveHistoricClientKey,
              nombre: matched.nombre,
              telefono: matched.telefono,
              cedula: matched.cedula || '',
              ordersCount: 0,
              totalSpent: 0,
              lastDate: '',
              pendingShipCount: 0,
              unpaidCount: 0,
              records: [],
            }
          : null;
      })();

  const filtered = contactos.filter((c) => {
    const q = search.toLowerCase();
    return (
      !q ||
      (c.cedula && c.cedula.toLowerCase().includes(q)) ||
      c.nombre.toLowerCase().includes(q) ||
      c.telefono.includes(q) ||
      (c.ciudad && c.ciudad.toLowerCase().includes(q)) ||
      (c.direccion && c.direccion.toLowerCase().includes(q)) ||
      (c.direcciones && c.direcciones.some((d) => d.cp.toLowerCase().includes(q) || d.ci.toLowerCase().includes(q) || d.etiqueta.toLowerCase().includes(q)))
    );
  });

  const resetDirSubForm = () => {
    setEditingDirId(null);
    setDirEtiqueta('Casa');
    setDirCp('');
    setDirNum('');
    setDirCs('');
    setDirSec('');
    setDirCi('Quito');
    setDirPr('Pichincha');
    setDirRef('');
    setDirEsPrincipal(direcciones.length === 0);
    setShowDirForm(false);
  };

  const handleOpenCreate = () => {
    setEditingContacto(null);
    setCedula('');
    setNombre('');
    setTelefono('');
    setEmail('');
    setClasificacion(opcionesLab.find((o) => o.key === 'general')?.key || opcionesLab[0]?.key || 'general');
    // Start with default blank primary address
    setDirecciones([
      {
        id: `dir-temp-${Date.now()}`,
        etiqueta: 'Casa',
        cp: '',
        num: '',
        cs: '',
        sec: '',
        ci: 'Quito',
        pr: 'Pichincha',
        ref: '',
        esPrincipal: true,
      },
    ]);
    resetDirSubForm();
    setIsModalOpen(true);
  };

  const handleOpenEdit = (c: Contacto) => {
    setEditingContacto(c);
    setCedula(c.cedula || '');
    setNombre(c.nombre);
    setTelefono(c.telefono);
    setEmail(c.email || '');
    setClasificacion(c.clasificacion || 'general');

    const loadedDirs = getContactDirecciones(c);
    if (loadedDirs.length > 0) {
      setDirecciones(loadedDirs);
    } else {
      setDirecciones([
        {
          id: `dir-temp-${Date.now()}`,
          etiqueta: 'Casa',
          cp: c.direccion || '',
          ci: c.ciudad || 'Quito',
          pr: 'Pichincha',
          esPrincipal: true,
        },
      ]);
    }

    resetDirSubForm();
    setIsModalOpen(true);
  };

  const handleSaveSubAddress = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirCp.trim() || !dirCi.trim()) return;

    if (editingDirId) {
      // Update existing address
      setDirecciones((prev) =>
        prev.map((d) => {
          if (d.id === editingDirId) {
            return {
              ...d,
              etiqueta: dirEtiqueta.trim() || 'Dirección',
              cp: dirCp.trim(),
              num: dirNum.trim(),
              cs: dirCs.trim(),
              sec: dirSec.trim(),
              ci: dirCi.trim(),
              pr: dirPr.trim(),
              ref: dirRef.trim(),
              esPrincipal: dirEsPrincipal,
            };
          }
          return dirEsPrincipal ? { ...d, esPrincipal: false } : d;
        })
      );
    } else {
      // Add new address
      const newAddress: DireccionContacto = {
        id: `dir-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        etiqueta: dirEtiqueta.trim() || 'Dirección',
        cp: dirCp.trim(),
        num: dirNum.trim(),
        cs: dirCs.trim(),
        sec: dirSec.trim(),
        ci: dirCi.trim(),
        pr: dirPr.trim(),
        ref: dirRef.trim(),
        esPrincipal: dirEsPrincipal || direcciones.length === 0,
      };

      setDirecciones((prev) => {
        if (newAddress.esPrincipal) {
          return [...prev.map((d) => ({ ...d, esPrincipal: false })), newAddress];
        }
        return [...prev, newAddress];
      });
    }

    resetDirSubForm();
  };

  const handleEditSubAddress = (dir: DireccionContacto) => {
    setEditingDirId(dir.id);
    setDirEtiqueta(dir.etiqueta || 'Casa');
    setDirCp(dir.cp);
    setDirNum(dir.num || '');
    setDirCs(dir.cs || '');
    setDirSec(dir.sec || '');
    setDirCi(dir.ci || 'Quito');
    setDirPr(dir.pr || 'Pichincha');
    setDirRef(dir.ref || '');
    setDirEsPrincipal(Boolean(dir.esPrincipal));
    setShowDirForm(true);
  };

  const handleDeleteSubAddress = (id: string) => {
    setDirecciones((prev) => {
      const remaining = prev.filter((d) => d.id !== id);
      if (remaining.length > 0 && !remaining.some((d) => d.esPrincipal)) {
        remaining[0].esPrincipal = true;
      }
      return remaining;
    });
  };

  const handleSetPrincipalAddress = (id: string) => {
    setDirecciones((prev) =>
      prev.map((d) => ({
        ...d,
        esPrincipal: d.id === id,
      }))
    );
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim() || !telefono.trim()) return;

    // Determine principal address
    const validDirs = direcciones.filter((d) => d.cp.trim());
    const principalDir = validDirs.find((d) => d.esPrincipal) || validDirs[0];
    const mainCity = principalDir?.ci || 'Quito';
    const mainAddress = principalDir
      ? `${principalDir.cp}${principalDir.num ? ' ' + principalDir.num : ''}${principalDir.cs ? ' y ' + principalDir.cs : ''}`
      : '';

    if (editingContacto) {
      onUpdateContacto({
        ...editingContacto,
        cedula: cedula.trim(),
        nombre: nombre.trim(),
        telefono: telefono.trim(),
        email: email.trim(),
        ciudad: mainCity,
        direccion: mainAddress,
        direcciones: validDirs,
        clasificacion,
      });
    } else {
      onAddContacto({
        cedula: cedula.trim(),
        nombre: nombre.trim(),
        telefono: telefono.trim(),
        email: email.trim(),
        ciudad: mainCity,
        direccion: mainAddress,
        direcciones: validDirs,
        pedidosCount: 0,
        ultimoContacto: 'Hoy',
        clasificacion,
      });
    }

    setIsModalOpen(false);
  };

  return (
    <section className="max-w-7xl mx-auto py-5 px-4 sm:px-6 space-y-4">
      {/* Sub-navigation buttons underneath Contactos */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => setSubTab('directorio')}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer shadow-2xs ${
            subTab === 'directorio'
              ? 'text-white border-transparent shadow-sm'
              : 'hover:bg-black/5 dark:hover:bg-white/5'
          }`}
          style={{
            background: subTab === 'directorio' ? 'var(--accent)' : 'var(--surface)',
            borderColor: subTab === 'directorio' ? 'transparent' : 'var(--line)',
            color: subTab === 'directorio' ? '#ffffff' : 'var(--ink)',
          }}
        >
          <Users className={`h-4 w-4 ${subTab === 'directorio' ? 'text-white' : 'text-sky-600 dark:text-sky-400'}`} />
          <span>Directorio de clientes</span>
          <span
            className={`text-[11px] font-bold px-1.5 py-0.2 rounded-full tabular-nums ${
              subTab === 'directorio'
                ? 'bg-white/20 text-white'
                : 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100'
            }`}
          >
            {contactos.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('historial')}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer shadow-2xs ${
            subTab === 'historial'
              ? 'text-white border-transparent shadow-sm'
              : 'hover:bg-black/5 dark:hover:bg-white/5'
          }`}
          style={{
            background: subTab === 'historial' ? 'var(--accent)' : 'var(--surface)',
            borderColor: subTab === 'historial' ? 'transparent' : 'var(--line)',
            color: subTab === 'historial' ? '#ffffff' : 'var(--ink)',
          }}
        >
          <ShoppingBag className={`h-4 w-4 ${subTab === 'historial' ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'}`} />
          <span>Historial de compra</span>
          <span
            className={`text-[11px] font-bold px-1.5 py-0.2 rounded-full tabular-nums ${
              subTab === 'historial'
                ? 'bg-white/20 text-white'
                : 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100'
            }`}
          >
            {purchaseRecords.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('historico')}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer shadow-2xs ${
            subTab === 'historico'
              ? 'text-white border-transparent shadow-sm'
              : 'hover:bg-black/5 dark:hover:bg-white/5'
          }`}
          style={{
            background: subTab === 'historico' ? 'var(--accent)' : 'var(--surface)',
            borderColor: subTab === 'historico' ? 'transparent' : 'var(--line)',
            color: subTab === 'historico' ? '#ffffff' : 'var(--ink)',
          }}
        >
          <History className={`h-4 w-4 ${subTab === 'historico' ? 'text-white' : 'text-violet-600 dark:text-violet-400'}`} />
          <span>Histórico de ventas</span>
        </button>
      </div>

      {/* 1. DIRECTORIO DE CLIENTES */}
      {subTab === 'directorio' && (
      <div
        className="rounded-xl border p-4 sm:p-5 shadow-xs"
        style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
              <Users className="h-5 w-5" style={{ color: 'var(--accent)' }} />
              <span>Directorio de clientes y contactos</span>
            </h2>
            <p className="text-xs sm:text-sm" style={{ color: 'var(--muted)' }}>
              {contactos.length} contactos registrados en el directorio
            </p>
          </div>

          <button
            onClick={handleOpenCreate}
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs sm:text-sm font-semibold text-white shadow-xs hover:opacity-90 transition-opacity"
            style={{ background: 'var(--accent)' }}
          >
            <Plus className="h-4 w-4" />
            <span>Nuevo contacto</span>
          </button>
        </div>

        {/* Search */}
        <div className="relative max-w-md mb-4">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por cédula, nombre, teléfono o ciudad..."
            className="w-full rounded-lg border py-1.5 pl-9 pr-3 text-sm focus:outline-hidden"
            style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
          />
        </div>

        {/* Table */}
        <div className="overflow-x-auto md:overflow-visible rounded-lg border" style={{ borderColor: 'var(--line)' }}>
          <table className="w-full md:table-fixed border-collapse text-left text-sm">
            <thead>
              <tr className="border-b" style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}>
                <th className="py-2.5 px-2 font-semibold text-xs md:w-[108px] lg:w-[116px]" style={{ color: 'var(--muted)' }}>
                  Nº Cédula
                </th>
                <th className="py-2.5 px-2 font-semibold text-xs" style={{ color: 'var(--muted)' }}>
                  Nombre completo
                </th>
                <th className="py-2.5 px-2 font-semibold text-xs md:w-[104px] lg:w-[112px]" style={{ color: 'var(--muted)' }}>
                  Teléfono
                </th>
                <th className="py-2.5 px-2 font-semibold text-xs" style={{ color: 'var(--muted)' }}>
                  Ubicación
                </th>
                <th className="py-2.5 px-2 font-semibold text-xs" style={{ color: 'var(--muted)' }}>
                  Laboratorio
                </th>
                <th className="py-2.5 px-2 font-semibold text-xs text-center md:w-[94px] lg:w-[104px]" style={{ color: 'var(--muted)' }}>
                  Pedidos
                </th>
                <th className="py-2.5 px-2 font-semibold text-xs text-right md:w-[150px] lg:w-[158px]" style={{ color: 'var(--muted)' }}>
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--line)' }}>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-sm" style={{ color: 'var(--muted)' }}>
                    No se encontraron contactos.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const arq = opcionesLab.find((cl) => cl.key === c.clasificacion);
                  const contactDirs = getContactDirecciones(c);
                  const primaryDir = contactDirs.find((d) => d.esPrincipal) || contactDirs[0];
                  return (
                  <tr key={c.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors">
                    <td className="py-2.5 px-2">
                      <span
                        className="text-[11px] font-mono font-semibold flex items-center gap-1 tabular-nums truncate"
                        style={{ color: c.cedula ? 'var(--ink)' : 'var(--muted)' }}
                        title={c.cedula || 'Sin cédula'}
                      >
                        <IdCard className="h-3 w-3 text-slate-400 shrink-0 hidden lg:inline" />
                        <span className="truncate">{c.cedula || 'Sin cédula'}</span>
                      </span>
                    </td>

                    <td className="py-2.5 px-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className="hidden lg:flex h-7 w-7 items-center justify-center rounded-full font-bold text-[11px] text-white shrink-0"
                          style={{ background: 'var(--accent)' }}
                        >
                          {c.nombre.charAt(0)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <span className="font-semibold text-xs sm:text-[13px] block truncate" style={{ color: 'var(--ink)' }} title={c.nombre}>
                            {c.nombre}
                          </span>
                          {c.email && (
                            <span className="text-[11px] flex items-center gap-1 min-w-0" style={{ color: 'var(--muted)' }} title={c.email}>
                              <Mail className="h-2.5 w-2.5 shrink-0" />
                              <span className="truncate">{c.email}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="py-2.5 px-2">
                      <span className="text-[11px] font-mono font-medium flex items-center gap-1 tabular-nums truncate" style={{ color: 'var(--ink)' }}>
                        <Phone className="h-3 w-3 text-emerald-600 shrink-0" />
                        <span className="truncate">{c.telefono}</span>
                      </span>
                    </td>

                    <td className="py-2.5 px-2">
                      <div className="min-w-0">
                        <span className="text-xs font-medium block truncate" style={{ color: 'var(--ink)' }}>
                          {primaryDir ? primaryDir.ci : (c.ciudad || 'Ecuador')}
                        </span>
                        <span
                          className="text-[11px] truncate block w-full"
                          style={{ color: 'var(--muted)' }}
                          title={
                            primaryDir
                              ? `${primaryDir.cp}${primaryDir.num ? ' ' + primaryDir.num : ''}${primaryDir.cs ? ' y ' + primaryDir.cs : ''}`
                              : (c.direccion || 'Sin dirección')
                          }
                        >
                          {primaryDir
                            ? `${primaryDir.cp}${primaryDir.num ? ' ' + primaryDir.num : ''}${primaryDir.cs ? ' y ' + primaryDir.cs : ''}`
                            : (c.direccion || 'Sin dirección')}
                        </span>
                        {contactDirs.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(c)}
                            className="inline-flex items-center gap-1 mt-0.5 text-[10px] font-extrabold px-1.5 py-0.2 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 hover:bg-emerald-100 transition-colors max-w-full"
                            title={`${contactDirs.length} direcciones registradas`}
                          >
                            <MapPin className="h-2.5 w-2.5 shrink-0" />
                            <span className="truncate">{contactDirs.length} dir.</span>
                          </button>
                        )}
                      </div>
                    </td>

                    <td className="py-2.5 px-2">
                      <div className="flex items-center gap-1 min-w-0">
                        <FlaskConical className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0 hidden lg:block" />
                        <select
                          value={c.clasificacion || 'general'}
                          onChange={(e) => {
                            onUpdateContacto({
                              ...c,
                              clasificacion: e.target.value as ClasificacionCliente,
                            });
                          }}
                          className="w-full min-w-0 truncate rounded-md px-1.5 py-1 text-[11px] font-bold border cursor-pointer focus:outline-hidden shadow-2xs"
                          style={{
                            background: arq && arq.key !== 'general' ? 'var(--surface)' : 'var(--bg)',
                            borderColor: 'var(--line)',
                            color: 'var(--ink)',
                          }}
                          title={arq?.label || 'Clasificar cliente en el Laboratorio'}
                        >
                          {opcionesLab.map((cl) => (
                            <option key={cl.key} value={cl.key}>
                              {cl.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>

                    <td className="py-2.5 px-2 text-center">
                      {(() => {
                        const cKey = getClientKey(c.nombre, c.telefono);
                        const cOrders = purchaseRecords.filter((r) => r.clientKey === cKey);
                        const pendingShip = cOrders.filter((r) => !r.enviado).length;
                        const unpaidCnt = cOrders.filter((r) => r.unpaid).length;
                        const totalCount = Math.max(c.pedidosCount, cOrders.length);
                        return (
                          <div className="inline-flex flex-col items-center gap-0.5 leading-tight">
                            <span className="tag t-ok font-bold whitespace-nowrap text-[10.5px]">
                              {totalCount} {totalCount === 1 ? 'pedido' : 'pedidos'}
                            </span>
                            {pendingShip > 0 && (
                              <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 whitespace-nowrap">
                                {pendingShip} por enviar
                              </span>
                            )}
                            {unpaidCnt > 0 && (
                              <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                                {unpaidCnt} abono
                              </span>
                            )}
                          </div>
                        );
                      })()}
                    </td>

                    <td className="py-2.5 px-1.5 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedHistoricClientKey(getClientKey(c.nombre, c.telefono));
                            setSubTab('historico');
                          }}
                          title="Ver histórico de ventas de este cliente"
                          className="rounded-md border p-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-violet-700 dark:text-violet-300 cursor-pointer"
                          style={{ borderColor: 'var(--line)' }}
                        >
                          <History className="h-3.5 w-3.5" />
                        </button>

                        <button
                          onClick={() => onNavigateToBandeja(c.id)}
                          title="Enviar mensaje por WhatsApp"
                          className="rounded-md border p-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-emerald-600 cursor-pointer"
                          style={{ borderColor: 'var(--line)' }}
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                        </button>

                        <button
                          onClick={() => onNavigateToEnvios(c.nombre)}
                          title="Crear etiqueta de envío"
                          className="rounded-md border p-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-amber-600 cursor-pointer"
                          style={{ borderColor: 'var(--line)' }}
                        >
                          <Truck className="h-3.5 w-3.5" />
                        </button>

                        <button
                          onClick={() => handleOpenEdit(c)}
                          title="Editar contacto y direcciones"
                          className="rounded-md border p-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                          style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>

                        <button
                          onClick={() => onDeleteContacto(c.id)}
                          title="Eliminar contacto"
                          className="rounded-md border p-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-rose-500 cursor-pointer"
                          style={{ borderColor: 'var(--line)' }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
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

      {/* 2. HISTORIAL DE COMPRA (Resumen compacto del día + archivo histórico por fechas) */}
      {subTab === 'historial' && (() => {
        const todayStr = toLocalIsoDate(new Date());
        const yestDate = new Date();
        yestDate.setDate(yestDate.getDate() - 1);
        const yestStr = toLocalIsoDate(yestDate);
        const start7 = new Date();
        start7.setDate(start7.getDate() - 6);
        const start7Str = toLocalIsoDate(start7);
        const monthStartStr = toLocalIsoDate(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
        const isTodayOnly = histDateFrom === todayStr && histDateTo === todayStr;

        return (
        <div
          className="rounded-xl border p-4 shadow-xs space-y-3"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          {/* Compact Header + Quick Date Scope */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-base sm:text-lg font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                <ShoppingBag className="h-5 w-5" style={{ color: 'var(--accent)' }} />
                <span>Historial de compras</span>
              </h2>
              <span
                className="text-xs font-extrabold px-2.5 py-0.5 rounded-full tabular-nums"
                style={{ background: 'var(--ok-bg)', color: 'var(--accent)' }}
              >
                {dateScopedPurchases.length} {dateScopedPurchases.length === 1 ? 'pedido' : 'pedidos'} · ${totalMontoPeriodo.toFixed(2)}
              </span>
              {archivedOutsideRangeCount > 0 && (
                <span
                  className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border"
                  style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}
                  title="Pedidos de fechas anteriores almacenados sin pérdida"
                >
                  <Archive className="h-3 w-3" />
                  <span>{archivedOutsideRangeCount} en archivo anterior</span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'hoy', label: 'Hoy', active: isTodayOnly },
                  { id: 'ayer_hoy', label: 'Ayer a hoy', active: histDateFrom === yestStr && histDateTo === todayStr },
                  { id: '7d', label: '7 días', active: histDateFrom === start7Str && histDateTo === todayStr },
                  { id: 'mes', label: 'Este mes', active: histDateFrom === monthStartStr && histDateTo === todayStr },
                  { id: 'archivo', label: `Archivo (${purchaseRecords.length})`, active: !histDateFrom && !histDateTo },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyHistDatePreset(preset.id)}
                  className="rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer"
                  style={{
                    background: preset.active ? 'var(--accent)' : 'var(--bg)',
                    borderColor: preset.active ? 'transparent' : 'var(--line)',
                    color: preset.active ? '#fff' : 'var(--ink)',
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {histFeedback && (
            <div className="rounded-lg border border-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{histFeedback}</span>
              </span>
              <button type="button" onClick={() => setHistFeedback(null)} className="hover:opacity-70">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Unified Compact Toolbar: Search + Date Range + Inline Status Counts */}
          <div
            className="rounded-xl border p-2.5 space-y-2"
            style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="search"
                  value={histSearch}
                  onChange={(e) => setHistSearch(e.target.value)}
                  placeholder="Buscar cliente, cédula, Nº pedido o producto..."
                  className="w-full rounded-lg border py-1 pl-8 pr-2.5 text-xs focus:outline-hidden"
                  style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--muted)' }} />
                <input
                  type="date"
                  value={histDateFrom}
                  onChange={(e) => setHistDateFrom(e.target.value)}
                  title="Fecha desde"
                  className="rounded-md border px-2 py-1 text-xs font-medium focus:outline-hidden"
                  style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                />
                <span className="text-[11px] font-bold" style={{ color: 'var(--muted)' }}>a</span>
                <input
                  type="date"
                  value={histDateTo}
                  onChange={(e) => setHistDateTo(e.target.value)}
                  title="Fecha hasta"
                  className="rounded-md border px-2 py-1 text-xs font-medium focus:outline-hidden"
                  style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                />
              </div>

              <div className="flex items-center gap-1 rounded-md border p-0.5" style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}>
                {(
                  [
                    { id: 'compra', label: 'Compra' },
                    { id: 'envio', label: 'Envío' },
                  ] as const
                ).map((fld) => (
                  <button
                    key={fld.id}
                    type="button"
                    onClick={() => setHistDateField(fld.id)}
                    className="rounded px-2 py-0.5 text-[11px] font-bold transition-colors cursor-pointer"
                    style={{
                      background: histDateField === fld.id ? 'var(--ok-bg)' : 'transparent',
                      color: histDateField === fld.id ? 'var(--accent)' : 'var(--muted)',
                    }}
                  >
                    {fld.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 rounded-md border p-0.5" style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}>
                {(
                  [
                    { id: 'dia', label: 'Día' },
                    { id: 'mes', label: 'Mes' },
                    { id: 'lista', label: 'Lista' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setHistGroupMode(mode.id)}
                    className="rounded px-2 py-0.5 text-[11px] font-bold transition-colors cursor-pointer"
                    style={{
                      background: histGroupMode === mode.id ? 'var(--accent)' : 'transparent',
                      color: histGroupMode === mode.id ? '#fff' : 'var(--muted)',
                    }}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Compact Status Summary Chips (Replacing the 4 big boxes) */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t" style={{ borderColor: 'var(--line)' }}>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setHistEnvioFilter('todos');
                    setHistPagoFilter('todos');
                  }}
                  className="rounded-md border px-2 py-0.5 text-[11px] font-bold transition-colors cursor-pointer"
                  style={{
                    background: histEnvioFilter === 'todos' && histPagoFilter === 'todos' ? 'var(--accent)' : 'var(--surface)',
                    borderColor: histEnvioFilter === 'todos' && histPagoFilter === 'todos' ? 'transparent' : 'var(--line)',
                    color: histEnvioFilter === 'todos' && histPagoFilter === 'todos' ? '#fff' : 'var(--ink)',
                  }}
                >
                  Todos ({dateScopedPurchases.length})
                </button>

                <button
                  type="button"
                  onClick={() => setHistEnvioFilter(histEnvioFilter === 'por_enviar' ? 'todos' : 'por_enviar')}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold transition-colors cursor-pointer ${
                    histEnvioFilter === 'por_enviar'
                      ? 'bg-amber-600 text-white border-transparent'
                      : 'text-amber-700 dark:text-amber-300'
                  }`}
                  style={histEnvioFilter === 'por_enviar' ? undefined : { background: 'var(--surface)', borderColor: 'var(--line)' }}
                >
                  <Clock className="h-3 w-3" />
                  <span>Por enviar ({totalPorEnviar})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setHistEnvioFilter(histEnvioFilter === 'enviados' ? 'todos' : 'enviados')}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold transition-colors cursor-pointer ${
                    histEnvioFilter === 'enviados'
                      ? 'bg-sky-600 text-white border-transparent'
                      : 'text-sky-700 dark:text-sky-300'
                  }`}
                  style={histEnvioFilter === 'enviados' ? undefined : { background: 'var(--surface)', borderColor: 'var(--line)' }}
                >
                  <Truck className="h-3 w-3" />
                  <span>Enviados ({totalEnviados})</span>
                </button>

                <span className="text-xs opacity-30 hidden sm:inline">|</span>

                <button
                  type="button"
                  onClick={() => setHistPagoFilter(histPagoFilter === 'completo' ? 'todos' : 'completo')}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold transition-colors cursor-pointer ${
                    histPagoFilter === 'completo'
                      ? 'bg-emerald-600 text-white border-transparent'
                      : 'text-emerald-700 dark:text-emerald-300'
                  }`}
                  style={histPagoFilter === 'completo' ? undefined : { background: 'var(--surface)', borderColor: 'var(--line)' }}
                >
                  <CheckCircle2 className="h-3 w-3" />
                  <span>Pago completo ({totalPagoCompleto})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setHistPagoFilter(histPagoFilter === 'abono' ? 'todos' : 'abono')}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold transition-colors cursor-pointer ${
                    histPagoFilter === 'abono'
                      ? 'bg-rose-600 text-white border-transparent'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                  style={histPagoFilter === 'abono' ? undefined : { background: 'var(--surface)', borderColor: 'var(--line)' }}
                >
                  <Wallet className="h-3 w-3" />
                  <span>Solo abono ({totalSoloAbono}{totalSaldoPendiente > 0 ? ` · $${totalSaldoPendiente.toFixed(2)}` : ''})</span>
                </button>
              </div>

              {(histSearch || !isTodayOnly || histEnvioFilter !== 'todos' || histPagoFilter !== 'todos') && (
                <button
                  type="button"
                  onClick={() => {
                    setHistSearch('');
                    setHistDateFrom(todayStr);
                    setHistDateTo(todayStr);
                    setHistEnvioFilter('todos');
                    setHistPagoFilter('todos');
                  }}
                  className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                  style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--muted)' }}
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Volver a hoy</span>
                </button>
              )}
            </div>
          </div>

          {archiveSearchMatches > 0 && (
            <div
              className="rounded-lg border px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
              style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}
            >
              <span style={{ color: 'var(--muted)' }}>
                Se encontraron <strong style={{ color: 'var(--ink)' }}>{archiveSearchMatches}</strong> pedidos más con "{histSearch}" en fechas archivadas.
              </span>
              <button
                type="button"
                onClick={() => applyHistDatePreset('archivo')}
                className="font-bold underline cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                Buscar en todo el archivo
              </button>
            </div>
          )}

          {/* Purchase History Separated by Dates */}
          {filteredPurchases.length === 0 ? (
            <div
              className="rounded-xl border border-dashed py-8 px-4 text-center space-y-2.5"
              style={{ borderColor: 'var(--line)' }}
            >
              <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                {isTodayOnly && !histSearch && histEnvioFilter === 'todos' && histPagoFilter === 'todos'
                  ? 'No hay compras registradas el día de hoy.'
                  : 'No hay compras que coincidan con las fechas o filtros seleccionados.'}
              </p>
              {archivedOutsideRangeCount > 0 && (
                <p className="text-xs" style={{ color: 'var(--muted)' }}>
                  Tienes {archivedOutsideRangeCount} {archivedOutsideRangeCount === 1 ? 'pedido guardado' : 'pedidos guardados'} en tu historial anterior sin perder información.
                </p>
              )}
              {archivedOutsideRangeCount > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => applyHistDatePreset('ayer_hoy')}
                    className="rounded-lg border px-3 py-1.5 text-xs font-bold hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                    style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                  >
                    Ver ayer a hoy
                  </button>
                  <button
                    type="button"
                    onClick={() => applyHistDatePreset('archivo')}
                    className="rounded-lg px-3 py-1.5 text-xs font-bold text-white hover:opacity-90 cursor-pointer"
                    style={{ background: 'var(--accent)' }}
                  >
                    Ver archivo completo ({purchaseRecords.length})
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {groupedPurchases.map((group) => {
                const isCollapsed = Boolean(collapsedDateGroups[group.groupKey]);
                return (
                  <div
                    key={group.groupKey}
                    className="rounded-xl border overflow-hidden"
                    style={{ borderColor: 'var(--line)', background: 'var(--surface)' }}
                  >
                    {histGroupMode !== 'lista' && (
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedDateGroups((prev) => ({
                            ...prev,
                            [group.groupKey]: !prev[group.groupKey],
                          }))
                        }
                        className="w-full flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors cursor-pointer"
                        style={{ background: 'var(--bg)', borderColor: isCollapsed ? 'transparent' : 'var(--line)' }}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <Calendar className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
                          <span className="text-xs sm:text-sm font-extrabold" style={{ color: 'var(--ink)' }}>
                            {group.label}
                          </span>
                          {group.badge && (
                            <span
                              className="text-[10.5px] font-extrabold px-2 py-0.5 rounded-full"
                              style={{ background: 'var(--ok-bg)', color: 'var(--accent)' }}
                            >
                              {group.badge}
                            </span>
                          )}
                          <span
                            className="text-[11px] font-bold px-2 py-0.5 rounded-full border"
                            style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}
                          >
                            {group.records.length} {group.records.length === 1 ? 'compra' : 'compras'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          {group.porEnviar > 0 && (
                            <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                              {group.porEnviar} por enviar
                            </span>
                          )}
                          {group.soloAbono > 0 && (
                            <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                              {group.soloAbono} con abono
                            </span>
                          )}
                          <span className="text-xs sm:text-sm font-black tabular-nums" style={{ color: 'var(--ink)' }}>
                            ${group.totalMonto.toFixed(2)} USD
                          </span>
                          {isCollapsed ? (
                            <ChevronDown className="h-4 w-4" style={{ color: 'var(--muted)' }} />
                          ) : (
                            <ChevronUp className="h-4 w-4" style={{ color: 'var(--muted)' }} />
                          )}
                        </div>
                      </button>
                    )}

                    {!isCollapsed && (
                      <div className="overflow-x-auto md:overflow-visible">
                        <table className="w-full md:table-fixed border-collapse text-left text-sm">
                          <thead>
                            <tr className="border-b" style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}>
                              <th className="py-2 px-2.5 font-semibold text-xs md:w-[116px]" style={{ color: 'var(--muted)' }}>
                                Pedido / Fecha
                              </th>
                              <th className="py-2 px-2.5 font-semibold text-xs md:w-[19%]" style={{ color: 'var(--muted)' }}>
                                Cliente
                              </th>
                              <th className="py-2 px-2.5 font-semibold text-xs" style={{ color: 'var(--muted)' }}>
                                Detalle de compra
                              </th>
                              <th className="py-2 px-2.5 font-semibold text-xs md:w-[110px]" style={{ color: 'var(--muted)' }}>
                                Envío
                              </th>
                              <th className="py-2 px-2.5 font-semibold text-xs md:w-[155px]" style={{ color: 'var(--muted)' }}>
                                Pago
                              </th>
                              <th className="py-2 px-2.5 font-semibold text-xs text-right md:w-[188px]" style={{ color: 'var(--muted)' }}>
                                Acciones
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y" style={{ borderColor: 'var(--line)' }}>
                            {group.records.map((r) => (
                              <tr key={r.key} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors">
                                <td className="py-2.5 px-2.5 align-top">
                                  <span className="font-extrabold text-xs block tabular-nums" style={{ color: 'var(--ink)' }}>
                                    {r.pedidoId ? `Pedido #${r.pedidoId}` : 'Venta'}
                                  </span>
                                  <span className="text-[11px] block tabular-nums" style={{ color: 'var(--muted)' }}>
                                    {r.fecha || 'Sin fecha'}
                                  </span>
                                  {r.fechaEnvio && (
                                    <span className="text-[10.5px] font-medium block text-sky-700 dark:text-sky-300 tabular-nums">
                                      Envío: {r.fechaEnvio}
                                    </span>
                                  )}
                                </td>

                                <td className="py-2.5 px-2.5 align-top">
                                  <span className="font-bold text-xs block truncate" style={{ color: 'var(--ink)' }} title={r.clienteNombre}>
                                    {r.clienteNombre}
                                  </span>
                                  <span className="text-[11px] font-mono block truncate" style={{ color: 'var(--muted)' }}>
                                    {r.clienteTelefono}
                                    {r.clienteCedula ? ` · ${r.clienteCedula}` : ''}
                                  </span>
                                  {r.ciudad && (
                                    <span className="text-[10.5px] block truncate" style={{ color: 'var(--muted)' }}>
                                      {r.ciudad}
                                    </span>
                                  )}
                                </td>

                                <td className="py-2.5 px-2.5 align-top">
                                  <span className="font-extrabold text-xs block tabular-nums" style={{ color: 'var(--ink)' }}>
                                    ${r.total.toFixed(2)} USD
                                  </span>
                                  {r.items.length > 0 ? (
                                    <div className="space-y-0.5 mt-0.5">
                                      {r.items.slice(0, 3).map((it, idx) => (
                                        <span key={`${r.key}-item-${idx}`} className="text-[11px] block truncate" style={{ color: 'var(--muted)' }}>
                                          • {it.cant}x {it.nombre}
                                        </span>
                                      ))}
                                      {r.items.length > 3 && (
                                        <span className="text-[10.5px] font-semibold block" style={{ color: 'var(--accent)' }}>
                                          +{r.items.length - 3} productos más
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-[11px] block truncate" style={{ color: 'var(--muted)' }}>
                                      {r.tituloFallback}
                                    </span>
                                  )}
                                </td>

                                <td className="py-2.5 px-2.5 align-top">
                                  {r.enviado ? (
                                    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300 border border-sky-300 dark:border-sky-800 whitespace-nowrap">
                                      <Truck className="h-3 w-3 shrink-0" />
                                      <span>{r.estadoEnvioRaw === 'entregado' ? 'Entregado' : 'Enviado'}</span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-800 whitespace-nowrap">
                                      <Clock className="h-3 w-3 shrink-0" />
                                      <span>Por enviar</span>
                                    </span>
                                  )}
                                </td>

                                <td className="py-2.5 px-2.5 align-top">
                                  {!r.unpaid ? (
                                    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 whitespace-nowrap">
                                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                                      <span>Pago completo</span>
                                    </span>
                                  ) : (
                                    <div className="space-y-0.5">
                                      <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-300 dark:border-rose-800 whitespace-nowrap">
                                        <Wallet className="h-3 w-3 shrink-0" />
                                        <span>{r.abonado > 0 ? 'Solo abono' : 'Sin pagar'}</span>
                                      </span>
                                      <span className="block text-[10.5px] font-bold tabular-nums text-rose-700 dark:text-rose-300">
                                        Abonó ${r.abonado.toFixed(2)} · Debe ${r.saldo.toFixed(2)}
                                      </span>
                                    </div>
                                  )}
                                </td>

                                <td className="py-2.5 px-2 align-top text-right">
                                  <div className="flex flex-wrap items-center justify-end gap-1">
                                    {r.unpaid && onRegistrarPago && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onRegistrarPago({
                                            pedidoId: r.pedidoId,
                                            leadId: r.leadId,
                                            marcarCompleto: true,
                                          });
                                          setHistFeedback(`Se marcó como pago completo el pedido de ${r.clienteNombre}.`);
                                        }}
                                        title="Marcar pago completo"
                                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[10.5px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors cursor-pointer"
                                      >
                                        <CheckCircle2 className="h-3 w-3" />
                                        <span>Pagado</span>
                                      </button>
                                    )}

                                    {r.unpaid && onEnviarRecordatorioCobro && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onEnviarRecordatorioCobro({
                                            clienteNombre: r.clienteNombre,
                                            telefono: r.clienteTelefono,
                                            saldoPendiente: r.saldo,
                                            montoTotal: r.total,
                                            montoAbonado: r.abonado,
                                            fechaRecordatorio: r.recordatorioCobroFecha,
                                            nota: r.recordatorioCobroNota,
                                            pedidoId: r.pedidoId,
                                            leadId: r.leadId,
                                          });
                                          setHistFeedback(`Recordatorio de cobro enviado por WhatsApp a ${r.clienteNombre}.`);
                                        }}
                                        title="Enviar recordatorio de cobro por WhatsApp"
                                        className="inline-flex items-center gap-1 rounded-md border px-1.5 py-1 text-[10.5px] font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors cursor-pointer"
                                        style={{ borderColor: 'var(--line)' }}
                                      >
                                        <Bell className="h-3 w-3" />
                                        <span>Cobrar</span>
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedHistoricClientKey(r.clientKey);
                                        setSubTab('historico');
                                      }}
                                      title="Ver qué productos compró"
                                      className="rounded-md border p-1 text-xs text-violet-700 dark:text-violet-300 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                                      style={{ borderColor: 'var(--line)' }}
                                    >
                                      <History className="h-3.5 w-3.5" />
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => onNavigateToEnvios(r.clienteNombre)}
                                      title="Ver en Envíos"
                                      className="rounded-md border p-1 text-xs hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-sky-600 cursor-pointer"
                                      style={{ borderColor: 'var(--line)' }}
                                    >
                                      <Truck className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        );
      })()}

      {/* 3. HISTÓRICO DE VENTAS (Qué le he vendido a los clientes anteriormente) */}
      {subTab === 'historico' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Panel: Customer Selector */}
          <div
            className="lg:col-span-4 rounded-xl border p-4 shadow-xs space-y-3"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div>
              <h2 className="text-base font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                <History className="h-4.5 w-4.5 text-violet-600 dark:text-violet-400" />
                <span>Histórico por cliente</span>
              </h2>
              <p className="text-xs" style={{ color: 'var(--muted)' }}>
                Elige un cliente para ver todo lo que le has vendido anteriormente.
              </p>
            </div>

            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="search"
                value={historicSearch}
                onChange={(e) => setHistoricSearch(e.target.value)}
                placeholder="Buscar cliente por nombre, teléfono o cédula..."
                className="w-full rounded-lg border py-1.5 pl-8 pr-3 text-xs focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              />
            </div>

            <div className="space-y-1.5 max-h-[520px] overflow-y-auto pr-1">
              {filteredHistoricClients.length === 0 ? (
                <div
                  className="rounded-lg border border-dashed py-6 px-3 text-center text-xs"
                  style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}
                >
                  No se encontraron clientes con ese criterio.
                </div>
              ) : (
                filteredHistoricClients.map((cl) => {
                  const isSel = effectiveHistoricClientKey === cl.clientKey;
                  return (
                    <button
                      key={cl.clientKey}
                      type="button"
                      onClick={() => setSelectedHistoricClientKey(cl.clientKey)}
                      className={`w-full text-left rounded-lg border px-3 py-2 text-xs transition-colors cursor-pointer ${
                        isSel ? 'ring-1 ring-emerald-500 border-emerald-500' : 'hover:bg-black/[0.02] dark:hover:bg-white/[0.02]'
                      }`}
                      style={{
                        background: isSel ? 'var(--ok-bg)' : 'var(--bg)',
                        borderColor: isSel ? 'var(--accent)' : 'var(--line)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="font-bold truncate"
                          style={{ color: isSel ? 'var(--accent)' : 'var(--ink)' }}
                        >
                          {cl.nombre}
                        </span>
                        <span className="font-extrabold tabular-nums shrink-0" style={{ color: 'var(--ink)' }}>
                          ${cl.totalSpent.toFixed(2)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[10.5px] mt-0.5" style={{ color: 'var(--muted)' }}>
                        <span>
                          {cl.ordersCount} {cl.ordersCount === 1 ? 'compra' : 'compras'}
                          {cl.lastDate ? ` · Últ.: ${cl.lastDate}` : ''}
                        </span>
                        <div className="flex items-center gap-1">
                          {cl.pendingShipCount > 0 && (
                            <span className="text-amber-700 dark:text-amber-300 font-bold">
                              {cl.pendingShipCount} env.
                            </span>
                          )}
                          {cl.unpaidCount > 0 && (
                            <span className="text-rose-600 dark:text-rose-400 font-bold">
                              {cl.unpaidCount} abono
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Panel: Chronological Sales Detail for Selected Client */}
          <div
            className="lg:col-span-8 rounded-xl border p-4 sm:p-5 shadow-xs space-y-4"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-3" style={{ borderColor: 'var(--line)' }}>
              <div>
                <h3 className="text-base sm:text-lg font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                  <Package className="h-5 w-5" style={{ color: 'var(--accent)' }} />
                  <span>
                    {selectedHistoricClientInfo
                      ? `Ventas realizadas a ${selectedHistoricClientInfo.nombre}`
                      : 'Selecciona un cliente'}
                  </span>
                </h3>
                <p className="text-xs" style={{ color: 'var(--muted)' }}>
                  {selectedHistoricClientInfo ? (
                    <>
                      {selectedHistoricClientInfo.telefono}
                      {selectedHistoricClientInfo.cedula ? ` · CI ${selectedHistoricClientInfo.cedula}` : ''} ·{' '}
                      {activeHistoricRecords.length} {activeHistoricRecords.length === 1 ? 'venta' : 'ventas'} por{' '}
                      <strong>${activeHistoricRecords.reduce((s, r) => s + r.total, 0).toFixed(2)} USD</strong>
                    </>
                  ) : (
                    'Busca y selecciona un cliente a la izquierda para revisar su detalle cronológico de ventas.'
                  )}
                </p>
              </div>
            </div>

            {/* Chronological Sales Detail */}
            <div className="space-y-3">
              <h4 className="text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                Detalle cronológico de ventas ({activeHistoricRecords.length})
              </h4>

              {activeHistoricRecords.length === 0 ? (
                <div
                  className="rounded-xl border border-dashed py-10 px-4 text-center text-xs"
                  style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}
                >
                  Este cliente todavía no tiene ventas registradas anteriormente.
                </div>
              ) : (
                activeHistoricRecords.map((r) => (
                  <div
                    key={r.key}
                    className="rounded-xl border p-3.5 space-y-2.5"
                    style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2" style={{ borderColor: 'var(--line)' }}>
                      <div>
                        <span className="text-xs sm:text-sm font-extrabold" style={{ color: 'var(--ink)' }}>
                          {r.pedidoId ? `Pedido #${r.pedidoId}` : r.tituloFallback}
                        </span>
                        <span className="text-xs font-semibold ml-2" style={{ color: 'var(--muted)' }}>
                          · {r.clienteNombre}
                        </span>
                        {r.fecha && (
                          <span className="text-[11px] ml-2" style={{ color: 'var(--muted)' }}>
                            ({r.fecha})
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {r.promoCodigo && (
                          <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300">
                            <Tag className="h-2.5 w-2.5" />
                            <span>{r.promoCodigo}</span>
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                            r.enviado
                              ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {r.enviado ? 'Enviado' : 'Por enviar'}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                            !r.unpaid
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                          }`}
                        >
                          {!r.unpaid
                            ? 'Pago completo'
                            : `Solo abono ($${r.abonado.toFixed(2)} / Debe $${r.saldo.toFixed(2)})`}
                        </span>
                        <span className="text-xs font-black tabular-nums ml-1" style={{ color: 'var(--ink)' }}>
                          ${r.total.toFixed(2)}
                        </span>
                      </div>
                    </div>

                    {r.items.length > 0 ? (
                      <div className="space-y-1">
                        {r.items.map((it, idx) => (
                          <div
                            key={`${r.key}-it-${idx}`}
                            className="flex flex-wrap items-center justify-between gap-2 text-xs py-1 px-2 rounded-md"
                            style={{ background: 'var(--surface)' }}
                          >
                            <div className="min-w-0">
                              <span className="font-semibold" style={{ color: 'var(--ink)' }}>
                                {it.cant}x {it.nombre}
                              </span>
                              <span className="text-[11px] font-mono ml-2" style={{ color: 'var(--muted)' }}>
                                [{it.sku}]
                              </span>
                              {it.esCombo && it.comboItems && it.comboItems.length > 0 && (
                                <span className="block text-[10.5px]" style={{ color: 'var(--muted)' }}>
                                  Combo incluye: {it.comboItems.map((ci) => `${ci.cant}x ${ci.nombre}`).join(', ')}
                                </span>
                              )}
                            </div>
                            <span className="font-bold tabular-nums shrink-0" style={{ color: 'var(--ink)' }}>
                              ${it.precio.toFixed(2)} c/u · ${(it.cant * it.precio).toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs" style={{ color: 'var(--muted)' }}>
                        {r.tituloFallback}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal for creating / editing contact with Multiple Addresses */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-100">
          <div
            className="w-full max-w-2xl rounded-xl border p-4 sm:p-6 shadow-xl animate-in zoom-in-95 duration-100 max-h-[92vh] flex flex-col"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b pb-3 mb-4 shrink-0" style={{ borderColor: 'var(--line)' }}>
              <div>
                <h3 className="text-base font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                  <Users className="h-4.5 w-4.5" style={{ color: 'var(--accent)' }} />
                  <span>{editingContacto ? `Ficha de contacto: ${editingContacto.nombre}` : 'Nuevo contacto'}</span>
                </h3>
                <p className="text-xs" style={{ color: 'var(--muted)' }}>
                  Gestiona los datos y múltiples direcciones de entrega para este cliente
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scrollable Form Body */}
            <form onSubmit={handleSave} className="space-y-4 overflow-y-auto pr-1 flex-1">
              {/* General Info */}
              <div className="rounded-lg border p-3.5 space-y-3" style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}>
                <span className="text-xs font-bold uppercase tracking-wider block" style={{ color: 'var(--muted)' }}>
                  Datos generales del cliente
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1" style={{ color: 'var(--ink)' }}>
                      Número de cédula
                    </label>
                    <input
                      type="text"
                      value={cedula}
                      onChange={(e) => setCedula(e.target.value)}
                      placeholder="Ej.: 1714829301"
                      className="w-full rounded-lg border px-3 py-1.5 text-xs font-semibold font-mono focus:outline-hidden"
                      style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1" style={{ color: 'var(--ink)' }}>
                      Nombre completo *
                    </label>
                    <input
                      type="text"
                      value={nombre}
                      onChange={(e) => setNombre(e.target.value)}
                      placeholder="Ej.: María Pérez"
                      className="w-full rounded-lg border px-3 py-1.5 text-xs font-semibold focus:outline-hidden"
                      style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1" style={{ color: 'var(--ink)' }}>
                      Número de teléfono *
                    </label>
                    <input
                      type="text"
                      value={telefono}
                      onChange={(e) => setTelefono(e.target.value)}
                      placeholder="Ej.: 0991234567"
                      className="w-full rounded-lg border px-3 py-1.5 text-xs font-semibold font-mono focus:outline-hidden"
                      style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                      Correo electrónico
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Ej.: cliente@example.com"
                      className="w-full rounded-lg border px-3 py-1.5 text-xs font-semibold focus:outline-hidden"
                      style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1 flex items-center gap-1.5" style={{ color: 'var(--ink)' }}>
                      <FlaskConical className="h-3.5 w-3.5 text-indigo-500" />
                      <span>Opción del Laboratorio</span>
                    </label>
                    <select
                      value={clasificacion}
                      onChange={(e) => setClasificacion(e.target.value as ClasificacionCliente)}
                      className="w-full rounded-lg border px-3 py-1.5 text-xs font-semibold focus:outline-hidden cursor-pointer"
                      style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                    >
                      {opcionesLab.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* DIRECCIONES DE ENTREGA (Múltiples direcciones) */}
              <div className="rounded-lg border p-3.5 space-y-3" style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-xs font-bold" style={{ color: 'var(--ink)' }}>
                      Direcciones de entrega registradas ({direcciones.length})
                    </span>
                  </div>

                  {!showDirForm && (
                    <button
                      type="button"
                      onClick={() => {
                        resetDirSubForm();
                        setShowDirForm(true);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-md text-white shadow-2xs hover:opacity-90 transition-opacity"
                      style={{ background: 'var(--accent)' }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Agregar otra dirección</span>
                    </button>
                  )}
                </div>

                {/* Sub-form to Add or Edit an Address */}
                {showDirForm && (
                  <div
                    className="rounded-lg border p-3 space-y-2.5 animate-in fade-in duration-150 shadow-xs"
                    style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
                  >
                    <div className="flex items-center justify-between pb-1.5 border-b" style={{ borderColor: 'var(--line)' }}>
                      <span className="font-bold text-xs" style={{ color: 'var(--ink)' }}>
                        {editingDirId ? 'Editar dirección' : 'Nueva dirección para este contacto'}
                      </span>
                      <button
                        type="button"
                        onClick={resetDirSubForm}
                        className="text-slate-400 hover:text-slate-600 text-xs"
                      >
                        Cancelar
                      </button>
                    </div>

                    {/* Preset buttons for Etiqueta */}
                    <div>
                      <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--muted)' }}>
                        Etiqueta / Tipo de lugar:
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {['Casa', 'Oficina Matriz', 'Bodega', 'Obra Norte', 'Taller', 'Local'].map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => setDirEtiqueta(tag)}
                            className={`px-2 py-0.5 rounded text-[11px] font-bold border transition-colors cursor-pointer ${
                              dirEtiqueta === tag
                                ? 'bg-emerald-600 text-white border-emerald-700'
                                : 'hover:bg-black/5 dark:hover:bg-white/5 border-slate-300 dark:border-slate-700'
                            }`}
                            style={{ color: dirEtiqueta === tag ? '#fff' : 'var(--ink)' }}
                          >
                            {tag}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        value={dirEtiqueta}
                        onChange={(e) => setDirEtiqueta(e.target.value)}
                        placeholder="O escribe una etiqueta personalizada..."
                        className="w-full mt-1.5 rounded border px-2.5 py-1 text-xs font-semibold focus:outline-hidden"
                        style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                      />
                    </div>

                    {/* Street fields */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--ink)' }}>
                          Calle principal *
                        </label>
                        <input
                          type="text"
                          value={dirCp}
                          onChange={(e) => setDirCp(e.target.value)}
                          placeholder="Ej.: Av. Amazonas"
                          className="w-full rounded border px-2 py-1 text-xs font-semibold focus:outline-hidden"
                          style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--ink)' }}>
                          Nº / Lote
                        </label>
                        <input
                          type="text"
                          value={dirNum}
                          onChange={(e) => setDirNum(e.target.value)}
                          placeholder="Ej.: N34-12"
                          className="w-full rounded border px-2 py-1 text-xs font-semibold focus:outline-hidden"
                          style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--ink)' }}>
                          Intersección / Secundaria
                        </label>
                        <input
                          type="text"
                          value={dirCs}
                          onChange={(e) => setDirCs(e.target.value)}
                          placeholder="Ej.: Atahualpa"
                          className="w-full rounded border px-2 py-1 text-xs font-semibold focus:outline-hidden"
                          style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--ink)' }}>
                          Sector / Barrio
                        </label>
                        <input
                          type="text"
                          value={dirSec}
                          onChange={(e) => setDirSec(e.target.value)}
                          placeholder="Ej.: La Carolina"
                          className="w-full rounded border px-2 py-1 text-xs font-semibold focus:outline-hidden"
                          style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--ink)' }}>
                          Ciudad *
                        </label>
                        <input
                          type="text"
                          value={dirCi}
                          onChange={(e) => setDirCi(e.target.value)}
                          placeholder="Ej.: Quito"
                          className="w-full rounded border px-2 py-1 text-xs font-semibold focus:outline-hidden"
                          style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--ink)' }}>
                          Provincia
                        </label>
                        <input
                          type="text"
                          value={dirPr}
                          onChange={(e) => setDirPr(e.target.value)}
                          placeholder="Ej.: Pichincha"
                          className="w-full rounded border px-2 py-1 text-xs font-semibold focus:outline-hidden"
                          style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--ink)' }}>
                        Referencia de entrega
                      </label>
                      <input
                        type="text"
                        value={dirRef}
                        onChange={(e) => setDirRef(e.target.value)}
                        placeholder="Ej.: Frente al C.C. El Jardín, edificio de vidrio piso 3"
                        className="w-full rounded border px-2 py-1 text-xs font-semibold focus:outline-hidden"
                        style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                      />
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="checkbox"
                        id="chk-es-principal"
                        checked={dirEsPrincipal}
                        onChange={(e) => setDirEsPrincipal(e.target.checked)}
                        className="h-4 w-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      />
                      <label htmlFor="chk-es-principal" className="text-xs font-bold cursor-pointer flex items-center gap-1" style={{ color: 'var(--ink)' }}>
                        <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-500" />
                        <span>Marcar como dirección principal de este contacto</span>
                      </label>
                    </div>

                    <div className="flex justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--line)' }}>
                      <button
                        type="button"
                        onClick={resetDirSubForm}
                        className="px-3 py-1 text-xs font-semibold rounded border"
                        style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveSubAddress}
                        className="px-3.5 py-1 text-xs font-bold rounded text-white shadow-2xs"
                        style={{ background: 'var(--accent)' }}
                      >
                        {editingDirId ? 'Actualizar dirección' : 'Guardar dirección'}
                      </button>
                    </div>
                  </div>
                )}

                {/* List of saved addresses cards */}
                <div className="space-y-2">
                  {direcciones.length === 0 ? (
                    <div className="text-center py-4 text-xs font-medium rounded-lg border border-dashed" style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}>
                      No hay direcciones registradas. Haz clic en &quot;Agregar otra dirección&quot;.
                    </div>
                  ) : (
                    direcciones.map((dir, idx) => (
                      <div
                        key={dir.id || idx}
                        className={`p-2.5 rounded-lg border transition-all ${
                          dir.esPrincipal
                            ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30 ring-1 ring-emerald-500/30'
                            : 'border-slate-300 dark:border-slate-700 bg-surface'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <span className="font-extrabold text-xs" style={{ color: 'var(--ink)' }}>
                                {dir.etiqueta || `Dirección #${idx + 1}`}
                              </span>
                              {dir.esPrincipal ? (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-black px-1.5 py-0.2 rounded-full bg-amber-500 text-white">
                                  <Star className="h-2.5 w-2.5 fill-white" />
                                  <span>Principal</span>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleSetPrincipalAddress(dir.id)}
                                  className="text-[10px] font-bold text-slate-500 hover:text-amber-600 underline"
                                >
                                  Hacer principal
                                </button>
                              )}
                            </div>

                            <p className="text-xs font-medium" style={{ color: 'var(--ink)' }}>
                              {dir.cp} {dir.num || ''} {dir.cs ? `y ${dir.cs}` : ''}
                            </p>

                            <p className="text-[11px]" style={{ color: 'var(--muted)' }}>
                              {dir.sec ? `${dir.sec}, ` : ''}{dir.ci} {dir.pr ? `(${dir.pr})` : ''}
                            </p>

                            {dir.ref && (
                              <p className="text-[10.5px] font-medium text-emerald-700 dark:text-emerald-400">
                                Ref: {dir.ref}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleEditSubAddress(dir)}
                              title="Editar esta dirección"
                              className="p-1 rounded text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-700"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                            {direcciones.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleDeleteSubAddress(dir.id)}
                                title="Eliminar dirección"
                                className="p-1 rounded text-rose-500 hover:text-rose-700 border border-slate-200 dark:border-slate-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Modal footer */}
              <div className="flex justify-end gap-2 pt-3 border-t shrink-0" style={{ borderColor: 'var(--line)' }}>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-lg border px-4 py-2 text-xs font-semibold"
                  style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold text-white shadow-xs"
                  style={{ background: 'var(--accent)' }}
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{editingContacto ? 'Guardar cambios de contacto' : 'Crear contacto con direcciones'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
