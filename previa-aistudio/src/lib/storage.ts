import {
  Producto,
  Movimiento,
  PedidoEnvio,
  Contacto,
  Lead,
  Conversacion,
  TipoMovimiento,
  ClasificacionCliente,
  MensajeMasivo,
  EvaluacionLab,
  BrandConfig,
  WhatsAppTemplate,
  TeamMember,
  DireccionContacto,
  OpcionLaboratorio,
  OrganizacionInventario,
  Promocion,
} from '@/types';
import {
  INITIAL_PRODUCTOS,
  INITIAL_PEDIDOS,
  INITIAL_CONTACTOS,
  INITIAL_LEADS,
  INITIAL_CONVERSACIONES,
  INITIAL_OPCIONES_LAB,
  INITIAL_ORG_INVENTARIO,
  INITIAL_PROMOCIONES,
  DEFAULT_REMITENTE,
} from './constants';

const KEYS = {
  PRODUCTOS: 'vocero_crm_productos_v1',
  MOVIMIENTOS: 'vocero_crm_movimientos_v1',
  PEDIDOS: 'vocero_crm_pedidos_v1',
  CONTACTOS: 'vocero_crm_contactos_v1',
  LEADS: 'vocero_crm_leads_v1',
  CONVERSACIONES: 'vocero_crm_conversaciones_v1',
  LABEL_OPTS: 'vocero_crm_label_opts_v1',
  THEME: 'vocero_crm_theme_v1',
  MENSAJES_MASIVOS: 'vocero_crm_mensajes_masivos_v1',
  EVALUACIONES_LAB: 'vocero_crm_evaluaciones_lab_v1',
  WHATSAPP_CONFIG: 'vocero_crm_whatsapp_config_v1',
  OPCIONES_LAB: 'vocero_crm_opciones_lab_v1',
  ORG_INVENTARIO: 'vocero_crm_org_inventario_v1',
  PROMOCIONES: 'vocero_crm_promociones_v1',
  SEED_4EJEMPLOS: 'vocero_crm_seed_4ejemplos_v1',
};

export interface LabelOptions {
  formatoId: string;
  startEtiqueta: number;
  marcarFragil: boolean;
  remitente: string;
}

// Initial movements based on initial inventory
const INITIAL_MOVIMIENTOS: Movimiento[] = [
  {
    id: 'mov-1',
    sku: 'PIN-BLA',
    nombre: 'Pintura látex blanca, galón',
    tipo: 'Entrada',
    signo: 1,
    cant: 10,
    motivo: 'Compra a proveedor Pinturas Cóndor',
    quedan: 7,
    fecha: '2026-10-21 09:15',
    timestamp: Date.now() - 3600000 * 2,
  },
  {
    id: 'mov-2',
    sku: 'TAL-600',
    nombre: 'Taladro percutor 600 W',
    tipo: 'Salida',
    signo: -1,
    cant: 2,
    motivo: 'Venta pedido #1043 y despacho taller',
    quedan: 0,
    fecha: '2026-10-20 16:30',
    timestamp: Date.now() - 3600000 * 18,
  },
  {
    id: 'mov-3',
    sku: 'MAR-016',
    nombre: 'Martillo de carpintero 16 oz',
    tipo: 'Ajuste',
    signo: 1,
    cant: 4,
    motivo: 'Conteo físico de bodega fin de mes',
    quedan: 24,
    fecha: '2026-10-19 11:00',
    timestamp: Date.now() - 3600000 * 48,
  },
];

// Helper to safely read from localStorage
function readStorage<T>(key: string, defaultValue: T): T {
  if (typeof window === 'undefined') return defaultValue;
  try {
    const item = localStorage.getItem(key);
    return item ? (JSON.parse(item) as T) : defaultValue;
  } catch (e) {
    console.error(`Error reading ${key} from storage:`, e);
    return defaultValue;
  }
}

// Helper to safely write to localStorage
function writeStorage<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.error(`Error writing ${key} to storage:`, e);
  }
}

export function isOrderUnpaid(p?: Pick<PedidoEnvio, 'estadoPago' | 'saldoPendiente'> | null): boolean {
  if (!p) return false;
  return p.estadoPago === 'abono' || p.estadoPago === 'pendiente' || (p.saldoPendiente ?? 0) > 0.009;
}

export function isLeadUnpaid(l?: Pick<Lead, 'estadoPago' | 'saldoPendiente'> | null): boolean {
  if (!l) return false;
  return l.estadoPago === 'abono' || l.estadoPago === 'pendiente' || (l.saldoPendiente ?? 0) > 0.009;
}

export function ensureExampleClientsSeeded(): void {
  if (typeof window === 'undefined') return;
  try {
    if (localStorage.getItem(KEYS.SEED_4EJEMPLOS) === '1') return;

    const curContactos = readStorage<Contacto[]>(KEYS.CONTACTOS, INITIAL_CONTACTOS);
    const exContactos = INITIAL_CONTACTOS.filter((c) => c.id.startsWith('cont-ej-'));
    const missingContactos = exContactos.filter((ec) => !curContactos.some((c) => c.id === ec.id));
    if (missingContactos.length > 0) {
      writeStorage(KEYS.CONTACTOS, [...missingContactos, ...curContactos]);
    }

    const curConvs = readStorage<Conversacion[]>(KEYS.CONVERSACIONES, INITIAL_CONVERSACIONES);
    const exConvs = INITIAL_CONVERSACIONES.filter((c) => c.id.startsWith('conv-ej-'));
    const missingConvs = exConvs.filter((ec) => !curConvs.some((c) => c.id === ec.id));
    if (missingConvs.length > 0) {
      writeStorage(KEYS.CONVERSACIONES, [...missingConvs, ...curConvs]);
    }

    const curLeads = readStorage<Lead[]>(KEYS.LEADS, INITIAL_LEADS);
    const exLeads = INITIAL_LEADS.filter((l) => l.id.startsWith('lead-ej-'));
    const missingLeads = exLeads.filter((el) => !curLeads.some((l) => l.id === el.id));
    if (missingLeads.length > 0) {
      writeStorage(KEYS.LEADS, [...missingLeads, ...curLeads]);
    }

    const curPedidos = readStorage<PedidoEnvio[]>(KEYS.PEDIDOS, INITIAL_PEDIDOS);
    const exPedidos = INITIAL_PEDIDOS.filter((p) => p.id === 1048 || p.id === 1049);
    const missingPedidos = exPedidos.filter((ep) => !curPedidos.some((p) => p.id === ep.id));
    if (missingPedidos.length > 0) {
      writeStorage(KEYS.PEDIDOS, [...missingPedidos, ...curPedidos]);
    }

    localStorage.setItem(KEYS.SEED_4EJEMPLOS, '1');
  } catch (e) {
    console.error('Error seeding 4 example clients:', e);
  }
}

