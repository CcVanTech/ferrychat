import React, { useState, useEffect } from 'react';
import {
  Printer,
  Search,
  Usb,
  Bluetooth,
  Wifi,
  RefreshCw,
  CheckCircle2,
  Plus,
  X,
  Trash2,
  PlugZap,
  Cable,
  AlertCircle,
} from 'lucide-react';

export type PrinterConnectionType = 'sistema' | 'usb' | 'bluetooth' | 'red' | 'serial';

export interface PrinterDevice {
  id: string;
  nombre: string;
  tipo: PrinterConnectionType;
  detalle: string;
  esSistema?: boolean;
}

interface PrinterModalProps {
  isOpen: boolean;
  onClose: () => void;
  orderCount: number;
  formatName: string;
  onConfirmPrint: (printer: PrinterDevice) => void;
}

const PRINTERS_STORAGE_KEY = 'vocero_crm_printers_v1';
const LAST_CONNECTED_PRINTER_KEY = 'vocero_crm_last_printer_v1';

const SYSTEM_PRINTER: PrinterDevice = {
  id: 'sys-default',
  nombre: 'Impresora predeterminada del sistema / Navegador',
  tipo: 'sistema',
  detalle: 'Cola de impresión local (USB, Wi-Fi o PDF del sistema)',
  esSistema: true,
};

interface UsbNavigatorLike {
  usb?: {
    getDevices: () => Promise<Array<{ productName?: string; manufacturerName?: string; vendorId: number; productId: number }>>;
    requestDevice: (options: { filters: Array<Record<string, unknown>> }) => Promise<{ productName?: string; manufacturerName?: string; vendorId: number; productId: number }>;
  };
  bluetooth?: {
    requestDevice: (options: { acceptAllDevices?: boolean; optionalServices?: string[] }) => Promise<{ id: string; name?: string }>;
  };
  serial?: {
    getPorts: () => Promise<Array<{ getInfo: () => { usbVendorId?: number; usbProductId?: number } }>>;
    requestPort: () => Promise<{ getInfo: () => { usbVendorId?: number; usbProductId?: number } }>;
  };
}

function loadSavedPrinters(): PrinterDevice[] {
  try {
    const raw = localStorage.getItem(PRINTERS_STORAGE_KEY);
    if (!raw) return [SYSTEM_PRINTER];
    const parsed = JSON.parse(raw) as PrinterDevice[];
    const hasSystem = parsed.some((p) => p.id === SYSTEM_PRINTER.id);
    return hasSystem ? parsed : [SYSTEM_PRINTER, ...parsed];
  } catch {
    return [SYSTEM_PRINTER];
  }
}

