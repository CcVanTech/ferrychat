import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Printer,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  Clock,
  Layers,
  CheckSquare,
  Square,
  Maximize2,
  Minimize2,
  Calendar,
  AlertTriangle,
  Bell,
  Wallet,
} from 'lucide-react';
import { PedidoEnvio, Producto, Contacto } from '@/types';
import { FORMATOS, DEFAULT_REMITENTE } from '@/lib/constants';
import { LabelOptions, isOrderUnpaid } from '@/lib/storage';
import { OrderModal } from './OrderModal';
import { PrinterModal, PrinterDevice } from './PrinterModal';

const MM = 96 / 25.4;

function r2(n: number) {
  return Math.round(n * 100) / 100;
}

const WEEKDAYS = [
  { key: '1', dayIndex: 1, label: 'Lunes' },
  { key: '2', dayIndex: 2, label: 'Martes' },
  { key: '3', dayIndex: 3, label: 'Miércoles' },
  { key: '4', dayIndex: 4, label: 'Jueves' },
  { key: '5', dayIndex: 5, label: 'Viernes' },
  { key: '6', dayIndex: 6, label: 'Sábado' },
  { key: '0', dayIndex: 0, label: 'Domingo' },
] as const;

function getWeekdayKey(isoDate?: string): string {
  if (!isoDate || isoDate === 'sin-fecha') return 'sin-fecha';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return 'sin-fecha';
  const dateObj = new Date(parts[0], parts[1] - 1, parts[2]);
  return String(dateObj.getDay());
}

function getWeekdayLabel(key: string): string {
  return WEEKDAYS.find((w) => w.key === key)?.label || 'Sin fecha programada';
}

function formatCompactOrderDate(isoDate?: string): string {
  if (!isoDate || isoDate === 'sin-fecha') return '';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const dateObj = new Date(parts[0], parts[1] - 1, parts[2]);
  return dateObj.toLocaleDateString('es-EC', { day: '2-digit', month: 'short' });
}

interface EnviosViewProps {
  pedidos: PedidoEnvio[];
  productos: Producto[];
  contactos?: Contacto[];
  labelConfig: LabelOptions;
  onUpdateLabelConfig: (cfg: LabelOptions) => void;
  onTogglePedidoSel: (id: number, sel?: boolean) => void;
  onSetAllPedidosSel: (sel: boolean) => void;
  onSelectPedidoIds?: (ids: number[]) => void;
  onMarkPedidosImpresos: (ids: number[]) => void;
  onResetPedidosImp: () => void;
  onAddPedido: (p: Omit<PedidoEnvio, 'id'>) => void;
  onUpdatePedido: (p: PedidoEnvio) => void;
  onDeletePedido: (id: number) => void;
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
  isOrderModalOpen: boolean;
  setIsOrderModalOpen: (open: boolean) => void;
}