/* -------------------- PRODUCTOS -------------------- */

export function getProductos(): Producto[] {
  const loaded = readStorage<Producto[]>(KEYS.PRODUCTOS, INITIAL_PRODUCTOS);
  return loaded.map((p) => {
    const def = INITIAL_PRODUCTOS.find((ip) => ip.id === p.id || ip.sku === p.sku);
    return {
      ...p,
      familia: p.familia || def?.familia || 'General',
      subfamilia: p.subfamilia || def?.subfamilia || p.categoria || 'General',
      grabaIva: p.grabaIva !== undefined ? p.grabaIva : def?.grabaIva ?? true,
      ivaPorcentaje:
        p.ivaPorcentaje !== undefined
          ? p.ivaPorcentaje
          : def?.ivaPorcentaje ?? (p.grabaIva === false ? 0 : 15),
    };
  });
}

export function saveProductos(productos: Producto[]): void {
  writeStorage(KEYS.PRODUCTOS, productos);
}

export function addProducto(p: Omit<Producto, 'id'>): Producto {
  const current = getProductos();
  const nuevo: Producto = {
    ...p,
    id: `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  };
  const updated = [nuevo, ...current];
  saveProductos(updated);

  // Register initial movement if stock > 0
  if (nuevo.stock > 0) {
    addMovimiento({
      sku: nuevo.sku,
      nombre: nuevo.nombre,
      tipo: 'Entrada',
      signo: 1,
      cant: nuevo.stock,
      motivo: 'Alta inicial de producto en inventario',
      quedan: nuevo.stock,
    });
  }

  return nuevo;
}

export function updateProducto(p: Producto): void {
  const current = getProductos();
  const old = current.find((x) => x.id === p.id);
  const updated = current.map((x) => (x.id === p.id ? p : x));
  saveProductos(updated);

  // If stock was directly changed in edit modal, record an adjustment
  if (old && old.stock !== p.stock) {
    const diff = p.stock - old.stock;
    addMovimiento({
      sku: p.sku,
      nombre: p.nombre,
      tipo: 'Ajuste',
      signo: diff > 0 ? 1 : -1,
      cant: Math.abs(diff),
      motivo: 'Modificación directa de stock en ficha de producto',
      quedan: p.stock,
    });
  }
}

export function deleteProducto(id: string): void {
  const current = getProductos();
  const updated = current.filter((x) => x.id !== id);
  saveProductos(updated);
}

/* -------------------- MOVIMIENTOS -------------------- */

export function getMovimientos(): Movimiento[] {
  return readStorage<Movimiento[]>(KEYS.MOVIMIENTOS, INITIAL_MOVIMIENTOS);
}

export function addMovimiento(
  m: Omit<Movimiento, 'id' | 'fecha' | 'timestamp'>,
  fechaPersonalizada?: string
): Movimiento {
  const current = getMovimientos();
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const datePart = fechaPersonalizada && /^\d{4}-\d{2}-\d{2}$/.test(fechaPersonalizada)
    ? fechaPersonalizada
    : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const fechaStr = `${datePart} ${hhmm}`;
  const ts = fechaPersonalizada && /^\d{4}-\d{2}-\d{2}$/.test(fechaPersonalizada)
    ? new Date(`${fechaPersonalizada}T${hhmm}:00`).getTime() || Date.now()
    : Date.now();
  const nuevo: Movimiento = {
    ...m,
    id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    fecha: fechaStr,
    timestamp: ts,
  };
  writeStorage(KEYS.MOVIMIENTOS, [nuevo, ...current]);
  return nuevo;
}

export function adjustStock(
  sku: string,
  tipo: TipoMovimiento,
  cant: number,
  motivo: string,
  fechaPersonalizada?: string
): { success: boolean; error?: string; remaining?: number } {
  const productos = getProductos();
  const p = productos.find((x) => x.sku.toUpperCase() === sku.toUpperCase());
  if (!p) {
    return { success: false, error: 'Producto no encontrado.' };
  }
  if (!cant || cant <= 0) {
    return { success: false, error: 'Escribe una cantidad mayor que cero.' };
  }
  if (tipo === 'ajuste' && !motivo.trim()) {
    return { success: false, error: 'Un ajuste necesita un motivo, por ejemplo "conteo físico".' };
  }

  const signo: 1 | -1 = tipo === 'entrada' ? 1 : -1;
  if (signo < 0 && cant > p.stock) {
    return { success: false, error: `No hay suficiente stock: quedan ${p.stock}.` };
  }

  p.stock += signo * cant;
  saveProductos(productos);

  const tipoLabel = tipo === 'entrada' ? 'Entrada' : tipo === 'salida' ? 'Salida' : 'Ajuste';
  addMovimiento(
    {
      sku: p.sku,
      nombre: p.nombre,
      tipo: tipoLabel,
      signo,
      cant,
      motivo: motivo.trim(),
      quedan: p.stock,
    },
    fechaPersonalizada
  );

  return { success: true, remaining: p.stock };
}

/* -------------------- PEDIDOS / ENVÍOS -------------------- */

export function getPedidos(): PedidoEnvio[] {
  const loaded = readStorage<PedidoEnvio[]>(KEYS.PEDIDOS, INITIAL_PEDIDOS);
  return loaded.map((p) => {
    const def = INITIAL_PEDIDOS.find((ip) => ip.id === p.id);
    const total = p.total ?? def?.total ?? 0;
    const estadoPago = p.estadoPago ?? def?.estadoPago ?? 'completo';
    const montoAbonado =
      p.montoAbonado !== undefined
        ? p.montoAbonado
        : estadoPago === 'completo'
        ? total
        : def?.montoAbonado ?? 0;
    const saldoPendiente =
      p.saldoPendiente !== undefined
        ? p.saldoPendiente
        : estadoPago === 'completo'
        ? 0
        : Math.max(0, Number((total - montoAbonado).toFixed(2)));
    return {
      ...p,
      fechaEnvio: p.fechaEnvio || def?.fechaEnvio || p.fecha || new Date().toISOString().split('T')[0],
      estadoPago,
      montoAbonado,
      saldoPendiente,
      recordatorioCobroFecha: p.recordatorioCobroFecha ?? def?.recordatorioCobroFecha,
      recordatorioCobroNota: p.recordatorioCobroNota ?? def?.recordatorioCobroNota,
      recordatorioEnviado: p.recordatorioEnviado ?? def?.recordatorioEnviado,
    };
  });
}

export function savePedidos(pedidos: PedidoEnvio[]): void {
  writeStorage(KEYS.PEDIDOS, pedidos);
}

export function addPedido(pedido: Omit<PedidoEnvio, 'id'> & { id?: number }): PedidoEnvio {
  const current = getPedidos();
  const nextId = pedido.id || (current.length ? Math.max(...current.map((p) => p.id)) + 1 : 1048);
  const nuevo: PedidoEnvio = {
    ...pedido,
    id: nextId,
  };
  const updated = [nuevo, ...current];
  savePedidos(updated);
  return nuevo;
}

export function updatePedido(pedido: PedidoEnvio): void {
  const current = getPedidos();
  const updated = current.map((p) => (p.id === pedido.id ? pedido : p));
  savePedidos(updated);
}

export function deletePedido(id: number): void {
  const current = getPedidos();
  const updated = current.filter((p) => p.id !== id);
  savePedidos(updated);
}

export function togglePedidoSel(id: number, sel?: boolean): void {
  const current = getPedidos();
  const updated = current.map((p) => (p.id === id ? { ...p, sel: sel !== undefined ? sel : !p.sel } : p));
  savePedidos(updated);
}

export function setAllPedidosSel(sel: boolean): void {
  const current = getPedidos();
  const updated = current.map((p) => (p.imp ? { ...p, sel: false } : { ...p, sel }));
  savePedidos(updated);
}

export function setSelectedPedidoIds(ids: number[]): void {
  const current = getPedidos();
  const idSet = new Set(ids);
  const updated = current.map((p) => ({ ...p, sel: !p.imp && idSet.has(p.id) }));
  savePedidos(updated);
}

export function markPedidosImpresos(ids: number[]): void {
  const current = getPedidos();
  const idSet = new Set(ids);
  const updated = current.map((p) =>
    idSet.has(p.id)
      ? {
          ...p,
          imp: true,
          sel: false,
          estado:
            !p.estado || p.estado === 'pendiente' || p.estado === 'preparando'
              ? ('en_camino' as const)
              : p.estado,
        }
      : p
  );
  savePedidos(updated);
}

export function resetPedidosImp(): void {
  const current = getPedidos();
  const updated = current.map((p) => ({ ...p, imp: false }));
  savePedidos(updated);
}

/* -------------------- LABEL CONFIG -------------------- */

export function getLabelConfig(): LabelOptions {
  return readStorage<LabelOptions>(KEYS.LABEL_OPTS, {
    formatoId: 'hoja-21',
    startEtiqueta: 1,
    marcarFragil: false,
    remitente: DEFAULT_REMITENTE,
  });
}

export function saveLabelConfig(cfg: LabelOptions): void {
  writeStorage(KEYS.LABEL_OPTS, cfg);
}

/* -------------------- CONTACTOS -------------------- */

export function getContactos(): Contacto[] {
  const loaded = readStorage<Contacto[]>(KEYS.CONTACTOS, INITIAL_CONTACTOS);
  return loaded.map((c) => {
    if (c.cedula !== undefined) return c;
    const def = INITIAL_CONTACTOS.find((ic) => ic.id === c.id || ic.telefono === c.telefono);
    return {
      ...c,
      cedula: def?.cedula || '',
    };
  });
}

export function saveContactos(c: Contacto[]): void {
  writeStorage(KEYS.CONTACTOS, c);
}

export function addContacto(contacto: Omit<Contacto, 'id'>): Contacto {
  const current = getContactos();
  const nuevo: Contacto = {
    ...contacto,
    id: `cont-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  };
  saveContactos([nuevo, ...current]);
  return nuevo;
}

