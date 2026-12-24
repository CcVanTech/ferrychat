import React, { useState, useEffect } from 'react';
import { X, Save, AlertCircle, Plus, Trash2, Search, MapPin, Check, Wallet, Bell } from 'lucide-react';
import { PedidoEnvio, Producto, ItemPedido, Contacto, DireccionContacto, EstadoPago } from '@/types';
import { getContactDirecciones } from '@/lib/constants';

interface OrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (p: PedidoEnvio | Omit<PedidoEnvio, 'id'>) => void;
  pedido?: PedidoEnvio | null;
  productosDisponibles: Producto[];
  contactos?: Contacto[];
}

export const OrderModal: React.FC<OrderModalProps> = ({
  isOpen,
  onClose,
  onSave,
  pedido,
  productosDisponibles,
  contactos = [],
}) => {
  const isEditing = Boolean(pedido);

  // Form states
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [cp, setCp] = useState('');
  const [num, setNum] = useState('');
  const [cs, setCs] = useState('');
  const [sec, setSec] = useState('');
  const [ci, setCi] = useState('Quito');
  const [pr, setPr] = useState('Pichincha');
  const [ref, setRef] = useState('');
  const [fechaEnvio, setFechaEnvio] = useState(() => new Date().toISOString().split('T')[0]);
  const [selectedAddressId, setSelectedAddressId] = useState('');

  // Payment states
  const [estadoPago, setEstadoPago] = useState<EstadoPago>('completo');
  const [montoAbonadoInput, setMontoAbonadoInput] = useState<string>('');
  const [recordatorioCobroFecha, setRecordatorioCobroFecha] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [recordatorioCobroNota, setRecordatorioCobroNota] = useState<string>('');

  // Items
  const [items, setItems] = useState<ItemPedido[]>([]);
  const [selectedSku, setSelectedSku] = useState('');
  const [selectedCant, setSelectedCant] = useState(1);
  const [productSearch, setProductSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Check for matched contact
  const matchedContact = contactos.find(
    (c) =>
      (nombre.trim().length >= 3 && c.nombre.toLowerCase().includes(nombre.trim().toLowerCase())) ||
      (telefono.trim().length >= 7 && c.telefono.replace(/\s+/g, '') === telefono.trim().replace(/\s+/g, ''))
  );
  const matchedAddresses = matchedContact ? getContactDirecciones(matchedContact) : [];

  const handleSelectContactAddress = (dir: DireccionContacto) => {
    setSelectedAddressId(dir.id);
    setCp(dir.cp || '');
    setNum(dir.num || '');
    setCs(dir.cs || '');
    setSec(dir.sec || '');
    setCi(dir.ci || 'Quito');
    setPr(dir.pr || 'Pichincha');
    setRef(dir.ref || '');
  };

  const handleSelectContactPreset = (contactId: string) => {
    const c = contactos.find((x) => x.id === contactId);
    if (!c) return;
    setNombre(c.nombre);
    setTelefono(c.telefono);
    const dirs = getContactDirecciones(c);
    if (dirs.length > 0) {
      const primary = dirs.find((d) => d.esPrincipal) || dirs[0];
      handleSelectContactAddress(primary);
    } else {
      setCp(c.direccion || '');
      setCi(c.ciudad || 'Quito');
    }
  };

  useEffect(() => {
    if (pedido) {
      setNombre(pedido.d.n);
      setTelefono(pedido.d.t);
      setCp(pedido.d.cp);
      setNum(pedido.d.num);
      setCs(pedido.d.cs);
      setSec(pedido.d.sec);
      setCi(pedido.d.ci);
      setPr(pedido.d.pr);
      setRef(pedido.d.ref);
      setFechaEnvio(pedido.fechaEnvio || pedido.fecha || new Date().toISOString().split('T')[0]);
      setItems(pedido.items || []);
      setEstadoPago(pedido.estadoPago || 'completo');
      setMontoAbonadoInput(pedido.montoAbonado !== undefined ? String(pedido.montoAbonado) : '');
      setRecordatorioCobroFecha(pedido.recordatorioCobroFecha || new Date().toISOString().split('T')[0]);
      setRecordatorioCobroNota(pedido.recordatorioCobroNota || '');
      setSelectedAddressId('');
    } else {
      setNombre('');
      setTelefono('');
      setCp('');
      setNum('');
      setCs('');
      setSec('');
      setCi('Quito');
      setPr('Pichincha');
      setRef('');
      setFechaEnvio(new Date().toISOString().split('T')[0]);
      setItems([]);
      setEstadoPago('completo');
      setMontoAbonadoInput('');
      setRecordatorioCobroFecha(new Date().toISOString().split('T')[0]);
      setRecordatorioCobroNota('');
      setSelectedAddressId('');
    }
    setError(null);
  }, [pedido, isOpen]);

  if (!isOpen) return null;

  const handleAddItem = () => {
    if (!selectedSku) return;
    const prod = productosDisponibles.find((p) => p.sku === selectedSku);
    if (!prod) return;

    const existingIndex = items.findIndex((i) => i.sku === selectedSku);
    if (existingIndex >= 0) {
      const updated = [...items];
      updated[existingIndex].cant += selectedCant;
      setItems(updated);
    } else {
      setItems([
        ...items,
        {
          sku: prod.sku,
          nombre: prod.nombre,
          cant: selectedCant,
          precio: prod.precio,
        },
      ]);
    }
    setSelectedSku('');
    setSelectedCant(1);
  };

  const handleRemoveItem = (index: number) => {
    setItems(items.filter((_, i) => i !== index));
  };

  const itemsTotal = items.reduce((sum, item) => sum + item.cant * item.precio, 0);
  const totalCalculado = items.length > 0 ? Number(itemsTotal.toFixed(2)) : Number((pedido?.total ?? 0).toFixed(2));
  const parsedAbono =
    estadoPago === 'completo'
      ? totalCalculado
      : estadoPago === 'pendiente'
      ? 0
      : Math.min(totalCalculado || 999999, Math.max(0, parseFloat(montoAbonadoInput) || 0));
  const saldoPendienteCalculado =
    estadoPago === 'completo' ? 0 : Math.max(0, Number((totalCalculado - parsedAbono).toFixed(2)));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!nombre.trim()) {
      setError('El nombre del destinatario es obligatorio.');
      return;
    }
    if (!cp.trim()) {
      setError('La calle principal es obligatoria.');
      return;
    }
    if (!ci.trim()) {
      setError('La ciudad de destino es obligatoria.');
      return;
    }
    if (estadoPago === 'abono' && totalCalculado > 0 && parsedAbono >= totalCalculado) {
      setError('Si el abono cubre el total, marca "Pago completo".');
      return;
    }

    const payload = {
      sel: pedido ? pedido.sel : true,
      imp: pedido ? pedido.imp : false,
      fecha: pedido?.fecha || new Date().toISOString().split('T')[0],
      fechaEnvio: fechaEnvio || pedido?.fecha || new Date().toISOString().split('T')[0],
      estado: pedido?.estado || ('pendiente' as const),
      total: totalCalculado,
      estadoPago,
      montoAbonado: estadoPago === 'completo' ? totalCalculado : Number(parsedAbono.toFixed(2)),
      saldoPendiente: estadoPago === 'completo' ? 0 : saldoPendienteCalculado,
      recordatorioCobroFecha: estadoPago === 'completo' ? undefined : recordatorioCobroFecha || undefined,
      recordatorioCobroNota: estadoPago === 'completo' ? undefined : recordatorioCobroNota.trim() || undefined,
      recordatorioEnviado: pedido?.recordatorioEnviado || false,
      items,
      d: {
        n: nombre.trim(),
        t: telefono.trim(),
        cp: cp.trim(),
        num: num.trim(),
        cs: cs.trim(),
        sec: sec.trim(),
        ci: ci.trim(),
        pr: pr.trim(),
        ref: ref.trim(),
      },
    };

    if (isEditing && pedido) {
      onSave({
        ...payload,
        id: pedido.id,
      });
    } else {
      onSave(payload);
    }

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        className="w-full max-w-xl rounded-xl border p-6 shadow-xl animate-in zoom-in-95 duration-150 max-h-[92vh] overflow-y-auto"
        style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
      >
        <div className="flex items-center justify-between border-b pb-3 mb-4" style={{ borderColor: 'var(--line)' }}>
          <h3 className="text-lg font-bold" style={{ color: 'var(--ink)' }}>
            {isEditing ? `Editar pedido #${pedido?.id}` : 'Nuevo pedido para envío'}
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
          {/* Quick Contact Selector */}
          {contactos.length > 0 && !isEditing && (
            <div className="flex items-center gap-2 p-2 rounded-lg border text-xs" style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}>
              <span className="font-bold flex items-center gap-1 shrink-0" style={{ color: 'var(--ink)' }}>
                <MapPin className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Cargar contacto:</span>
              </span>
              <select
                onChange={(e) => {
                  if (e.target.value) handleSelectContactPreset(e.target.value);
                }}
                className="rounded border px-2 py-1 text-xs font-semibold focus:outline-hidden flex-1 truncate cursor-pointer"
                style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                defaultValue=""
              >
                <option value="">-- Autocompletar con cliente registrado --</option>
                {contactos.map((c) => {
                  const dirs = getContactDirecciones(c);
                  return (
                    <option key={c.id} value={c.id}>
                      {c.nombre} ({c.telefono}) - {dirs.length} dir.
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                Nombre del destinatario *
              </label>
              <input
                type="text"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej.: María Pérez"
                className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                Teléfono de contacto
              </label>
              <input
                type="text"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                placeholder="Ej.: 0991234567"
                className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              />
            </div>
          </div>

          {/* Contact saved addresses selector */}
          {matchedAddresses.length > 0 && (
            <div className="rounded-lg border p-2.5 space-y-2" style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}>
              <div className="flex items-center justify-between text-xs font-bold" style={{ color: 'var(--ink)' }}>
                <span className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Direcciones registradas para {matchedContact?.nombre} ({matchedAddresses.length}):</span>
                </span>
                <span className="text-[10px]" style={{ color: 'var(--muted)' }}>
                  Elegir dirección
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {matchedAddresses.map((dir) => {
                  const isSelected = selectedAddressId === dir.id;
                  return (
                    <button
                      key={dir.id}
                      type="button"
                      onClick={() => handleSelectContactAddress(dir)}
                      className={`p-2 rounded-lg border text-left transition-all text-xs cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-50 dark:bg-emerald-950/70 border-emerald-500 ring-1 ring-emerald-500 font-bold shadow-2xs'
                          : 'border-slate-300 dark:border-slate-700 bg-surface hover:bg-black/5 dark:hover:bg-white/5'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="flex items-center gap-1 font-bold text-xs" style={{ color: 'var(--ink)' }}>
                          {dir.esPrincipal && <span className="text-amber-500">⭐</span>}
                          <span>{dir.etiqueta || 'Dirección'}</span>
                        </span>
                        {isSelected && (
                          <span className="text-[9.5px] px-1.5 py-0.2 rounded font-black bg-emerald-600 text-white flex items-center gap-0.5">
                            <Check className="h-2.5 w-2.5" /> Seleccionada
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] line-clamp-1 mt-0.5 font-medium" style={{ color: 'var(--ink)' }}>
                        {dir.cp} {dir.num || ''} {dir.cs ? `y ${dir.cs}` : ''}
                      </p>
                      <p className="text-[10.5px] font-bold text-emerald-700 dark:text-emerald-400">
                        {dir.sec ? `${dir.sec}, ` : ''}{dir.ci}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                Calle principal *
              </label>
              <input
                type="text"
                value={cp}
                onChange={(e) => setCp(e.target.value)}
                placeholder="Ej.: Av. Amazonas"
                className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                Número / Lote
              </label>
              <input
                type="text"
                value={num}
                onChange={(e) => setNum(e.target.value)}
                placeholder="Ej.: N34-12"
                className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                Calle secundaria / Intersección
              </label>
              <input
                type="text"
                value={cs}
                onChange={(e) => setCs(e.target.value)}
                placeholder="Ej.: Av. Atahualpa"
                className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                Sector / Barrio / Urbanización
              </label>
              <input
                type="text"
                value={sec}
                onChange={(e) => setSec(e.target.value)}
                placeholder="Ej.: La Carolina"
                className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                Ciudad *
              </label>
              <input
                type="text"
                value={ci}
                onChange={(e) => setCi(e.target.value)}
                placeholder="Ej.: Quito"
                className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                Provincia
              </label>
              <input
                type="text"
                value={pr}
                onChange={(e) => setPr(e.target.value)}
                placeholder="Ej.: Pichincha"
                className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                Referencia de entrega
              </label>
              <input
                type="text"
                value={ref}
                onChange={(e) => setRef(e.target.value)}
                placeholder="Ej.: Edificio azul, frente a la farmacia"
                className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                Día programado de envío *
              </label>
              <input
                type="date"
                value={fechaEnvio}
                onChange={(e) => setFechaEnvio(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-sm font-semibold focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                required
              />
            </div>
          </div>

          {/* Product Items Section with Search */}
          <div className="rounded-lg border p-3 space-y-2" style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}>
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold" style={{ color: 'var(--ink)' }}>
                Productos incluidos en el envío (opcional)
              </label>
              <span className="text-[11px] font-medium" style={{ color: 'var(--muted)' }}>
                {productosDisponibles.length} disponibles
              </span>
            </div>

            {/* Buscador de productos por SKU o nombre */}
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Buscar por código (SKU) o nombre del producto..."
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                className="w-full rounded-lg border pl-8 pr-7 py-1.5 text-xs font-medium focus:outline-hidden"
                style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              />
              {productSearch && (
                <button
                  type="button"
                  onClick={() => setProductSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            {/* Selector de producto filtrado */}
            {(() => {
              const filteredList = productosDisponibles.filter((prod) => {
                if (!productSearch.trim()) return true;
                const q = productSearch.toLowerCase();
                return prod.sku.toLowerCase().includes(q) || prod.nombre.toLowerCase().includes(q);
              });

              return (
                <div className="flex gap-2">
                  <select
                    value={selectedSku}
                    onChange={(e) => setSelectedSku(e.target.value)}
                    className="flex-1 rounded-lg border px-2.5 py-1.5 text-xs focus:outline-hidden cursor-pointer"
                    style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                  >
                    <option value="">
                      {productSearch.trim()
                        ? `-- ${filteredList.length} producto(s) coincidentes --`
                        : 'Seleccionar producto del inventario...'}
                    </option>
                    {filteredList.map((prod) => (
                      <option key={prod.id} value={prod.sku}>
                        {prod.sku} · {prod.nombre} (${prod.precio.toFixed(2)}) - Stock: {prod.stock}
                      </option>
                    ))}
                  </select>

                  <input
                    type="number"
                    min="1"
                    value={selectedCant}
                    onChange={(e) => setSelectedCant(parseInt(e.target.value, 10) || 1)}
                    className="w-16 rounded-lg border px-2 py-1.5 text-xs text-center focus:outline-hidden"
                    style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                  />

                  <button
                    type="button"
                    onClick={handleAddItem}
                    disabled={!selectedSku}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer shadow-xs"
                    style={{ background: 'var(--accent)' }}
                    title="Agregar producto"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              );
            })()}

            {items.length > 0 ? (
              <ul className="divide-y text-xs" style={{ borderColor: 'var(--line)' }}>
                {items.map((it, idx) => (
                  <li key={idx} className="flex items-center justify-between py-1.5">
                    <span style={{ color: 'var(--ink)' }}>
                      <strong>{it.cant}x</strong> {it.nombre} (${(it.cant * it.precio).toFixed(2)})
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveItem(idx)}
                      className="text-rose-500 hover:text-rose-700 p-0.5"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[11px]" style={{ color: 'var(--muted)' }}>
                No has agregado productos a este pedido.
              </p>
            )}
          </div>

          {/* Payment Classification Section */}
          <div className="rounded-lg border p-3 space-y-2.5" style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}>
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold flex items-center gap-1.5" style={{ color: 'var(--ink)' }}>
                <Wallet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Estado de pago del envío</span>
              </label>
              <span className="text-xs font-black tabular-nums" style={{ color: 'var(--ink)' }}>
                Total: ${totalCalculado.toFixed(2)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {([
                { key: 'completo', label: 'Pago completo' },
                { key: 'abono', label: 'Solo abono' },
                { key: 'pendiente', label: 'Sin pagar' },
              ] as const).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setEstadoPago(opt.key)}
                  className={`rounded-lg border py-1.5 px-2 text-xs font-bold cursor-pointer transition-colors ${
                    estadoPago === opt.key ? 'ring-1 ring-emerald-500' : ''
                  }`}
                  style={{
                    background:
                      estadoPago === opt.key
                        ? opt.key === 'completo'
                          ? 'var(--ok-bg)'
                          : opt.key === 'abono'
                          ? 'var(--warn-bg)'
                          : 'var(--bad-bg)'
                        : 'var(--surface)',
                    borderColor:
                      estadoPago === opt.key
                        ? opt.key === 'completo'
                          ? 'var(--accent)'
                          : opt.key === 'abono'
                          ? 'var(--warn)'
                          : 'var(--bad)'
                        : 'var(--line)',
                    color:
                      estadoPago === opt.key
                        ? opt.key === 'completo'
                          ? 'var(--accent)'
                          : opt.key === 'abono'
                          ? 'var(--warn)'
                          : 'var(--bad)'
                        : 'var(--ink)',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {estadoPago !== 'completo' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {estadoPago === 'abono' && (
                  <div>
                    <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--ink)' }}>
                      Abono recibido ($ USD)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={montoAbonadoInput}
                      onChange={(e) => setMontoAbonadoInput(e.target.value)}
                      placeholder="0.00"
                      className="w-full rounded-lg border px-2.5 py-1.5 text-xs font-bold tabular-nums focus:outline-hidden"
                      style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                    />
                  </div>
                )}

                <div className={estadoPago === 'pendiente' ? 'sm:col-span-2' : ''}>
                  <label className="block text-[11px] font-bold mb-1 flex items-center gap-1" style={{ color: 'var(--ink)' }}>
                    <Bell className="h-3 w-3 text-amber-600" />
                    <span>Recordatorio de cobro</span>
                  </label>
                  <input
                    type="date"
                    value={recordatorioCobroFecha}
                    onChange={(e) => setRecordatorioCobroFecha(e.target.value)}
                    className="w-full rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus:outline-hidden"
                    style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                  />
                </div>

                <div className="sm:col-span-2">
                  <input
                    type="text"
                    value={recordatorioCobroNota}
                    onChange={(e) => setRecordatorioCobroNota(e.target.value)}
                    placeholder="Nota de cobro (ej.: Cobrar saldo antes de enviar)"
                    className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-hidden"
                    style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                  />
                </div>

                <div className="sm:col-span-2 flex items-center justify-between text-xs font-bold pt-1 border-t" style={{ borderColor: 'var(--line)' }}>
                  <span style={{ color: 'var(--warn)' }}>Saldo pendiente por cobrar:</span>
                  <span className="tabular-nums font-black" style={{ color: 'var(--bad)' }}>
                    ${saldoPendienteCalculado.toFixed(2)} USD
                  </span>
                </div>
              </div>
            )}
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
              <span>{isEditing ? 'Guardar cambios' : 'Crear pedido'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