export const EnviosView: React.FC<EnviosViewProps> = ({
  pedidos,
  productos,
  contactos,
  labelConfig,
  onUpdateLabelConfig,
  onTogglePedidoSel,
  onSetAllPedidosSel,
  onSelectPedidoIds,
  onMarkPedidosImpresos,
  onAddPedido,
  onUpdatePedido,
  onDeletePedido,
  onRegistrarPago,
  onEnviarRecordatorioCobro,
  isOrderModalOpen,
  setIsOrderModalOpen,
}) => {
  const [formatoId, setFormatoId] = useState<string>(labelConfig.formatoId || 'hoja-21');
  const [startEtiqueta, setStartEtiqueta] = useState<number>(labelConfig.startEtiqueta || 1);
  const [marcarFragil, setMarcarFragil] = useState<boolean>(labelConfig.marcarFragil || false);
  const [remitente, setRemitente] = useState<string>(labelConfig.remitente || DEFAULT_REMITENTE);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [editingPedido, setEditingPedido] = useState<PedidoEnvio | null>(null);
  const [pedidoToDelete, setPedidoToDelete] = useState<PedidoEnvio | null>(null);
  const [selectedDayFilter, setSelectedDayFilter] = useState<string>('todos');
  const [unpaidPrintDialog, setUnpaidPrintDialog] = useState<{
    targetIds: number[];
    mode: 'selected' | 'day';
  } | null>(null);
  const [printerModalTarget, setPrinterModalTarget] = useState<{
    ids: number[];
    mode: 'selected' | 'day';
  } | null>(null);
  const [printingSnapshot, setPrintingSnapshot] = useState<PedidoEnvio[] | null>(null);

  // Preview scaling state
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState<number>(0.85);
  const [previewZoom, setPreviewZoom] = useState<'fit' | '100%'>('fit');

  const formato = useMemo(() => {
    return FORMATOS.find((f) => f.id === formatoId) || FORMATOS[0];
  }, [formatoId]);

  // Responsive typography & padding scaled to actual label/envelope dimensions
  const labelMetrics = useMemo(() => {
    if (formato.kind === 'sobre') {
      const envScale = r2(Math.min(Math.max(Math.min(formato.pw / 220, formato.ph / 110), 1), 1.65));
      return {
        slotScale: envScale,
        remitentePt: r2(8 * envScale),
        namePt: r2(12.5 * envScale),
        bodyPt: r2(10.8 * envScale),
        telPt: r2(10.2 * envScale),
        fragilPt: r2(8.5 * envScale),
        fragilPadXMm: r2(2.6 * envScale),
        fragilPadYMm: r2(0.45 * envScale),
        fragilBorderMm: r2(0.45 * envScale),
        padYMm: 8,
        padXMm: 8,
        gapMm: r2(1.4 * envScale),
        allowWrap: true,
      };
    }

    // Sheet baseline: hoja-21 is 63.5mm x 38.1mm
    const wRatio = formato.lw / 63.5;
    const hRatio = formato.lh / 38.1;
    const rawScale = Math.sqrt(wRatio * hRatio);
    const maxSafeVerticalScale = hRatio * 1.22;
    const slotScale = r2(Math.max(1, Math.min(rawScale, maxSafeVerticalScale, 2.4)));

    return {
      slotScale,
      remitentePt: r2(5.8 * Math.min(slotScale, 1.85)),
      namePt: r2(9.6 * slotScale),
      bodyPt: r2(8.0 * slotScale),
      telPt: r2(7.6 * slotScale),
      fragilPt: r2(7.0 * slotScale),
      fragilPadXMm: r2(2.0 * slotScale),
      fragilPadYMm: r2(0.35 * slotScale),
      fragilBorderMm: r2(0.4 * slotScale),
      padYMm: r2(2.5 * Math.min(slotScale, 1.75)),
      padXMm: r2(3.0 * Math.min(slotScale, 1.9)),
      gapMm: r2(0.75 * slotScale),
      allowWrap: formato.lw >= 85 && formato.lh >= 50,
    };
  }, [formato]);

  // Only pending (unprinted) shipments appear in Envíos; once printed they never reappear here
  const pendingPedidos = useMemo(() => {
    return pedidos.filter((p) => !p.imp);
  }, [pedidos]);

  const selectedPedidos = useMemo(() => {
    return pendingPedidos.filter((p) => p.sel);
  }, [pendingPedidos]);

  const unpaidSelectedPedidos = useMemo(() => {
    return selectedPedidos.filter((p) => isOrderUnpaid(p));
  }, [selectedPedidos]);

  const unpaidInDialog = useMemo(() => {
    if (!unpaidPrintDialog) return [];
    const targetSet = new Set(unpaidPrintDialog.targetIds);
    return pendingPedidos.filter((p) => targetSet.has(p.id) && isOrderUnpaid(p));
  }, [unpaidPrintDialog, pendingPedidos]);

  // Group pending shipments by day of the week (Lunes .. Domingo, no calendar dates in filter buttons)
  const pedidosByWeekday = useMemo(() => {
    const map = new Map<string, PedidoEnvio[]>();
    for (const wd of WEEKDAYS) {
      map.set(wd.key, []);
    }
    for (const p of pendingPedidos) {
      const wdKey = getWeekdayKey(p.fechaEnvio || p.fecha);
      if (!map.has(wdKey)) {
        map.set(wdKey, []);
      }
      map.get(wdKey)!.push(p);
    }
    return map;
  }, [pendingPedidos]);

  const visibleWeekdayGroups = useMemo(() => {
    const orderedKeys: string[] = WEEKDAYS.map((w) => w.key);
    if ((pedidosByWeekday.get('sin-fecha')?.length || 0) > 0) {
      orderedKeys.push('sin-fecha');
    }

    if (selectedDayFilter === 'todos') {
      return orderedKeys
        .map((key) => [key, pedidosByWeekday.get(key) || []] as [string, PedidoEnvio[]])
        .filter(([, list]) => list.length > 0);
    }

    return [[selectedDayFilter, pedidosByWeekday.get(selectedDayFilter) || []] as [string, PedidoEnvio[]]];
  }, [pedidosByWeekday, selectedDayFilter]);

  const porPag = formato.cols * formato.rows;
  const totalItems = selectedPedidos.length;
  const effectiveStart = formato.kind === 'sobre' ? 1 : Math.min(Math.max(startEtiqueta || 1, 1), porPag);
  const totalPaginas = totalItems ? Math.ceil((totalItems + effectiveStart - 1) / porPag) : 0;

  const printTargetPedidos = printingSnapshot ?? selectedPedidos;
  const printTotalItems = printTargetPedidos.length;
  const printTotalPaginas = printTotalItems ? Math.ceil((printTotalItems + effectiveStart - 1) / porPag) : 0;

  // Persist label options when modified
  useEffect(() => {
    onUpdateLabelConfig({
      formatoId,
      startEtiqueta: effectiveStart,
      marcarFragil,
      remitente,
    });
  }, [formatoId, effectiveStart, marcarFragil, remitente]);

  // Recalculate preview scale on resize or format change
  const updateScale = () => {
    if (!stageContainerRef.current) return;
    const stageWidth = stageContainerRef.current.clientWidth - 24;
    const pagePixelWidth = formato.pw * MM;
    if (previewZoom === '100%') {
      setScale(1);
    } else {
      const calculatedScale = Math.min(1, Math.max(0.25, stageWidth / pagePixelWidth));
      setScale(r2(calculatedScale));
    }
  };

  useEffect(() => {
    updateScale();
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, [formato, totalPaginas, previewZoom]);

  // Format destination lines matching lineas(d) from the HTML
  const formatAddressLines = (d: PedidoEnvio['d']): string[] => {
    const l = [d.n.trim()];
    const p = [d.cp, d.num].filter(Boolean).join(' ');
    l.push(d.cs ? `${p} y ${d.cs}` : p);
    if (d.sec) l.push(d.sec);
    l.push([d.ci, d.pr].filter(Boolean).join(', '));
    if (d.ref) l.push(`Ref.: ${d.ref}`);
    if (d.t) l.push(`Tel.: ${d.t}`);
    return l;
  };

  const openPrinterSearch = (ids: number[], mode: 'selected' | 'day') => {
    if (ids.length === 0) return;
    setPrinterModalTarget({ ids, mode });
  };

  const handleConfirmPrinterAndPrint = (printer: PrinterDevice) => {
    if (!printerModalTarget || printerModalTarget.ids.length === 0) return;
    const ids = printerModalTarget.ids;
    const idSet = new Set(ids);
    const snapshot = pendingPedidos.filter((p) => idSet.has(p.id));
    setPrinterModalTarget(null);
    if (snapshot.length === 0) return;

    setPrintingSnapshot(snapshot);

    window.setTimeout(() => {
      let finalized = false;
      const finalizeAfterPrint = () => {
        if (finalized) return;
        finalized = true;
        window.removeEventListener('afterprint', finalizeAfterPrint);
        onMarkPedidosImpresos(ids);
        setPrintingSnapshot(null);
        setStatusMessage(
          `Impreso en "${printer.nombre}" (${ids.length} envío${ids.length === 1 ? '' : 's'} completado${ids.length === 1 ? '' : 's'} y retirado${ids.length === 1 ? '' : 's'} de la cola).`
        );
      };

      window.addEventListener('afterprint', finalizeAfterPrint);
      try {
        window.print();
      } catch {
        setStatusMessage(
          `Impresora "${printer.nombre}" conectada. Presiona Ctrl+P / Cmd+P si tu navegador bloqueó la ventana automática.`
        );
      }

      window.setTimeout(finalizeAfterPrint, 900);
    }, 80);
  };

  const handlePrint = () => {
    if (!selectedPedidos.length) return;
    const ids = selectedPedidos.map((p) => p.id);
    if (unpaidSelectedPedidos.length > 0) {
      setUnpaidPrintDialog({ targetIds: ids, mode: 'selected' });
      return;
    }
    openPrinterSearch(ids, 'selected');
  };

  const handleSelectDayOnly = (dayOrders: PedidoEnvio[], dayLabel: string) => {
    const ids = dayOrders.map((p) => p.id);
    if (onSelectPedidoIds) {
      onSelectPedidoIds(ids);
    } else {
      dayOrders.forEach((p) => onTogglePedidoSel(p.id, true));
    }
    setStatusMessage(`Seleccionados ${ids.length} envío(s) programados para ${dayLabel}.`);
  };

  const handlePrintDay = (dayOrders: PedidoEnvio[]) => {
    const ids = dayOrders.map((p) => p.id);
    if (ids.length === 0) return;
    const unpaidDay = dayOrders.filter((p) => isOrderUnpaid(p));
    if (unpaidDay.length > 0) {
      setUnpaidPrintDialog({ targetIds: ids, mode: 'day' });
      return;
    }
    openPrinterSearch(ids, 'day');
  };

  const handleSaveOrderModal = (data: PedidoEnvio | Omit<PedidoEnvio, 'id'>) => {
    if ('id' in data) {
      onUpdatePedido(data as PedidoEnvio);
    } else {
      onAddPedido(data);
    }
    setEditingPedido(null);
  };

  const renderFragilStamp = (extraClass = '') => {
    if (!marcarFragil) return null;
    return (
      <span
        className={`frag ${extraClass}`}
        style={{
          fontSize: `${labelMetrics.fragilPt}pt`,
          padding: `${labelMetrics.fragilPadYMm}mm ${labelMetrics.fragilPadXMm}mm`,
          borderWidth: `${labelMetrics.fragilBorderMm}mm`,
          lineHeight: 1.25,
        }}
      >
        FRÁGIL
      </span>
    );
  };

  const renderSheetSlotContent = (it: PedidoEnvio) => {
    const lineClass = labelMetrics.allowWrap ? 'wrap-break-word' : 'truncate';
    return (
      <div className="flex flex-col h-full justify-between overflow-hidden">
        <div style={{ display: 'flex', flexDirection: 'column', gap: `${labelMetrics.gapMm}mm` }}>
          <div
            className={`text-slate-500 ${labelMetrics.allowWrap ? 'line-clamp-2' : 'truncate'}`}
            style={{
              fontSize: `${labelMetrics.remitentePt}pt`,
              lineHeight: 1.25,
              marginBottom: `${r2(0.5 * labelMetrics.slotScale)}mm`,
            }}
          >
            De: {remitente}
          </div>
          <div
            className="font-semibold text-slate-900"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: `${r2(labelMetrics.gapMm * 0.55)}mm`,
              lineHeight: 1.22,
            }}
          >
            <div className={`font-bold ${lineClass}`} style={{ fontSize: `${labelMetrics.namePt}pt` }}>
              {it.d.n}
            </div>
            <div className={`font-normal ${lineClass}`} style={{ fontSize: `${labelMetrics.bodyPt}pt` }}>
              {it.d.cp} {it.d.num} {it.d.cs ? `y ${it.d.cs}` : ''}
            </div>
            {it.d.sec && (
              <div className={`font-normal ${lineClass}`} style={{ fontSize: `${labelMetrics.bodyPt}pt` }}>
                {it.d.sec}
              </div>
            )}
            <div className={`font-normal ${lineClass}`} style={{ fontSize: `${labelMetrics.bodyPt}pt` }}>
              {[it.d.ci, it.d.pr].filter(Boolean).join(', ')}
            </div>
            {it.d.t && (
              <div
                className="font-normal text-slate-700 tabular-nums"
                style={{ fontSize: `${labelMetrics.telPt}pt` }}
              >
                Tel: {it.d.t}
              </div>
            )}
          </div>
        </div>

        {marcarFragil && <div className="mt-auto">{renderFragilStamp()}</div>}
      </div>
    );
  };

  return (
    <section id="view-env" aria-labelledby="tab-env" className="max-w-7xl mx-auto py-5 px-4 sm:px-6">
      {/* Dynamic @page style injected for exact paper dimensions during printing */}
      <style>{`@page { size: ${formato.pw}mm ${formato.ph}mm; margin: 0; }`}</style>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: Form, Selection & Queue (approx 5 cols) */}
        <div
          className="lg:col-span-5 rounded-xl border p-4 sm:p-5 shadow-xs flex flex-col"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          <div className="flex items-start justify-between gap-2 mb-1">
            <div>
              <h2 className="text-lg font-bold" style={{ color: 'var(--ink)' }}>
                Etiquetas de envío
              </h2>
              <p className="text-xs sm:text-sm" style={{ color: 'var(--muted)' }}>
                Elige los pedidos, el formato y empieza a imprimir.
              </p>
            </div>
            <button
              onClick={() => {
                setEditingPedido(null);
                setIsOrderModalOpen(true);
              }}
              className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:opacity-90 transition-opacity shrink-0"
              style={{ background: 'var(--accent)' }}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Nuevo pedido</span>
            </button>
          </div>

          {/* Weekday Filter Strip (Lunes - Domingo, without dates) */}
          <div className="mb-2 pt-2 border-t space-y-1.5" style={{ borderColor: 'var(--line)' }}>
            <div className="flex items-center gap-1.5 text-[11px] font-bold" style={{ color: 'var(--muted)' }}>
              <Calendar className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              <span>Despacho programado por día:</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedDayFilter('todos')}
                className="rounded-lg border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors tabular-nums"
                style={{
                  background: selectedDayFilter === 'todos' ? 'var(--accent)' : 'var(--bg)',
                  borderColor: selectedDayFilter === 'todos' ? 'var(--accent)' : 'var(--line)',
                  color: selectedDayFilter === 'todos' ? '#fff' : 'var(--ink)',
                }}
              >
                Todos ({pendingPedidos.length})
              </button>
              {WEEKDAYS.map((wd) => {
                const count = pedidosByWeekday.get(wd.key)?.length || 0;
                const active = selectedDayFilter === wd.key;
                return (
                  <button
                    key={wd.key}
                    type="button"
                    onClick={() => setSelectedDayFilter(wd.key)}
                    className="rounded-lg border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors tabular-nums"
                    style={{
                      background: active ? 'var(--accent)' : 'var(--bg)',
                      borderColor: active ? 'var(--accent)' : 'var(--line)',
                      color: active ? '#fff' : count === 0 ? 'var(--muted)' : 'var(--ink)',
                    }}
                  >
                    {wd.label} ({count})
                  </button>
                );
              })}
              {(pedidosByWeekday.get('sin-fecha')?.length || 0) > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedDayFilter('sin-fecha')}
                  className="rounded-lg border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors tabular-nums"
                  style={{
                    background: selectedDayFilter === 'sin-fecha' ? 'var(--accent)' : 'var(--bg)',
                    borderColor: selectedDayFilter === 'sin-fecha' ? 'var(--accent)' : 'var(--line)',
                    color: selectedDayFilter === 'sin-fecha' ? '#fff' : 'var(--ink)',
                  }}
                >
                  Sin fecha ({pedidosByWeekday.get('sin-fecha')?.length || 0})
                </button>
              )}
            </div>
          </div>

          {/* Quick Selection Toolbar */}
          <div className="flex items-center justify-between text-xs py-2 border-y my-2" style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}>
            <div className="flex items-center gap-2">
              <button
                onClick={() => onSetAllPedidosSel(true)}
                className="flex items-center gap-1 font-semibold hover:opacity-80 transition-opacity cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                <CheckSquare className="h-3.5 w-3.5" />
                <span>Todos</span>
              </button>
              <span>·</span>
              <button
                onClick={() => onSetAllPedidosSel(false)}
                className="flex items-center gap-1 hover:opacity-80 transition-opacity cursor-pointer"
              >
                <Square className="h-3.5 w-3.5" />
                <span>Ninguno</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-semibold tabular-nums" style={{ color: 'var(--ink)' }}>
                {selectedPedidos.length} de {pendingPedidos.length} pendientes seleccionados
              </span>
            </div>
          </div>

          {/* Queue Grouped by Weekday */}
          <div className="overflow-y-auto max-h-[340px] pr-1 mb-4 space-y-3">
            {visibleWeekdayGroups.length === 0 || visibleWeekdayGroups.every(([, list]) => list.length === 0) ? (
              <div className="py-8 text-center text-sm" style={{ color: 'var(--muted)' }}>
                {selectedDayFilter === 'todos'
                  ? 'No hay envíos pendientes por imprimir. Los envíos impresos se retiran automáticamente.'
                  : `No hay envíos pendientes para ${getWeekdayLabel(selectedDayFilter)}.`}
              </div>
            ) : (
              visibleWeekdayGroups.map(([wdKey, dayOrders]) => {
                if (dayOrders.length === 0) return null;
                const weekdayLabel = getWeekdayLabel(wdKey);
                const pendingCount = dayOrders.filter((o) => !o.imp).length;

                return (
                  <div
                    key={wdKey}
                    className="rounded-xl border overflow-hidden"
                    style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}
                  >
                    {/* Day Section Header with Select Day & Print Day actions */}
                    <div
                      className="px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2"
                      style={{ borderColor: 'var(--line)', background: 'var(--surface)' }}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-extrabold" style={{ color: 'var(--ink)' }}>
                          <Calendar className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                          <span>{weekdayLabel}</span>
                        </div>
                        <p className="text-[11px] tabular-nums" style={{ color: 'var(--muted)' }}>
                          {dayOrders.length} {dayOrders.length === 1 ? 'envío' : 'envíos'}
                          {pendingCount > 0 ? ` · ${pendingCount} pendiente${pendingCount === 1 ? '' : 's'}` : ' · Todo impreso'}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleSelectDayOnly(dayOrders, weekdayLabel)}
                          className="rounded-md border px-2 py-1 text-[11px] font-bold hover:opacity-85 whitespace-nowrap shrink-0 cursor-pointer"
                          style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                          title={`Marcar solo los envíos de ${weekdayLabel}`}
                        >
                          Solo este día
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePrintDay(dayOrders)}
                          className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold text-white shadow-2xs hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
                          style={{ background: 'var(--accent)' }}
                          title={`Imprimir todas las etiquetas programadas para ${weekdayLabel}`}
                        >
                          <Printer className="h-3 w-3" />
                          <span>Imprimir día ({dayOrders.length})</span>
                        </button>
                      </div>
                    </div>

                    {/* Day's Shipments List */}
                    <ul className="divide-y px-3" style={{ borderColor: 'var(--line)' }}>
                      {dayOrders.map((p) => {
                        const orderDateStr = formatCompactOrderDate(p.fechaEnvio || p.fecha);
                        const unpaid = isOrderUnpaid(p);
                        const pendingBalance = p.saldoPendiente ?? Math.max(0, (p.total ?? 0) - (p.montoAbonado ?? 0));
                        return (
                          <li key={p.id} className="py-2.5 flex items-start gap-2.5 group">
                            <input
                              type="checkbox"
                              id={`p-${p.id}`}
                              checked={p.sel}
                              onChange={(e) => onTogglePedidoSel(p.id, e.target.checked)}
                              className="mt-1 h-4 w-4 rounded accent-emerald-600 cursor-pointer shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-baseline justify-between gap-1">
                                <label
                                  htmlFor={`p-${p.id}`}
                                  className="font-bold text-sm cursor-pointer truncate"
                                  style={{ color: 'var(--ink)' }}
                                >
                                  Pedido {p.id} · {p.d.n}
                                </label>
                                <div className="flex items-center gap-1 opacity-75 group-hover:opacity-100 transition-opacity shrink-0">
                                  <button
                                    onClick={() => {
                                      setEditingPedido(p);
                                      setIsOrderModalOpen(true);
                                    }}
                                    title="Editar dirección, fecha y pago"
                                    className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                                  >
                                    <Edit2 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    onClick={() => setPedidoToDelete(p)}
                                    title="Eliminar pedido"
                                    className="p-1 text-rose-400 hover:text-rose-600 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>

                              <p className="text-xs truncate" style={{ color: 'var(--muted)' }}>
                                {p.d.cp} {p.d.num} {p.d.cs ? `y ${p.d.cs}` : ''}, {p.d.ci}
                              </p>

                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-[11px]">
                                <span
                                  className="inline-flex items-center gap-1 font-semibold"
                                  style={{ color: p.imp ? 'var(--accent)' : 'var(--warn)' }}
                                >
                                  {p.imp ? (
                                    <>
                                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                                      <span>Impresa</span>
                                    </>
                                  ) : (
                                    <>
                                      <Clock className="h-3 w-3 shrink-0" />
                                      <span>Pendiente</span>
                                    </>
                                  )}
                                </span>
                                {orderDateStr && (
                                  <span className="tabular-nums" style={{ color: 'var(--muted)' }}>
                                    · {orderDateStr}
                                  </span>
                                )}
                                {p.total !== undefined && (
                                  <span className="font-semibold tabular-nums" style={{ color: 'var(--muted)' }}>
                                    · ${p.total.toFixed(2)}
                                  </span>
                                )}
                                <span
                                  className="inline-flex items-center gap-1 font-bold tabular-nums"
                                  style={{ color: unpaid ? 'var(--bad)' : 'var(--accent)' }}
                                >
                                  {unpaid ? (
                                    <>
                                      <AlertTriangle className="h-3 w-3 shrink-0" />
                                      <span>
                                        {p.estadoPago === 'abono'
                                          ? `Abono $${(p.montoAbonado ?? 0).toFixed(2)} · Debe $${pendingBalance.toFixed(2)}`
                                          : `Sin pagar · Debe $${pendingBalance.toFixed(2)}`}
                                      </span>
                                    </>
                                  ) : (
                                    <span>· Pago completo</span>
                                  )}
                                </span>
                                {unpaid && p.recordatorioCobroFecha && (
                                  <span className="inline-flex items-center gap-1 font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                                    <Bell className="h-3 w-3 shrink-0" />
                                    <span>Cobrar: {p.recordatorioCobroFecha}</span>
                                  </span>
                                )}
                                {p.d.ref && (
                                  <span className="truncate max-w-[140px]" style={{ color: 'var(--muted)' }}>
                                    · Ref: {p.d.ref}
                                  </span>
                                )}
                              </div>

                              {unpaid && (onRegistrarPago || onEnviarRecordatorioCobro) && (
                                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                  {onRegistrarPago && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onRegistrarPago({ pedidoId: p.id, marcarCompleto: true });
                                        setStatusMessage(`Pedido #${p.id} (${p.d.n}) marcado como pagado completo.`);
                                      }}
                                      className="rounded border px-2 py-0.5 text-[10.5px] font-bold cursor-pointer whitespace-nowrap"
                                      style={{ background: 'var(--ok-bg)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                                    >
                                      Marcar pagado completo
                                    </button>
                                  )}
                                  {onEnviarRecordatorioCobro && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onEnviarRecordatorioCobro({
                                          clienteNombre: p.d.n,
                                          telefono: p.d.t,
                                          saldoPendiente: pendingBalance,
                                          montoTotal: p.total,
                                          montoAbonado: p.montoAbonado,
                                          fechaRecordatorio: p.recordatorioCobroFecha,
                                          nota: p.recordatorioCobroNota,
                                          pedidoId: p.id,
                                        });
                                        setStatusMessage(`Recordatorio de cobro enviado por WhatsApp a ${p.d.n}.`);
                                      }}
                                      className="rounded border px-2 py-0.5 text-[10.5px] font-bold cursor-pointer whitespace-nowrap"
                                      style={{ background: 'var(--warn-bg)', borderColor: 'var(--warn)', color: 'var(--warn)' }}
                                    >
                                      Enviar recordatorio WA
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })
            )}
          </div>

          {/* Options Section */}
          <div className="space-y-3 pt-3 border-t" style={{ borderColor: 'var(--line)' }}>
            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--muted)' }}>
                Formato de etiqueta / soporte
              </label>
              <select
                id="fmt"
                value={formatoId}
                onChange={(e) => {
                  setFormatoId(e.target.value);
                  const f = FORMATOS.find((x) => x.id === e.target.value);
                  if (f && f.kind === 'sobre') {
                    setStartEtiqueta(1);
                  }
                }}
                className="w-full rounded-lg border px-3 py-2 text-xs sm:text-sm font-medium focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              >
                {FORMATOS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--muted)' }}>
                  Empezar en etiqueta
                </label>
                <input
                  type="number"
                  id="start"
                  min={1}
                  max={porPag}
                  disabled={formato.kind === 'sobre'}
                  value={startEtiqueta}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10) || 1;
                    setStartEtiqueta(Math.min(Math.max(val, 1), porPag));
                  }}
                  className="w-full rounded-lg border px-3 py-1.5 text-xs sm:text-sm font-semibold disabled:opacity-50 focus:outline-hidden"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                />
              </div>

              <div className="flex items-end pb-1.5">
                <label className="flex items-center gap-2 text-xs sm:text-sm font-semibold cursor-pointer select-none" style={{ color: 'var(--ink)' }}>
                  <input
                    type="checkbox"
                    id="frag"
                    checked={marcarFragil}
                    onChange={(e) => setMarcarFragil(e.target.checked)}
                    className="h-4 w-4 rounded accent-emerald-600"
                  />
                  <span>Marcar como frágil</span>
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--muted)' }}>
                Remitente
              </label>
              <input
                type="text"
                id="from"
                value={remitente}
                onChange={(e) => setRemitente(e.target.value)}
                className="w-full rounded-lg border px-3 py-1.5 text-xs sm:text-sm focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              />
            </div>
          </div>

          {/* Pre-Print Unpaid / Abono Warning Banner + Print Button */}
          <div className="mt-4 pt-3 space-y-2.5">
            {unpaidSelectedPedidos.length > 0 && (
              <div
                className="rounded-xl border p-3 space-y-1.5"
                style={{ background: 'var(--bad-bg)', borderColor: 'var(--bad)' }}
                role="alert"
              >
                <div className="flex items-center gap-1.5 text-xs font-extrabold" style={{ color: 'var(--bad)' }}>
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    Aviso antes de imprimir: {unpaidSelectedPedidos.length}{' '}
                    {unpaidSelectedPedidos.length === 1 ? 'cliente no ha pagado completo' : 'clientes no han pagado completo'}
                  </span>
                </div>
                <ul className="space-y-1 text-[11px]" style={{ color: 'var(--ink)' }}>
                  {unpaidSelectedPedidos.map((up) => {
                    const saldo = up.saldoPendiente ?? Math.max(0, (up.total ?? 0) - (up.montoAbonado ?? 0));
                    return (
                      <li key={up.id} className="flex items-center justify-between gap-2 tabular-nums">
                        <span className="font-bold truncate">
                          • #{up.id} {up.d.n} ({up.estadoPago === 'abono' ? `Abono $${(up.montoAbonado ?? 0).toFixed(2)}` : 'Sin pago'})
                        </span>
                        <span className="font-black shrink-0" style={{ color: 'var(--bad)' }}>
                          Debe ${saldo.toFixed(2)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <button
              id="print"
              onClick={handlePrint}
              disabled={selectedPedidos.length === 0}
              className="w-full flex items-center justify-center gap-2 rounded-lg py-2.5 px-4 text-sm font-bold text-white shadow-xs transition-opacity hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              style={{ background: unpaidSelectedPedidos.length > 0 ? 'var(--warn)' : 'var(--accent)' }}
            >
              <Printer className="h-4 w-4" />
              <span>Imprimir etiquetas ({selectedPedidos.length})</span>
            </button>

            {statusMessage && (
              <p
                id="status"
                role="status"
                className="mt-2 text-xs font-medium transition-all flex items-start gap-1"
                style={{ color: 'var(--accent)' }}
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>{statusMessage}</span>
              </p>
            )}
          </div>
        </div>

        {/* Right Column: Scaled Live Preview (approx 7 cols) */}
        <div
          className="lg:col-span-7 rounded-xl border p-4 sm:p-5 shadow-xs flex flex-col"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div>
              <h3 className="text-base font-bold flex items-center gap-1.5" style={{ color: 'var(--ink)' }}>
                <Layers className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                <span>Vista previa</span>
              </h3>
              <p className="text-xs" id="meta" style={{ color: 'var(--muted)' }}>
                {totalItems > 0
                  ? `${totalItems} ${totalItems === 1 ? 'etiqueta' : 'etiquetas'} · ${totalPaginas} ${totalPaginas === 1 ? 'página' : 'páginas'}`
                  : 'Marca al menos un pedido para ver las etiquetas.'}
              </p>
            </div>

            {/* Zoom Controls */}
            <div className="flex items-center gap-1.5 bg-slate-200 dark:bg-slate-800 rounded-lg p-1 text-xs font-extrabold border border-slate-300 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setPreviewZoom('fit')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-all ${
                  previewZoom === 'fit'
                    ? 'bg-blue-600 text-white font-black shadow-xs'
                    : 'text-slate-900 dark:text-slate-100 hover:bg-slate-300 dark:hover:bg-slate-700 font-bold'
                }`}
              >
                <Minimize2 className="h-3.5 w-3.5" />
                <span>Ajustar</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewZoom('100%')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-all ${
                  previewZoom === '100%'
                    ? 'bg-blue-600 text-white font-black shadow-xs'
                    : 'text-slate-900 dark:text-slate-100 hover:bg-slate-300 dark:hover:bg-slate-700 font-bold'
                }`}
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span>100% Real</span>
              </button>
            </div>
          </div>

          {/* Preview Canvas Stage */}
          <div
            ref={stageContainerRef}
            className="flex-1 overflow-auto rounded-lg border border-dashed p-3 min-h-[480px] flex justify-center items-start"
            style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}
          >
            <div
              className="relative transition-all duration-150"
              style={{
                width: `${formato.pw * MM * scale}px`,
                height: `${Math.max(totalPaginas, 1) * (formato.ph + 6) * MM * scale}px`,
              }}
            >
              <div
                id="pages"
                className="origin-top-left absolute left-0 top-0"
                style={{
                  transform: `scale(${scale})`,
                }}
              >
                {Array.from({ length: Math.max(totalPaginas, 1) }).map((_, pg) => (
                  <div
                    key={pg}
                    className="page print-page relative bg-white text-slate-900 shadow-md mb-[6mm] overflow-hidden"
                    style={{
                      width: `${formato.pw}mm`,
                      height: `${formato.ph}mm`,
                      color: '#111',
                    }}
                  >
                    {/* Render according to format kind: 'sobre' vs 'hoja' */}
                    {formato.kind === 'sobre' ? (
                      (() => {
                        const it = selectedPedidos[pg];
                        if (!it) return null;
                        const lines = formatAddressLines(it.d);

                        return (
                          <>
                            {/* Remitente at top-left of envelope */}
                            <div
                              className="absolute left-[8mm] top-[8mm] max-w-[105mm] leading-snug"
                              style={{ color: '#333', fontSize: `${labelMetrics.remitentePt}pt` }}
                            >
                              {remitente}
                            </div>

                            {/* Recipient at center-bottom */}
                            <div
                              className="absolute leading-[1.35] max-w-[115mm]"
                              style={{
                                left: `${formato.pw * 0.44}mm`,
                                top: `${formato.ph * 0.40}mm`,
                                fontSize: `${labelMetrics.bodyPt}pt`,
                              }}
                            >
                              <div className="font-bold mb-1" style={{ fontSize: `${labelMetrics.namePt}pt` }}>
                                {lines[0]}
                              </div>
                              {lines.slice(1).map((line, lIdx) => (
                                <div key={lIdx}>{line}</div>
                              ))}
                              {renderFragilStamp('mt-2 block w-max')}
                            </div>
                          </>
                        );
                      })()
                    ) : (
                      /* Grid of slots for A4 sheet */
                      Array.from({ length: porPag }).map((_, s) => {
                        const idx = pg * porPag + s - (effectiveStart - 1);
                        const fila = Math.floor(s / formato.cols);
                        const col = s % formato.cols;
                        const x = r2(formato.ml + col * (formato.lw + formato.gx));
                        const y = r2(formato.mt + fila * (formato.lh + formato.gy));
                        const isFull = idx >= 0 && idx < totalItems;
                        const it = isFull ? selectedPedidos[idx] : null;

                        return (
                          <div
                            key={s}
                            className={`slot print-slot absolute overflow-hidden ${
                              isFull ? 'full print-slot-full' : ''
                            }`}
                            style={{
                              left: `${x}mm`,
                              top: `${y}mm`,
                              width: `${formato.lw}mm`,
                              height: `${formato.lh}mm`,
                              border: isFull ? 'transparent' : '0.3mm dashed #BBB',
                              outline: isFull ? '0.2mm solid #E4E4E4' : 'none',
                              padding: `${labelMetrics.padYMm}mm ${labelMetrics.padXMm}mm`,
                              fontSize: `${labelMetrics.bodyPt}pt`,
                              lineHeight: 1.25,
                            }}
                          >
                            {isFull && it ? renderSheetSlotContent(it) : null}
                          </div>
                        );
                      })
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <p className="mt-3 text-xs" style={{ color: 'var(--muted)' }}>
            <strong>Nota de calibración:</strong> Las medidas corresponden a hojas de etiquetas estándar A4. Confirma el modelo físico antes de imprimir tandas grandes.
          </p>
        </div>
      </div>

      {/* Hidden Print Container specifically targeted for printing */}
      <div id="print-area" className="hidden print:block">
        {Array.from({ length: Math.max(printTotalPaginas, 1) }).map((_, pg) => (
          <div
            key={pg}
            className="print-page relative bg-white"
            style={{
              width: `${formato.pw}mm`,
              height: `${formato.ph}mm`,
            }}
          >
            {formato.kind === 'sobre' ? (
              (() => {
                const it = printTargetPedidos[pg];
                if (!it) return null;
                const lines = formatAddressLines(it.d);
                return (
                  <>
                    <div
                      className="absolute left-[8mm] top-[8mm] max-w-[105mm] leading-snug"
                      style={{ color: '#333', fontSize: `${labelMetrics.remitentePt}pt` }}
                    >
                      {remitente}
                    </div>
                    <div
                      className="absolute leading-[1.35] max-w-[115mm]"
                      style={{
                        left: `${formato.pw * 0.44}mm`,
                        top: `${formato.ph * 0.40}mm`,
                        fontSize: `${labelMetrics.bodyPt}pt`,
                      }}
                    >
                      <div className="font-bold mb-1" style={{ fontSize: `${labelMetrics.namePt}pt` }}>
                        {lines[0]}
                      </div>
                      {lines.slice(1).map((line, lIdx) => (
                        <div key={lIdx}>{line}</div>
                      ))}
                      {renderFragilStamp('mt-2 block w-max')}
                    </div>
                  </>
                );
              })()
            ) : (
              Array.from({ length: porPag }).map((_, s) => {
                const idx = pg * porPag + s - (effectiveStart - 1);
                const fila = Math.floor(s / formato.cols);
                const col = s % formato.cols;
                const x = r2(formato.ml + col * (formato.lw + formato.gx));
                const y = r2(formato.mt + fila * (formato.lh + formato.gy));
                const isFull = idx >= 0 && idx < printTotalItems;
                const it = isFull ? printTargetPedidos[idx] : null;

                if (!isFull || !it) return null;

                return (
                  <div
                    key={s}
                    className="print-slot print-slot-full absolute overflow-hidden"
                    style={{
                      left: `${x}mm`,
                      top: `${y}mm`,
                      width: `${formato.lw}mm`,
                      height: `${formato.lh}mm`,
                      padding: `${labelMetrics.padYMm}mm ${labelMetrics.padXMm}mm`,
                      fontSize: `${labelMetrics.bodyPt}pt`,
                      lineHeight: 1.25,
                    }}
                  >
                    {renderSheetSlotContent(it)}
                  </div>
                );
              })
            )}
          </div>
        ))}
      </div>

      {/* New/Edit Order Modal */}
      <OrderModal
        isOpen={isOrderModalOpen}
        onClose={() => {
          setIsOrderModalOpen(false);
          setEditingPedido(null);
        }}
        onSave={handleSaveOrderModal}
        pedido={editingPedido}
        productosDisponibles={productos}
        contactos={contactos || []}
      />

      {/* Printer Search & Connection Modal */}
      <PrinterModal
        isOpen={Boolean(printerModalTarget)}
        onClose={() => setPrinterModalTarget(null)}
        orderCount={printerModalTarget?.ids.length || 0}
        formatName={formato.name}
        onConfirmPrint={handleConfirmPrinterAndPrint}
      />

      {/* Pre-Print Unpaid Customers Warning Modal */}
      {unpaidPrintDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs">
          <div
            className="w-full max-w-lg rounded-xl border p-5 shadow-xl space-y-4 animate-in zoom-in-95 duration-100"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div className="flex items-start gap-3">
              <div
                className="h-9 w-9 rounded-lg flex items-center justify-center shrink-0"
                style={{ background: 'var(--bad-bg)', color: 'var(--bad)' }}
              >
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h4 className="text-base font-extrabold" style={{ color: 'var(--ink)' }}>
                  Clientes sin pago completo antes de imprimir
                </h4>
                <p className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
                  Los siguientes pedidos seleccionados tienen un abono parcial o están pendientes de pago:
                </p>
              </div>
            </div>

            {unpaidInDialog.length === 0 ? (
              <div className="rounded-lg border p-3 text-xs font-bold flex items-center gap-2" style={{ background: 'var(--ok-bg)', borderColor: 'var(--accent)', color: 'var(--accent)' }}>
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Todos los pedidos de este lote ya están marcados como pagados completos.</span>
              </div>
            ) : (
              <div className="rounded-xl border divide-y max-h-60 overflow-y-auto" style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}>
                {unpaidInDialog.map((u) => {
                  const saldo = u.saldoPendiente ?? Math.max(0, (u.total ?? 0) - (u.montoAbonado ?? 0));
                  return (
                    <div key={u.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-extrabold flex items-center gap-1.5" style={{ color: 'var(--ink)' }}>
                          <Wallet className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                          <span>Pedido #{u.id} · {u.d.n}</span>
                        </div>
                        <div className="text-[11px] tabular-nums mt-0.5" style={{ color: 'var(--muted)' }}>
                          Total: ${(u.total ?? 0).toFixed(2)} · Abonado: ${(u.montoAbonado ?? 0).toFixed(2)} ·{' '}
                          <strong style={{ color: 'var(--bad)' }}>Falta: ${saldo.toFixed(2)}</strong>
                          {u.recordatorioCobroFecha ? ` · Recordatorio: ${u.recordatorioCobroFecha}` : ''}
                        </div>
                      </div>

                      {onRegistrarPago && (
                        <button
                          type="button"
                          onClick={() => onRegistrarPago({ pedidoId: u.id, marcarCompleto: true })}
                          className="rounded-md border px-2.5 py-1 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                          style={{ background: 'var(--ok-bg)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                        >
                          Ya pagó completo
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--line)' }}>
              <button
                type="button"
                onClick={() => setUnpaidPrintDialog(null)}
                className="rounded-lg border px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              >
                Cancelar
              </button>

              {(() => {
                const unpaidIdsSet = new Set(unpaidInDialog.map((u) => u.id));
                const paidIds = unpaidPrintDialog.targetIds.filter((id) => !unpaidIdsSet.has(id));
                if (paidIds.length > 0 && unpaidInDialog.length > 0) {
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        const mode = unpaidPrintDialog.mode;
                        setUnpaidPrintDialog(null);
                        openPrinterSearch(paidIds, mode);
                      }}
                      className="rounded-lg px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer whitespace-nowrap"
                      style={{ background: 'var(--accent)' }}
                    >
                      Solo imprimir pagados ({paidIds.length})
                    </button>
                  );
                }
                return null;
              })()}

              <button
                type="button"
                onClick={() => {
                  const dialog = unpaidPrintDialog;
                  setUnpaidPrintDialog(null);
                  openPrinterSearch(dialog.targetIds, dialog.mode);
                }}
                className="rounded-lg px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer whitespace-nowrap"
                style={{ background: unpaidInDialog.length > 0 ? 'var(--warn)' : 'var(--accent)' }}
              >
                {unpaidInDialog.length > 0 ? 'Imprimir de todas formas' : 'Buscar impresora e imprimir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {pedidoToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div
            className="w-full max-w-md rounded-xl border p-5 shadow-xl animate-in zoom-in-95 duration-100"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <h4 className="text-base font-bold mb-2" style={{ color: 'var(--ink)' }}>
              ¿Eliminar pedido #{pedidoToDelete.id}?
            </h4>
            <p className="text-sm mb-4" style={{ color: 'var(--muted)' }}>
              Se eliminará el pedido de <strong>{pedidoToDelete.d.n}</strong> ({pedidoToDelete.d.ci}). Esta acción no se puede deshacer.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setPedidoToDelete(null)}
                className="rounded-lg border px-3.5 py-1.5 text-xs font-semibold"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  onDeletePedido(pedidoToDelete.id);
                  setPedidoToDelete(null);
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
    </section>
  );
};