export function updateContacto(contacto: Contacto): void {
  const current = getContactos();
  const updated = current.map((c) => (c.id === contacto.id ? contacto : c));
  saveContactos(updated);
}

export function deleteContacto(id: string): void {
  const current = getContactos();
  saveContactos(current.filter((c) => c.id !== id));
}

export function addDireccionContacto(contactoId: string, dir: Omit<DireccionContacto, 'id'>): DireccionContacto {
  const contactos = getContactos();
  const c = contactos.find((x) => x.id === contactoId);
  const newId = `dir-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const newDir: DireccionContacto = { ...dir, id: newId };
  if (!c) return newDir;

  const currentDirs = c.direcciones && c.direcciones.length > 0
    ? c.direcciones
    : c.direccion
    ? [{ id: `dir-legacy-${c.id}`, etiqueta: 'Principal', cp: c.direccion, ci: c.ciudad || 'Quito', esPrincipal: true }]
    : [];

  let updatedDirs: DireccionContacto[];
  if (newDir.esPrincipal) {
    updatedDirs = [...currentDirs.map((d) => ({ ...d, esPrincipal: false })), newDir];
  } else {
    if (currentDirs.length === 0) newDir.esPrincipal = true;
    updatedDirs = [...currentDirs, newDir];
  }

  c.direcciones = updatedDirs;
  const principal = updatedDirs.find((d) => d.esPrincipal) || updatedDirs[0];
  if (principal) {
    c.direccion = `${principal.cp}${principal.num ? ' ' + principal.num : ''}${principal.cs ? ' y ' + principal.cs : ''}`;
    c.ciudad = principal.ci;
  }
  updateContacto(c);
  return newDir;
}

export function updateDireccionesContacto(contactoId: string, direcciones: DireccionContacto[]): void {
  const contactos = getContactos();
  const c = contactos.find((x) => x.id === contactoId);
  if (!c) return;
  c.direcciones = direcciones;
  const principal = direcciones.find((d) => d.esPrincipal) || direcciones[0];
  if (principal) {
    c.direccion = `${principal.cp}${principal.num ? ' ' + principal.num : ''}${principal.cs ? ' y ' + principal.cs : ''}`;
    c.ciudad = principal.ci;
  }
  updateContacto(c);
}

/* -------------------- LEADS (PIPELINE) -------------------- */

export function getLeads(): Lead[] {
  return readStorage<Lead[]>(KEYS.LEADS, INITIAL_LEADS);
}

export function saveLeads(leads: Lead[]): void {
  writeStorage(KEYS.LEADS, leads);
}

export function addLead(lead: Omit<Lead, 'id'>): Lead {
  const current = getLeads();
  const nuevo: Lead = {
    ...lead,
    id: `lead-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  };
  saveLeads([nuevo, ...current]);
  return nuevo;
}