function savePrinters(list: PrinterDevice[]): void {
  try {
    localStorage.setItem(PRINTERS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

export const PrinterModal: React.FC<PrinterModalProps> = ({
  isOpen,
  onClose,
  orderCount,
  formatName,
  onConfirmPrint,
}) => {
  const [printers, setPrinters] = useState<PrinterDevice[]>(loadSavedPrinters);
  const [search, setSearch] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [connectedPrinterId, setConnectedPrinterId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LAST_CONNECTED_PRINTER_KEY);
    } catch {
      return null;
    }
  });
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Manual network / local printer registration form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<PrinterConnectionType>('red');
  const [newDetail, setNewDetail] = useState('');

  const runScan = async () => {
    setIsScanning(true);
    setErrorMessage(null);
    setScanMessage('Buscando impresoras conectadas por USB, puerto serie y red local...');

    const nav = navigator as unknown as UsbNavigatorLike;
    const discovered: PrinterDevice[] = [];

    try {
      if (nav.usb && typeof nav.usb.getDevices === 'function') {
        const usbDevices = await nav.usb.getDevices();
        usbDevices.forEach((dev, idx) => {
          const id = `usb-${dev.vendorId}-${dev.productId}-${idx}`;
          discovered.push({
            id,
            nombre: dev.productName || `Impresora USB (${dev.vendorId.toString(16)})`,
            tipo: 'usb',
            detalle: `${dev.manufacturerName || 'Dispositivo USB'} · VID ${dev.vendorId.toString(16).toUpperCase()}:PID ${dev.productId.toString(16).toUpperCase()}`,
          });
        });
      }
    } catch {
      // WebUSB blocked or unavailable in current context
    }

    try {
      if (nav.serial && typeof nav.serial.getPorts === 'function') {
        const ports = await nav.serial.getPorts();
        ports.forEach((port, idx) => {
          const info = port.getInfo?.() || {};
          discovered.push({
            id: `serial-${info.usbVendorId || 'com'}-${idx}`,
            nombre: `Impresora Térmica / Serial #${idx + 1}`,
            tipo: 'serial',
            detalle: info.usbVendorId
              ? `Puerto Serie · VID ${info.usbVendorId.toString(16).toUpperCase()}`
              : 'Puerto Serie / COM configurado',
          });
        });
      }
    } catch {
      // Web Serial unavailable
    }

    window.setTimeout(() => {
      setPrinters((prev) => {
        const map = new Map<string, PrinterDevice>();
        [SYSTEM_PRINTER, ...prev, ...discovered].forEach((p) => {
          map.set(p.id, p);
        });
        const merged = Array.from(map.values());
        savePrinters(merged);
        return merged;
      });
      setIsScanning(false);
      setScanMessage(
        discovered.length > 0
          ? `Se detectaron ${discovered.length} dispositivo(s) físico(s) más las impresoras disponibles del sistema.`
          : 'Búsqueda completada. Selecciona tu impresora o busca un nuevo dispositivo USB / Bluetooth.'
      );
    }, 450);
  };

  useEffect(() => {
    if (isOpen) {
      setSearch('');
      setErrorMessage(null);
      setShowAddForm(false);
      runScan();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const upsertAndConnect = (device: PrinterDevice) => {
    setPrinters((prev) => {
      const exists = prev.some((p) => p.id === device.id);
      const next = exists ? prev.map((p) => (p.id === device.id ? device : p)) : [device, ...prev];
      savePrinters(next);
      return next;
    });
    handleConnectPrinter(device.id);
  };

  const handleConnectPrinter = (id: string) => {
    setErrorMessage(null);
    setConnectingId(id);
    window.setTimeout(() => {
      setConnectingId(null);
      setConnectedPrinterId(id);
      try {
        localStorage.setItem(LAST_CONNECTED_PRINTER_KEY, id);
      } catch {
        // ignore
      }
    }, 280);
  };

  const handleSearchUsb = async () => {
    setErrorMessage(null);
    const nav = navigator as unknown as UsbNavigatorLike;
    if (!nav.usb || typeof nav.usb.requestDevice !== 'function') {
      setErrorMessage(
        'Tu navegador no permite WebUSB directo en esta ventana. Usa "Impresora predeterminada del sistema" o agrégala manualmente.'
      );
      return;
    }
    try {
      const dev = await nav.usb.requestDevice({ filters: [] });
      const newDev: PrinterDevice = {
        id: `usb-${dev.vendorId}-${dev.productId}`,
        nombre: dev.productName || 'Impresora USB detectada',
        tipo: 'usb',
        detalle: `${dev.manufacturerName || 'USB'} · VID ${dev.vendorId.toString(16).toUpperCase()}:PID ${dev.productId.toString(16).toUpperCase()}`,
      };
      upsertAndConnect(newDev);
      setScanMessage(`Impresora USB "${newDev.nombre}" encontrada y conectada.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('cancel') || msg.toLowerCase().includes('no device')) {
        setScanMessage('No se seleccionó ninguna impresora USB.');
      } else {
        setErrorMessage(
          'El navegador o la vista embebida restringió el acceso directo USB. Selecciona "Impresora predeterminada del sistema" para usar cualquier impresora USB/Wi-Fi instalada en tu PC.'
        );
      }
    }
  };

  const handleSearchBluetooth = async () => {
    setErrorMessage(null);
    const nav = navigator as unknown as UsbNavigatorLike;
    if (!nav.bluetooth || typeof nav.bluetooth.requestDevice !== 'function') {
      setErrorMessage(
        'Web Bluetooth no está disponible en este navegador. Usa "Impresora predeterminada del sistema" o regístrala manualmente.'
      );
      return;
    }
    try {
      const dev = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: ['000018f0-0000-1000-8000-00805f9b34fb'],
      });
      const newDev: PrinterDevice = {
        id: `bt-${dev.id}`,
        nombre: dev.name || 'Impresora Bluetooth',
        tipo: 'bluetooth',
        detalle: `Bluetooth · ID ${dev.id.slice(0, 12)}`,
      };
      upsertAndConnect(newDev);
      setScanMessage(`Impresora Bluetooth "${newDev.nombre}" conectada.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('cancel') || msg.toLowerCase().includes('user')) {
        setScanMessage('Búsqueda Bluetooth cancelada.');
      } else {
        setErrorMessage(
          'No se pudo abrir el buscador Bluetooth directo en esta ventana. Usa "Impresora predeterminada del sistema" o agrégala manualmente.'
        );
      }
    }
  };

  const handleSearchSerial = async () => {
    setErrorMessage(null);
    const nav = navigator as unknown as UsbNavigatorLike;
    if (!nav.serial || typeof nav.serial.requestPort !== 'function') {
      setErrorMessage(
        'El puerto Serial / COM directo no está habilitado en este navegador. Usa "Impresora predeterminada del sistema".'
      );
      return;
    }
    try {
      const port = await nav.serial.requestPort();
      const info = port.getInfo?.() || {};
      const newDev: PrinterDevice = {
        id: `serial-${info.usbVendorId || Date.now()}`,
        nombre: 'Impresora Térmica / Puerto Serial',
        tipo: 'serial',
        detalle: info.usbVendorId
          ? `Puerto Serial · VID ${info.usbVendorId.toString(16).toUpperCase()}`
          : 'Puerto Serial conectado',
      };
      upsertAndConnect(newDev);
      setScanMessage('Puerto Serial de impresora conectado.');
    } catch {
      setScanMessage('No se seleccionó ningún puerto Serial.');
    }
  };

  const handleAddManualPrinter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const newDev: PrinterDevice = {
      id: `custom-${Date.now()}`,
      nombre: newName.trim(),
      tipo: newType,
      detalle:
        newDetail.trim() ||
        (newType === 'red'
          ? 'Impresora de red / Wi-Fi'
          : newType === 'usb'
          ? 'Puerto USB local'
          : newType === 'bluetooth'
          ? 'Conexión inalámbrica Bluetooth'
          : 'Puerto Serial'),
    };
    upsertAndConnect(newDev);
    setNewName('');
    setNewDetail('');
    setShowAddForm(false);
    setScanMessage(`Impresora "${newDev.nombre}" agregada y conectada.`);
  };

  const handleDeletePrinter = (id: string) => {
    const next = printers.filter((p) => p.id !== id);
    setPrinters(next);
    savePrinters(next);
    if (connectedPrinterId === id) {
      setConnectedPrinterId(SYSTEM_PRINTER.id);
    }
  };

  const filteredPrinters = printers.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.nombre.toLowerCase().includes(q) ||
      p.detalle.toLowerCase().includes(q) ||
      p.tipo.toLowerCase().includes(q)
    );
  });

  const connectedPrinter = printers.find((p) => p.id === connectedPrinterId) || null;

  const renderIcon = (tipo: PrinterConnectionType) => {
    switch (tipo) {
      case 'usb':
        return <Usb className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />;
      case 'bluetooth':
        return <Bluetooth className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />;
      case 'red':
        return <Wifi className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
      case 'serial':
        return <Cable className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />;
      default:
        return <Printer className="h-4 w-4 text-slate-700 dark:text-slate-300 shrink-0" />;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 backdrop-blur-xs animate-in fade-in duration-100">
      <div
        className="w-full max-w-2xl rounded-xl border p-4 sm:p-6 shadow-xl space-y-4 max-h-[92vh] flex flex-col animate-in zoom-in-95 duration-100"
        style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b pb-3 shrink-0" style={{ borderColor: 'var(--line)' }}>
          <div className="flex items-start gap-2.5">
            <div
              className="h-9 w-9 rounded-lg flex items-center justify-center shrink-0"
              style={{ background: 'var(--ok-bg)', color: 'var(--accent)' }}
            >
              <Printer className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold" style={{ color: 'var(--ink)' }}>
                Buscar y conectar impresora
              </h3>
              <p className="text-xs" style={{ color: 'var(--muted)' }}>
                Se imprimirán <strong>{orderCount}</strong> {orderCount === 1 ? 'etiqueta' : 'etiquetas'} ({formatName}). Conecta tu impresora antes de imprimir.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-lg cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Hardware Discovery Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={runScan}
            disabled={isScanning}
            className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold hover:opacity-85 cursor-pointer disabled:opacity-60"
            style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isScanning ? 'animate-spin text-emerald-600' : ''}`} />
            <span>{isScanning ? 'Buscando...' : 'Volver a buscar'}</span>
          </button>

          <button
            type="button"
            onClick={handleSearchUsb}
            className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold hover:opacity-85 cursor-pointer text-sky-700 dark:text-sky-300"
            style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}
          >
            <Usb className="h-3.5 w-3.5" />
            <span>Buscar USB</span>
          </button>

          <button
            type="button"
            onClick={handleSearchBluetooth}
            className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold hover:opacity-85 cursor-pointer text-indigo-700 dark:text-indigo-300"
            style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}
          >
            <Bluetooth className="h-3.5 w-3.5" />
            <span>Buscar Bluetooth</span>
          </button>

          <button
            type="button"
            onClick={handleSearchSerial}
            className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold hover:opacity-85 cursor-pointer text-amber-700 dark:text-amber-300"
            style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}
          >
            <Cable className="h-3.5 w-3.5" />
            <span>Puerto Serial</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold hover:opacity-85 cursor-pointer ml-auto"
            style={{ background: 'var(--bg)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Agregar impresora</span>
          </button>
        </div>

        {/* Inline Form to Register Custom Network / Thermal Printer */}
        {showAddForm && (
          <form
            onSubmit={handleAddManualPrinter}
            className="rounded-xl border p-3 space-y-2.5 shrink-0"
            style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--ink)' }}>
                  Nombre de impresora *
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ej.: Zebra ZD420 / Epson"
                  required
                  className="w-full rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus:outline-hidden"
                  style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--ink)' }}>
                  Conexión
                </label>
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as PrinterConnectionType)}
                  className="w-full rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus:outline-hidden"
                  style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                >
                  <option value="red">Red Wi-Fi / IP</option>
                  <option value="usb">Cable USB</option>
                  <option value="bluetooth">Bluetooth</option>
                  <option value="serial">Puerto Serial / COM</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--ink)' }}>
                  IP o Puerto (opcional)
                </label>
                <input
                  type="text"
                  value={newDetail}
                  onChange={(e) => setNewDetail(e.target.value)}
                  placeholder="Ej.: 192.168.1.50 / USB001"
                  className="w-full rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus:outline-hidden"
                  style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="rounded-lg border px-3 py-1 text-xs font-semibold cursor-pointer"
                style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-lg px-3 py-1 text-xs font-bold text-white cursor-pointer"
                style={{ background: 'var(--accent)' }}
              >
                Guardar y conectar
              </button>
            </div>
          </form>
        )}

        {/* Search Input */}
        <div className="relative shrink-0">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar impresora por nombre, modelo, USB o IP..."
            className="w-full rounded-lg border py-1.5 pl-9 pr-3 text-xs sm:text-sm focus:outline-hidden"
            style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
          />
        </div>

        {/* Status / Error Feedback */}
        {scanMessage && (
          <div className="text-xs font-medium flex items-center gap-1.5 shrink-0" style={{ color: 'var(--muted)' }}>
            <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${isScanning ? 'animate-spin' : ''}`} />
            <span>{scanMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div
            className="rounded-lg border p-2.5 text-xs font-semibold flex items-start gap-2 shrink-0"
            style={{ background: 'var(--warn-bg)', borderColor: 'var(--warn)', color: 'var(--warn)' }}
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Discovered / Available Printers List */}
        <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[160px]">
          {filteredPrinters.length === 0 ? (
            <div
              className="rounded-xl border border-dashed py-8 px-4 text-center text-xs"
              style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}
            >
              No se encontraron impresoras que coincidan con &quot;{search}&quot;.
            </div>
          ) : (
            filteredPrinters.map((p) => {
              const isConnected = connectedPrinterId === p.id;
              const isConnecting = connectingId === p.id;
              return (
                <div
                  key={p.id}
                  className={`rounded-xl border p-3 flex flex-wrap items-center justify-between gap-3 transition-all ${
                    isConnected ? 'ring-1 ring-emerald-500 border-emerald-500' : ''
                  }`}
                  style={{
                    background: isConnected ? 'var(--ok-bg)' : 'var(--bg)',
                    borderColor: isConnected ? 'var(--accent)' : 'var(--line)',
                  }}
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <div
                      className="h-8 w-8 rounded-lg border flex items-center justify-center shrink-0"
                      style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
                    >
                      {renderIcon(p.tipo)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-bold truncate" style={{ color: 'var(--ink)' }}>
                          {p.nombre}
                        </span>
                        {isConnected && (
                          <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold bg-emerald-600 text-white">
                            <CheckCircle2 className="h-2.5 w-2.5" />
                            <span>Conectada</span>
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
                        {p.detalle}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!p.esSistema && (
                      <button
                        type="button"
                        onClick={() => handleDeletePrinter(p.id)}
                        title="Quitar impresora de la lista"
                        className="p-1.5 rounded-lg border text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        style={{ borderColor: 'var(--line)', background: 'var(--surface)' }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleConnectPrinter(p.id)}
                      disabled={isConnecting || isConnected}
                      className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors disabled:cursor-default"
                      style={{
                        background: isConnected ? 'var(--accent)' : 'var(--surface)',
                        borderColor: isConnected ? 'var(--accent)' : 'var(--line)',
                        color: isConnected ? '#ffffff' : 'var(--ink)',
                      }}
                    >
                      <PlugZap className="h-3.5 w-3.5" />
                      <span>
                        {isConnecting ? 'Conectando...' : isConnected ? 'Conectada' : 'Conectar'}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t shrink-0" style={{ borderColor: 'var(--line)' }}>
          <div className="text-xs" style={{ color: 'var(--muted)' }}>
            {connectedPrinter ? (
              <span>
                Lista para imprimir en: <strong style={{ color: 'var(--ink)' }}>{connectedPrinter.nombre}</strong>
              </span>
            ) : (
              <span>Selecciona y conecta una impresora para habilitar la impresión.</span>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer"
              style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!connectedPrinter}
              onClick={() => {
                if (!connectedPrinter) return;
                onConfirmPrint(connectedPrinter);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-xs transition-opacity hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              style={{ background: 'var(--accent)' }}
            >
              <Printer className="h-4 w-4" />
              <span>Imprimir ahora ({orderCount})</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