export function updateLead(lead: Lead): void {
  const current = getLeads();
  saveLeads(current.map((l) => (l.id === lead.id ? lead : l)));
}

export function deleteLead(id: string): void {
  const current = getLeads();
  saveLeads(current.filter((l) => l.id !== id));
}

export function registrarPagoPedidoOrLead(params: {
  pedidoId?: number;
  leadId?: string;
  nuevoAbonoTotal?: number;
  marcarCompleto?: boolean;
  recordatorioFecha?: string;
  recordatorioNota?: string;
}): void {
  const pedidos = getPedidos();
  const leads = getLeads();

  let targetPedidoId = params.pedidoId;
  if (!targetPedidoId && params.leadId) {
    const matchedLead = leads.find((l) => l.id === params.leadId);
    if (matchedLead?.pedidoId) targetPedidoId = matchedLead.pedidoId;
  }

  if (targetPedidoId !== undefined) {
    const updatedPedidos = pedidos.map((p) => {
      if (p.id !== targetPedidoId) return p;
      const total = p.total ?? 0;
      const nuevoAbono = params.marcarCompleto
        ? total
        : Math.min(total, Math.max(0, Number((params.nuevoAbonoTotal ?? p.montoAbonado ?? 0).toFixed(2))));
      const saldo = Math.max(0, Number((total - nuevoAbono).toFixed(2)));
      const estadoPago = saldo <= 0.009 || params.marcarCompleto ? ('completo' as const) : nuevoAbono > 0 ? ('abono' as const) : ('pendiente' as const);
      return {
        ...p,
        estadoPago,
        montoAbonado: nuevoAbono,
        saldoPendiente: saldo,
        recordatorioCobroFecha:
          estadoPago === 'completo' ? undefined : (params.recordatorioFecha ?? p.recordatorioCobroFecha),
        recordatorioCobroNota:
          estadoPago === 'completo' ? undefined : (params.recordatorioNota ?? p.recordatorioCobroNota),
      };
    });
    savePedidos(updatedPedidos);
  }

  const updatedLeads = leads.map((l) => {
    const matchById = params.leadId && l.id === params.leadId;
    const matchByPedido = targetPedidoId !== undefined && l.pedidoId === targetPedidoId;
    if (!matchById && !matchByPedido) return l;

    const total = l.monto ?? 0;
    const nuevoAbono = params.marcarCompleto
      ? total
      : Math.min(total, Math.max(0, Number((params.nuevoAbonoTotal ?? l.montoAbonado ?? 0).toFixed(2))));
    const saldo = Math.max(0, Number((total - nuevoAbono).toFixed(2)));
    const estadoPago = saldo <= 0.009 || params.marcarCompleto ? ('completo' as const) : nuevoAbono > 0 ? ('abono' as const) : ('pendiente' as const);

    return {
      ...l,
      estadoPago,
      montoAbonado: nuevoAbono,
      saldoPendiente: saldo,
      recordatorioCobroFecha:
        estadoPago === 'completo' ? undefined : (params.recordatorioFecha ?? l.recordatorioCobroFecha),
      recordatorioCobroNota:
        estadoPago === 'completo' ? undefined : (params.recordatorioNota ?? l.recordatorioCobroNota),
    };
  });
  saveLeads(updatedLeads);
}

export function enviarRecordatorioCobroWhatsApp(params: {
  clienteNombre: string;
  telefono: string;
  saldoPendiente: number;
  montoTotal?: number;
  montoAbonado?: number;
  fechaRecordatorio?: string;
  nota?: string;
  pedidoId?: number;
  leadId?: string;
}): { convId: string } {
  const convs = [...getConversaciones()];
  const cleanPhone = (params.telefono || '').replace(/\D/g, '');
  const cleanName = (params.clienteNombre || '').trim().toLowerCase();

  let targetConv = convs.find((cv) => {
    const cvPhone = (cv.telefono || '').replace(/\D/g, '');
    if (cleanPhone && cvPhone && cvPhone === cleanPhone) return true;
    return cv.nombre.trim().toLowerCase() === cleanName;
  });

  const now = new Date();
  const hora = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const firstName = (params.clienteNombre || 'Cliente').trim().split(/\s+/)[0];
  const pedidoText = params.pedidoId ? ` de tu *Pedido #${params.pedidoId}*` : '';
  const abonoLine =
    params.montoAbonado && params.montoAbonado > 0
      ? `\n• Abono recibido: $${params.montoAbonado.toFixed(2)} USD`
      : '';
  const notaLine = params.nota ? `\n• Detalle: ${params.nota}` : '';

  const texto = `🔔 *Recordatorio amigable de pago*\n\n¡Hola ${firstName}! Te recordamos que tienes un saldo pendiente${pedidoText}:${abonoLine}\n• *Saldo pendiente por cancelar:* $${params.saldoPendiente.toFixed(2)} USD${notaLine}\n\nPor favor compártenos tu comprobante de pago para liberar y despachar tu envío sin demoras. ¡Muchas gracias!`;

  const msg = {
    id: `msg-rem-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    de: 'agente' as const,
    texto,
    hora,
    estado: 'enviado' as const,
  };

  if (targetConv) {
    const updatedConvs = convs.map((cv) =>
      cv.id === targetConv!.id
        ? {
            ...cv,
            ultimoMensaje: texto,
            hora,
            noLeidos: 0,
            mensajes: [...cv.mensajes, msg],
          }
        : cv
    );
    saveConversaciones(updatedConvs);
  } else {
    targetConv = {
      id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      nombre: params.clienteNombre,
      telefono: params.telefono || 'Sin teléfono',
      ultimoMensaje: texto,
      hora,
      noLeidos: 0,
      canal: 'whatsapp',
      mensajes: [msg],
    };
    saveConversaciones([targetConv, ...convs]);
  }

  // Mark reminder sent on pedido & lead
  if (params.pedidoId !== undefined) {
    savePedidos(
      getPedidos().map((p) => (p.id === params.pedidoId ? { ...p, recordatorioEnviado: true } : p))
    );
  }
  saveLeads(
    getLeads().map((l) =>
      (params.leadId && l.id === params.leadId) || (params.pedidoId !== undefined && l.pedidoId === params.pedidoId)
        ? { ...l, recordatorioEnviado: true }
        : l
    )
  );

  return { convId: targetConv.id };
}

/* -------------------- CONVERSACIONES -------------------- */

export function getConversaciones(): Conversacion[] {
  return readStorage<Conversacion[]>(KEYS.CONVERSACIONES, INITIAL_CONVERSACIONES);
}

export function saveConversaciones(convs: Conversacion[]): void {
  writeStorage(KEYS.CONVERSACIONES, convs);
}

export function addMensaje(
  convId: string,
  texto: string,
  de: 'cliente' | 'agente',
  productoOfrecido?: { sku: string; nombre: string; precio: number; stock: number }
): void {
  const convs = getConversaciones();
  const now = new Date();
  const hora = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const updated = convs.map((c) => {
    if (c.id === convId) {
      return {
        ...c,
        ultimoMensaje: texto,
        hora,
        noLeidos: de === 'cliente' ? c.noLeidos + 1 : 0,
        mensajes: [
          ...c.mensajes,
          {
            id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            de,
            texto,
            hora,
            estado: 'enviado' as const,
            productoOfrecido,
          },
        ],
      };
    }
    return c;
  });
  saveConversaciones(updated);
}

/* -------------------- CLASIFICACIÓN DE CLIENTES -------------------- */

export function updateContactoClasificacion(id: string, clasificacion: ClasificacionCliente): void {
  const current = getContactos();
  const updated = current.map((c) => (c.id === id ? { ...c, clasificacion } : c));
  saveContactos(updated);
}

/* -------------------- MENSAJES MASIVOS (DIFUSIÓN) -------------------- */

const INITIAL_MENSAJES_MASIVOS: MensajeMasivo[] = [
  {
    id: 'mm-1',
    titulo: 'Promoción 15% OFF en Herramientas Eléctricas',
    segmento: 'comprador_decidido',
    mensaje: '¡Hola! Por ser cliente preferencial de Ferretería El Martillo, esta semana tienes 15% de descuento en taladros y amoladoras. Responde a este mensaje para reservar.',
    destinatariosCount: 2,
    fecha: '2026-10-21 09:30',
    estado: 'enviado',
  },
  {
    id: 'mm-2',
    titulo: 'Lista de Precios Mayorista para Obras',
    segmento: 'mayorista',
    mensaje: 'Estimado contratista, adjuntamos la nueva lista de precios de fijaciones, clavos y cemento con escala de descuentos por volumen. Envíos sin costo en obras de Quito.',
    destinatariosCount: 1,
    fecha: '2026-10-20 15:00',
    estado: 'enviado',
  },
];

export function getMensajesMasivos(): MensajeMasivo[] {
  return readStorage<MensajeMasivo[]>(KEYS.MENSAJES_MASIVOS, INITIAL_MENSAJES_MASIVOS);
}

export function saveMensajesMasivos(mensajes: MensajeMasivo[]): void {
  writeStorage(KEYS.MENSAJES_MASIVOS, mensajes);
}

export function addMensajeMasivo(m: Omit<MensajeMasivo, 'id' | 'fecha'>): MensajeMasivo {
  const current = getMensajesMasivos();
  const now = new Date();
  const fecha = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const nuevo: MensajeMasivo = {
    ...m,
    id: `mm-${Date.now()}`,
    fecha,
  };
  saveMensajesMasivos([nuevo, ...current]);
  return nuevo;
}

export function personalizeMessageTemplate(
  template: string,
  contacto: Contacto,
  seccionLabel: string
): string {
  const fullName = (contacto.nombre || 'Cliente').trim();
  const firstName = fullName.split(/\s+/)[0] || fullName;
  const city = (contacto.ciudad || 'tu ciudad').trim();
  const phone = (contacto.telefono || '').trim();
  const section = (seccionLabel || 'General').trim();

  return template
    .replace(/\{nombre\}/gi, fullName)
    .replace(/\{primer_nombre\}/gi, firstName)
    .replace(/\{ciudad\}/gi, city)
    .replace(/\{telefono\}/gi, phone)
    .replace(/\{seccion\}/gi, section);
}

export function sendBulkPersonalizedMessages(params: {
  segmento: ClasificacionCliente | 'todos';
  titulo: string;
  mensajeTemplate: string;
  recipientIds: string[];
}): {
  sentCount: number;
  createdConversationsCount: number;
  record: MensajeMasivo;
} {
  const allContactos = getContactos();
  const opciones = getOpcionesLaboratorio();
  const targetSet = new Set(params.recipientIds);
  const recipients = allContactos.filter((c) => targetSet.has(c.id));

  const currentConvs = [...getConversaciones()];
  const now = new Date();
  const hora = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  let createdConversationsCount = 0;

  for (let i = 0; i < recipients.length; i++) {
    const contacto = recipients[i];
    const seccionObj = opciones.find((o) => o.key === contacto.clasificacion);
    const seccionLabel =
      seccionObj?.label ||
      (params.segmento !== 'todos'
        ? opciones.find((o) => o.key === params.segmento)?.label || params.segmento
        : 'General');

    const personalizedText = personalizeMessageTemplate(
      params.mensajeTemplate,
      contacto,
      seccionLabel
    );

    const cleanPhone = (contacto.telefono || '').replace(/\D/g, '');
    const cleanName = (contacto.nombre || '').trim().toLowerCase();

    const convIdx = currentConvs.findIndex((cv) => {
      if (cv.contactoId && cv.contactoId === contacto.id) return true;
      const cvPhone = (cv.telefono || '').replace(/\D/g, '');
      if (cleanPhone && cvPhone && cvPhone === cleanPhone) return true;
      return cv.nombre.trim().toLowerCase() === cleanName;
    });

    const newMessage = {
      id: `msg-bulk-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
      de: 'agente' as const,
      texto: personalizedText,
      hora,
      estado: 'enviado' as const,
    };

    if (convIdx >= 0) {
      const existing = currentConvs[convIdx];
      currentConvs[convIdx] = {
        ...existing,
        contactoId: existing.contactoId || contacto.id,
        ultimoMensaje: personalizedText,
        hora,
        noLeidos: 0,
        mensajes: [...existing.mensajes, newMessage],
      };
    } else {
      createdConversationsCount++;
      currentConvs.unshift({
        id: `conv-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
        contactoId: contacto.id,
        nombre: contacto.nombre,
        telefono: contacto.telefono,
        ultimoMensaje: personalizedText,
        hora,
        noLeidos: 0,
        canal: 'whatsapp',
        mensajes: [newMessage],
      });
    }
  }

  saveConversaciones(currentConvs);

  const updatedContactos = allContactos.map((c) =>
    targetSet.has(c.id) ? { ...c, ultimoContacto: `Hoy ${hora}` } : c
  );
  saveContactos(updatedContactos);

  const record = addMensajeMasivo({
    segmento: params.segmento,
    titulo: params.titulo.trim() || 'Difusión personalizada',
    mensaje: params.mensajeTemplate,
    destinatariosCount: recipients.length,
    destinatariosIds: recipients.map((r) => r.id),
    destinatariosNombres: recipients.map((r) => r.nombre),
    estado: 'enviado',
  });

  return {
    sentCount: recipients.length,
    createdConversationsCount,
    record,
  };
}

/* -------------------- EVALUACIONES LABORATORIO -------------------- */

const INITIAL_EVALUACIONES_LAB: EvaluacionLab[] = [
  {
    id: 'eval-1',
    fecha: '21 oct, 10:38 a.m.',
    score: 83,
    verdes: 4,
    amarillos: 1,
    rojos: 1,
  },
  {
    id: 'eval-2',
    fecha: '20 oct, 04:15 p.m.',
    score: 79,
    verdes: 3,
    amarillos: 2,
    rojos: 1,
  },
];

export function getEvaluacionesLab(): EvaluacionLab[] {
  return readStorage<EvaluacionLab[]>(KEYS.EVALUACIONES_LAB, INITIAL_EVALUACIONES_LAB);
}

export function addEvaluacionLab(evaluacion: EvaluacionLab): void {
  const current = getEvaluacionesLab();
  writeStorage(KEYS.EVALUACIONES_LAB, [evaluacion, ...current]);
}

/* -------------------- WHATSAPP CONFIG (CONFIGURACIÓN) -------------------- */

export interface WhatsAppConfig {
  wabaId: string;
  phoneNumberId: string;
  accessToken: string;
  connectedNumber: string;
  isConnected: boolean;
  modo: 'directo' | 'agencia';
  webhookUrl: string;
  verifyToken: string;
  brand: BrandConfig;
  templates: WhatsAppTemplate[];
  team: TeamMember[];
}

export const INITIAL_BRAND_CONFIG: BrandConfig = {
  storeName: 'Ferretería El Martillo',
  slogan: 'Herramientas de calidad, fijaciones y materiales de construcción para profesionales y hogar',
  whatsappDisplayName: 'Ferretería El Martillo Oficial',
  phone: '+593 99 111 2222',
  email: 'ventas@elmartillo.ec',
  address: 'Av. 10 de Agosto N24-102 y Av. Colón, Quito, Pichincha',
  currency: 'USD',
  accentColor: '#0E7C6B',
  welcomeMessage: '¡Hola! Bienvenido a Ferretería El Martillo 🛠️. ¿En qué producto o cotización podemos asesorarte hoy?',
  botActive: true,
  businessHours: 'Lunes a Viernes: 08:00 - 18:00 · Sábados: 08:30 - 14:00',
};

export const INITIAL_TEMPLATES: WhatsAppTemplate[] = [
  {
    id: 'tpl-1',
    name: 'pedido_despachado_guia',
    category: 'UTILITY',
    language: 'es_EC',
    status: 'APPROVED',
    body: '¡Hola {{1}}! Tu pedido #{{2}} ha sido preparado y embalado. Tu guía de envío es {{3}} y llegará pronto a {{4}}.',
    description: 'Notificación automática al despachar un pedido',
  },
  {
    id: 'tpl-2',
    name: 'confirmacion_venta_pago',
    category: 'UTILITY',
    language: 'es_EC',
    status: 'APPROVED',
    body: '¡Hola {{1}}! Hemos recibido el pago de tu pedido por un total de ${{2}}. Procederemos inmediatamente con la impresión de tu etiqueta de envío.',
    description: 'Confirmación inmediata de cobro y registro de pedido',
  },
  {
    id: 'tpl-3',
    name: 'promocion_herramientas_fin_mes',
    category: 'MARKETING',
    language: 'es_EC',
    status: 'APPROVED',
    body: '¡Hola {{1}}! Por ser cliente de Ferretería El Martillo, esta semana tienes hasta 15% de descuento en taladros, amoladoras y fijaciones. Responde este mensaje para reservar.',
    description: 'Campaña comercial para reactivar clientes',
  },
  {
    id: 'tpl-4',
    name: 'solicitud_datos_entrega',
    category: 'UTILITY',
    language: 'es_EC',
    status: 'APPROVED',
    body: '¡Hola! Para procesar tu compra y coordinar el transporte, por favor facilítanos: Nombre completo, Teléfono, Calle principal, Número, Secundaria y Ciudad.',
    description: 'Solicitud estructurada de dirección para despacho',
  },
  {
    id: 'tpl-5',
    name: 'cotizacion_mayorista_obras',
    category: 'UTILITY',
    language: 'es_EC',
    status: 'APPROVED',
    body: 'Estimado/a {{1}}, adjuntamos la cotización solicitada para obra con precios de mayorista e IVA incluido. Válida por 15 días.',
    description: 'Envío de propuesta económica para contratistas',
  },
];

export const INITIAL_TEAM_MEMBERS: TeamMember[] = [
  {
    id: 'team-1',
    name: 'Christian Sánchez',
    email: 'christian.sanchez@martillo.ec',
    phone: '+593 99 111 2222',
    role: 'Propietario / Admin',
    status: 'activo',
    avatarColor: '#0E7C6B',
  },
  {
    id: 'team-2',
    name: 'Kevin Almache',
    email: 'kevin.despacho@martillo.ec',
    phone: '+593 98 444 5555',
    role: 'Operador de Despacho',
    status: 'activo',
    avatarColor: '#D97706',
  },
  {
    id: 'team-3',
    name: 'Andrea Morales',
    email: 'andrea.ventas@martillo.ec',
    phone: '+593 97 222 3333',
    role: 'Asesor de Ventas',
    status: 'activo',
    avatarColor: '#2563EB',
  },
];

const INITIAL_WHATSAPP_CONFIG: WhatsAppConfig = {
  wabaId: 'waba-demo-77491',
  phoneNumberId: 'pn-demo-001',
  accessToken: 'EAAG...demo_token_vocero_meta_v20',
  connectedNumber: '+52 55 0000 0000',
  isConnected: true,
  modo: 'directo',
  webhookUrl: 'https://vocero.app/api/webhooks/wa/wh_live_martillo_982',
  verifyToken: 'martillo_crm_verify_token_2026',
  brand: INITIAL_BRAND_CONFIG,
  templates: INITIAL_TEMPLATES,
  team: INITIAL_TEAM_MEMBERS,
};

export function getWhatsAppConfig(): WhatsAppConfig {
  const loaded = readStorage<Partial<WhatsAppConfig>>(KEYS.WHATSAPP_CONFIG, INITIAL_WHATSAPP_CONFIG);
  return {
    ...INITIAL_WHATSAPP_CONFIG,
    ...loaded,
    brand: { ...INITIAL_BRAND_CONFIG, ...(loaded.brand || {}) },
    templates: loaded.templates && loaded.templates.length > 0 ? loaded.templates : INITIAL_TEMPLATES,
    team: loaded.team && loaded.team.length > 0 ? loaded.team : INITIAL_TEAM_MEMBERS,
  };
}

export function saveWhatsAppConfig(cfg: WhatsAppConfig): void {
  writeStorage(KEYS.WHATSAPP_CONFIG, cfg);
}

/* -------------------- OPCIONES DE LABORATORIO -------------------- */

export function getOpcionesLaboratorio(): OpcionLaboratorio[] {
  const loaded = readStorage<OpcionLaboratorio[]>(KEYS.OPCIONES_LAB, INITIAL_OPCIONES_LAB);
  return loaded && loaded.length > 0 ? loaded : INITIAL_OPCIONES_LAB;
}

export function saveOpcionesLaboratorio(opciones: OpcionLaboratorio[]): void {
  writeStorage(KEYS.OPCIONES_LAB, opciones);
}

export function addOpcionLaboratorio(opcion: Omit<OpcionLaboratorio, 'key'> & { key?: string }): OpcionLaboratorio {
  const current = getOpcionesLaboratorio();
  const baseKey = (opcion.key || opcion.label)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'opcion';
  let uniqueKey = baseKey;
  let suffix = 2;
  while (current.some((o) => o.key === uniqueKey)) {
    uniqueKey = `${baseKey}_${suffix}`;
    suffix++;
  }
  const nueva: OpcionLaboratorio = {
    ...opcion,
    key: uniqueKey,
  };
  saveOpcionesLaboratorio([...current, nueva]);
  return nueva;
}

export function updateOpcionLaboratorio(opcion: OpcionLaboratorio): void {
  const current = getOpcionesLaboratorio();
  saveOpcionesLaboratorio(current.map((o) => (o.key === opcion.key ? opcion : o)));
}

export function deleteOpcionLaboratorio(key: string): void {
  const current = getOpcionesLaboratorio();
  const remaining = current.filter((o) => o.key !== key);
  saveOpcionesLaboratorio(remaining);

  const fallbackKey = remaining[0]?.key || 'general';
  const contactos = getContactos();
  const updatedContactos = contactos.map((c) =>
    c.clasificacion === key ? { ...c, clasificacion: fallbackKey } : c
  );
  saveContactos(updatedContactos);
}

/* -------------------- ORGANIZACIÓN DE INVENTARIO -------------------- */

export function getOrganizacionInventario(): OrganizacionInventario {
  const loaded = readStorage<Partial<OrganizacionInventario>>(KEYS.ORG_INVENTARIO, INITIAL_ORG_INVENTARIO);
  return {
    familias: loaded.familias && loaded.familias.length > 0 ? loaded.familias : INITIAL_ORG_INVENTARIO.familias,
    subfamilias: loaded.subfamilias && loaded.subfamilias.length > 0 ? loaded.subfamilias : INITIAL_ORG_INVENTARIO.subfamilias,
    categorias: loaded.categorias && loaded.categorias.length > 0 ? loaded.categorias : INITIAL_ORG_INVENTARIO.categorias,
  };
}

export function saveOrganizacionInventario(org: OrganizacionInventario): void {
  writeStorage(KEYS.ORG_INVENTARIO, org);
}

/* -------------------- PROMOCIONES -------------------- */

export function getPromociones(): Promocion[] {
  return readStorage<Promocion[]>(KEYS.PROMOCIONES, INITIAL_PROMOCIONES);
}

export function savePromociones(promos: Promocion[]): void {
  writeStorage(KEYS.PROMOCIONES, promos);
}

export function addPromocion(p: Omit<Promocion, 'id' | 'usosCount' | 'fechaCreacion'>): Promocion {
  const current = getPromociones();
  const nueva: Promocion = {
    ...p,
    codigo: p.codigo.trim().toUpperCase(),
    id: `promo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    usosCount: 0,
    fechaCreacion: new Date().toISOString().split('T')[0],
  };
  savePromociones([nueva, ...current]);
  return nueva;
}

export function updatePromocion(p: Promocion): void {
  const current = getPromociones();
  savePromociones(
    current.map((item) => (item.id === p.id ? { ...p, codigo: p.codigo.trim().toUpperCase() } : item))
  );
}

export function deletePromocion(id: string): void {
  const current = getPromociones();
  savePromociones(current.filter((item) => item.id !== id));
}

export function incrementPromocionUso(codigo: string): void {
  const current = getPromociones();
  const clean = codigo.trim().toUpperCase();
  savePromociones(
    current.map((item) => (item.codigo.toUpperCase() === clean ? { ...item, usosCount: (item.usosCount || 0) + 1 } : item))
  );
}

/* -------------------- RESET ALL TO DEMO -------------------- */

export function resetAllData(): void {
  writeStorage(KEYS.PRODUCTOS, INITIAL_PRODUCTOS);
  writeStorage(KEYS.MOVIMIENTOS, INITIAL_MOVIMIENTOS);
  writeStorage(KEYS.PEDIDOS, INITIAL_PEDIDOS);
  writeStorage(KEYS.CONTACTOS, INITIAL_CONTACTOS);
  writeStorage(KEYS.LEADS, INITIAL_LEADS);
  writeStorage(KEYS.CONVERSACIONES, INITIAL_CONVERSACIONES);
  writeStorage(KEYS.MENSAJES_MASIVOS, INITIAL_MENSAJES_MASIVOS);
  writeStorage(KEYS.EVALUACIONES_LAB, INITIAL_EVALUACIONES_LAB);
  writeStorage(KEYS.WHATSAPP_CONFIG, INITIAL_WHATSAPP_CONFIG);
  writeStorage(KEYS.OPCIONES_LAB, INITIAL_OPCIONES_LAB);
  writeStorage(KEYS.ORG_INVENTARIO, INITIAL_ORG_INVENTARIO);
  writeStorage(KEYS.PROMOCIONES, INITIAL_PROMOCIONES);
  writeStorage(KEYS.LABEL_OPTS, {
    formatoId: 'hoja-21',
    startEtiqueta: 1,
    marcarFragil: false,
    remitente: DEFAULT_REMITENTE,
  });
  if (typeof window !== 'undefined') {
    localStorage.setItem(KEYS.SEED_4EJEMPLOS, '1');
  }
}
