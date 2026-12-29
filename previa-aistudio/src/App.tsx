import React, { useState, useEffect } from 'react';
import {
  getProductos,
  addProducto,
  updateProducto,
  deleteProducto,
  adjustStock,
  getMovimientos,
  getPedidos,
  addPedido,
  updatePedido,
  deletePedido,
  togglePedidoSel,
  setAllPedidosSel,
  setSelectedPedidoIds,
  markPedidosImpresos,
  resetPedidosImp,
  getLabelConfig,
  saveLabelConfig,
  getContactos,
  addContacto,
  updateContacto,
  deleteContacto,
  getLeads,
  saveLeads,
  addLead,
  updateLead,
  deleteLead,
  getConversaciones,
  addMensaje,
  resetAllData,
  getMensajesMasivos,
  sendBulkPersonalizedMessages,
  getWhatsAppConfig,
  saveWhatsAppConfig,
  updateContactoClasificacion,
  getOpcionesLaboratorio,
  addOpcionLaboratorio,
  updateOpcionLaboratorio,
  deleteOpcionLaboratorio,
  getOrganizacionInventario,
  saveOrganizacionInventario,
  getPromociones,
  addPromocion,
  updatePromocion,
  deletePromocion,
  incrementPromocionUso,
  ensureExampleClientsSeeded,
  registrarPagoPedidoOrLead,
  enviarRecordatorioCobroWhatsApp,
  LabelOptions,
  WhatsAppConfig,
} from '@/lib/storage';
import {
  Producto,
  Movimiento,
  PedidoEnvio,
  Contacto,
  Lead,
  Conversacion,
  TipoMovimiento,
  ItemPedido,
  DireccionEnvio,
  ClasificacionCliente,
  MensajeMasivo,
  OpcionLaboratorio,
  OrganizacionInventario,
  Promocion,
  EstadoPago,
} from '@/types';
import { INITIAL_OPCIONES_LAB, INITIAL_ORG_INVENTARIO, INITIAL_PROMOCIONES } from '@/lib/constants';
import { Header } from '@/components/Header';
import { InventarioView } from '@/components/inventario/InventarioView';
import { EnviosView } from '@/components/envios/EnviosView';
import { BandejaView } from '@/components/bandeja/BandejaView';
import { PipelineView } from '@/components/pipeline/PipelineView';
import { ContactosView } from '@/components/contactos/ContactosView';
import { LaboratorioView } from '@/components/laboratorio/LaboratorioView';
import { AjustesView } from '@/components/ajustes/AjustesView';

export default function App() {
  // Navigation tab state ('inventario' | 'envios' | 'bandeja' | 'pipeline' | 'contactos' | 'laboratorio' | 'ajustes')
  const [activeTab, setActiveTab] = useState<'inventario' | 'envios' | 'bandeja' | 'pipeline' | 'contactos' | 'laboratorio' | 'ajustes'>('inventario');

  // Theme state
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  // Main data states
  const [productos, setProductos] = useState<Producto[]>([]);
  const [movimientos, setMovimientos] = useState<Movimiento[]>([]);
  const [pedidos, setPedidos] = useState<PedidoEnvio[]>([]);
  const [contactos, setContactos] = useState<Contacto[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [conversaciones, setConversaciones] = useState<Conversacion[]>([]);
  const [labelConfig, setLabelConfig] = useState<LabelOptions>({
    formatoId: 'hoja-21',
    startEtiqueta: 1,
    marcarFragil: false,
    remitente: 'Ferretería El Martillo · 099 111 2222 · Av. 10 de Agosto y Colón, Quito',
  });
  const [mensajesMasivos, setMensajesMasivos] = useState<MensajeMasivo[]>([]);
  const [whatsappConfig, setWhatsappConfig] = useState<WhatsAppConfig>(getWhatsAppConfig());
  const [opcionesLab, setOpcionesLab] = useState<OpcionLaboratorio[]>(INITIAL_OPCIONES_LAB);
  const [orgInventario, setOrgInventario] = useState<OrganizacionInventario>(INITIAL_ORG_INVENTARIO);
  const [promociones, setPromociones] = useState<Promocion[]>(INITIAL_PROMOCIONES);

  // Modal controls
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  // Initialize data on mount
  useEffect(() => {
    // Check initial hash if specified (e.g. #envios, #laboratorio or #ajustes)
    const hash = window.location.hash.replace('#', '').toLowerCase();
    if (hash === 'envios' || hash === 'env') {
      setActiveTab('envios');
    } else if (hash === 'bandeja') {
      setActiveTab('bandeja');
    } else if (hash === 'pipeline') {
      setActiveTab('pipeline');
    } else if (hash === 'contactos') {
      setActiveTab('contactos');
    } else if (hash === 'laboratorio' || hash === 'lab') {
      setActiveTab('laboratorio');
    } else if (hash === 'ajustes' || hash === 'configuracion' || hash === 'config') {
      setActiveTab('ajustes');
    } else {
      setActiveTab('inventario');
    }

    // Check system color scheme preference
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const savedTheme = localStorage.getItem('vocero_crm_theme_v1') as 'light' | 'dark' | null;
    const initialTheme = savedTheme || (prefersDark ? 'dark' : 'light');
    setTheme(initialTheme);
    applyTheme(initialTheme);

    // Seed 4 example clients if not already present, then load stored data
    ensureExampleClientsSeeded();
    refreshData();
  }, []);

  const applyTheme = (newTheme: 'light' | 'dark') => {
    document.documentElement.setAttribute('data-theme', newTheme);
    if (newTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem('vocero_crm_theme_v1', newTheme);
  };

  const handleSetTheme = (newTheme: 'light' | 'dark') => {
    setTheme(newTheme);
    applyTheme(newTheme);
  };

  const refreshData = () => {
    setProductos(getProductos());
    setMovimientos(getMovimientos());
    setPedidos(getPedidos());
    setContactos(getContactos());
    setLeads(getLeads());
    setConversaciones(getConversaciones());
    setLabelConfig(getLabelConfig());
    setMensajesMasivos(getMensajesMasivos());
    setOpcionesLab(getOpcionesLaboratorio());
    setOrgInventario(getOrganizacionInventario());
    setPromociones(getPromociones());
    const cfg = getWhatsAppConfig();
    setWhatsappConfig(cfg);
    if (cfg?.brand?.accentColor) {
      document.documentElement.style.setProperty('--accent', cfg.brand.accentColor);
    }
    if (cfg?.brand?.storeName) {
      document.title = `${cfg.brand.storeName} · CRM`;
    }
  };

  // Keep hash in sync with tab
  const handleTabChange = (tab: 'inventario' | 'envios' | 'bandeja' | 'pipeline' | 'contactos' | 'laboratorio' | 'ajustes') => {
    setActiveTab(tab);
    window.location.hash = tab === 'inventario' ? '' : tab;
  };

  /* ---------------- INVENTARIO CRUD ---------------- */
  const handleAdjustStock = (
    sku: string,
    tipo: TipoMovimiento,
    cant: number,
    motivo: string,
    fechaPersonalizada?: string
  ): { success: boolean; error?: string } => {
    const res = adjustStock(sku, tipo, cant, motivo, fechaPersonalizada);
    if (res.success) {
      refreshData();
    }
    return res;
  };

  const handleAddProduct = (p: Omit<Producto, 'id'>) => {
    addProducto(p);
    refreshData();
  };

  const handleUpdateProduct = (p: Producto) => {
    updateProducto(p);
    refreshData();
  };

  const handleDeleteProduct = (id: string) => {
    deleteProducto(id);
    refreshData();
  };

  /* ---------------- ENVÍOS CRUD ---------------- */
  const handleTogglePedidoSel = (id: number, sel?: boolean) => {
    togglePedidoSel(id, sel);
    refreshData();
  };

  const handleSetAllPedidosSel = (sel: boolean) => {
    setAllPedidosSel(sel);
    refreshData();
  };

  const handleSelectPedidoIds = (ids: number[]) => {
    setSelectedPedidoIds(ids);
    refreshData();
  };

  const handleMarkPedidosImpresos = (ids: number[]) => {
    markPedidosImpresos(ids);
    refreshData();
  };

  const handleResetPedidosImp = () => {
    resetPedidosImp();
    refreshData();
  };

  const handleAddPedido = (p: Omit<PedidoEnvio, 'id'>) => {
    addPedido(p);
    refreshData();
  };

  const handleUpdatePedido = (p: PedidoEnvio) => {
    updatePedido(p);
    refreshData();
  };

  const handleDeletePedido = (id: number) => {
    deletePedido(id);
    refreshData();
  };

  const handleUpdateLabelConfig = (cfg: LabelOptions) => {
    saveLabelConfig(cfg);
    setLabelConfig(cfg);
  };

  /* ---------------- CRM ACTIONS ---------------- */
  const handleSendMessage = (
    convId: string,
    texto: string,
    de: 'cliente' | 'agente',
    productoOfrecido?: { sku: string; nombre: string; precio: number; stock: number }
  ) => {
    addMensaje(convId, texto, de, productoOfrecido);
    refreshData();
  };

  const handleCrearVentaPedido = (data: {
    clienteNombre: string;
    telefono: string;
    direccion: DireccionEnvio;
    items: ItemPedido[];
    total: number;
    ivaTotal?: number;
    fechaEnvio?: string;
    convId?: string;
    promoCodigo?: string;
    descuento?: number;
    estadoPago?: EstadoPago;
    montoAbonado?: number;
    saldoPendiente?: number;
    recordatorioCobroFecha?: string;
    recordatorioCobroNota?: string;
  }): { success: boolean; pedidoId?: number; error?: string } => {
    if (!data.items || data.items.length === 0) {
      return { success: false, error: 'Debes agregar al menos un producto a la venta.' };
    }

    // Aggregate required quantities per physical SKU (expanding any custom combos)
    const requiredQtyBySku: Record<string, { nombre: string; qty: number }> = {};
    for (const item of data.items) {
      if (item.esCombo && item.comboItems && item.comboItems.length > 0) {
        for (const comp of item.comboItems) {
          const totalNeeded = comp.cant * item.cant;
          if (!requiredQtyBySku[comp.sku]) {
            requiredQtyBySku[comp.sku] = { nombre: comp.nombre, qty: 0 };
          }
          requiredQtyBySku[comp.sku].qty += totalNeeded;
        }
      } else {
        if (!requiredQtyBySku[item.sku]) {
          requiredQtyBySku[item.sku] = { nombre: item.nombre, qty: 0 };
        }
        requiredQtyBySku[item.sku].qty += item.cant;
      }
    }

    // Check stock for all physical items
    for (const [sku, info] of Object.entries(requiredQtyBySku)) {
      const prod = productos.find((p) => p.sku === sku);
      if (!prod) {
        return { success: false, error: `El producto ${info.nombre} no se encuentra en el inventario.` };
      }
      if (prod.stock < info.qty) {
        return {
          success: false,
          error: `Stock insuficiente para ${prod.nombre}: solicitas ${info.qty} y solo quedan ${prod.stock}.`,
        };
      }
    }

    const scheduledShipDate = data.fechaEnvio || new Date().toISOString().split('T')[0];
    const estadoPago: EstadoPago = data.estadoPago || 'completo';
    const montoAbonado =
      estadoPago === 'completo'
        ? data.total
        : Math.min(data.total, Math.max(0, Number((data.montoAbonado ?? 0).toFixed(2))));
    const saldoPendiente =
      estadoPago === 'completo'
        ? 0
        : Math.max(0, Number((data.total - montoAbonado).toFixed(2)));

    // Create the order in Envíos
    const newPedido = addPedido({
      sel: true,
      imp: false,
      fecha: new Date().toISOString().split('T')[0],
      fechaEnvio: scheduledShipDate,
      estado: 'pendiente',
      total: data.total,
      estadoPago,
      montoAbonado,
      saldoPendiente,
      recordatorioCobroFecha: estadoPago === 'completo' ? undefined : data.recordatorioCobroFecha,
      recordatorioCobroNota: estadoPago === 'completo' ? undefined : data.recordatorioCobroNota,
      recordatorioEnviado: false,
      items: data.items,
      d: data.direccion,
    });

    // Deduct stock for each physical product with automatic inventory movement
    for (const [sku, info] of Object.entries(requiredQtyBySku)) {
      adjustStock(sku, 'salida', info.qty, `Venta en pedido #${newPedido.id}`);
    }

    // Increment promo usage count if applied
    if (data.promoCodigo) {
      incrementPromocionUso(data.promoCodigo);
    }

    // Remove any previous non-won leads for this customer so only the consolidated won sale remains in Pipeline
    const currentLeads = getLeads();
    const cleanCustomerName = data.clienteNombre.trim().toLowerCase();
    const cleanPhone = data.telefono.replace(/\s+/g, '');

    const filteredLeads = currentLeads.filter((l) => {
      const matchName = l.contactoNombre.trim().toLowerCase() === cleanCustomerName;
      const matchPhone = l.telefono && l.telefono.replace(/\s+/g, '') === cleanPhone;
      if ((matchName || matchPhone) && l.etapa !== 'ganado') {
        return false;
      }
      return true;
    });
    saveLeads(filteredLeads);

    // Register ONLY the single consolidated won sale in Pipeline with full customer & payment details
    const itemsSummary = data.items.map((i) => `${i.cant}x ${i.nombre}`).join(', ');
    const promoNote =
      data.promoCodigo && data.descuento
        ? ` | Promo ${data.promoCodigo} (-$${data.descuento.toFixed(2)})`
        : '';
    const ivaNote = data.ivaTotal && data.ivaTotal > 0 ? ` | IVA: $${data.ivaTotal.toFixed(2)}` : '';
    const pagoNote =
      estadoPago === 'completo'
        ? 'Pago completo.'
        : `Abono recibido: $${montoAbonado.toFixed(2)} · Saldo pendiente: $${saldoPendiente.toFixed(2)}${data.recordatorioCobroFecha ? ` (Recordatorio: ${data.recordatorioCobroFecha})` : ''}.`;

    addLead({
      contactoNombre: data.clienteNombre,
      telefono: data.telefono,
      titulo: `Pedido #${newPedido.id}: ${itemsSummary}`,
      monto: data.total,
      etapa: 'ganado',
      prioridad: 'alta',
      fecha: new Date().toISOString().split('T')[0],
      pedidoId: newPedido.id,
      estadoPago,
      montoAbonado,
      saldoPendiente,
      recordatorioCobroFecha: estadoPago === 'completo' ? undefined : data.recordatorioCobroFecha,
      recordatorioCobroNota: estadoPago === 'completo' ? undefined : data.recordatorioCobroNota,
      recordatorioEnviado: false,
      promoCodigo: data.promoCodigo,
      notas: `${pagoNote}${promoNote}${ivaNote} Envío programado: ${scheduledShipDate}. Dirección: ${data.direccion.cp} ${data.direccion.num} ${data.direccion.cs ? 'y ' + data.direccion.cs : ''}, ${data.direccion.ci}. Ref: ${data.direccion.ref || 'Sin referencia'}`,
    });

    // Send confirmation message in conversation if convId provided
    if (data.convId) {
      const itemsList = data.items
        .map((i) => `• ${i.cant}x ${i.nombre} ($${(i.cant * i.precio).toFixed(2)})`)
        .join('\n');
      const promoLine =
        data.promoCodigo && data.descuento
          ? `\n*Código promocional (${data.promoCodigo}):* -$${data.descuento.toFixed(2)}`
          : '';
      const ivaLine =
        data.ivaTotal && data.ivaTotal > 0 ? `\n*IVA:* +$${data.ivaTotal.toFixed(2)}` : '';
      const paymentLines =
        estadoPago === 'completo'
          ? `\n*Estado de pago:* Pago completo ✅`
          : `\n*Estado de pago:* Abono registrado ⏳\n*Abono recibido:* $${montoAbonado.toFixed(2)}\n*Saldo pendiente por pagar:* $${saldoPendiente.toFixed(2)}`;

      const footerText =
        estadoPago === 'completo'
          ? 'Tu paquete ha sido enviado a la cola de despacho para imprimir la etiqueta de envío. ¡Gracias por tu compra!'
          : 'Tu pedido quedó registrado con abono parcial. Recuerda cancelar el saldo pendiente antes de despachar el envío. ¡Gracias!';

      const msg = `🎉 *¡Venta concretada con éxito!*\n\nSe ha registrado tu *Pedido #${newPedido.id}*:\n${itemsList}${promoLine}${ivaLine}\n\n*Total a pagar:* $${data.total.toFixed(2)}${paymentLines}\n*Dirección de entrega:* ${data.direccion.cp} ${data.direccion.num} ${data.direccion.cs ? 'y ' + data.direccion.cs : ''}, ${data.direccion.ci}\n${data.direccion.ref ? '*Referencia:* ' + data.direccion.ref + '\n' : ''}\n${footerText}`;
      addMensaje(data.convId, msg, 'agente');
    }

    refreshData();
    return { success: true, pedidoId: newPedido.id };
  };

  const handleRegistrarPago = (params: {
    pedidoId?: number;
    leadId?: string;
    nuevoAbonoTotal?: number;
    marcarCompleto?: boolean;
    recordatorioFecha?: string;
    recordatorioNota?: string;
  }) => {
    registrarPagoPedidoOrLead(params);
    refreshData();
  };

  const handleEnviarRecordatorioCobro = (params: {
    clienteNombre: string;
    telefono: string;
    saldoPendiente: number;
    montoTotal?: number;
    montoAbonado?: number;
    fechaRecordatorio?: string;
    nota?: string;
    pedidoId?: number;
    leadId?: string;
  }) => {
    const res = enviarRecordatorioCobroWhatsApp(params);
    refreshData();
    return res;
  };

  const handleAddLead = (lead: Omit<Lead, 'id'>) => {
    addLead(lead);
    refreshData();
  };

  const handleUpdateLead = (lead: Lead) => {
    updateLead(lead);
    refreshData();
  };

  const handleDeleteLead = (id: string) => {
    deleteLead(id);
    refreshData();
  };

  const handleAddContacto = (c: Omit<Contacto, 'id'>) => {
    addContacto(c);
    refreshData();
  };

  const handleUpdateContacto = (c: Contacto) => {
    updateContacto(c);
    refreshData();
  };

  const handleDeleteContacto = (id: string) => {
    deleteContacto(id);
    refreshData();
  };

  const handleUpdateContactoClasificacion = (contactoId: string, clasificacion: ClasificacionCliente) => {
    updateContactoClasificacion(contactoId, clasificacion);
    refreshData();
  };

  const handleSendBulkMessage = (
    segmento: ClasificacionCliente | 'todos',
    titulo: string,
    mensaje: string,
    recipientIds: string[]
  ) => {
    const result = sendBulkPersonalizedMessages({
      segmento,
      titulo,
      mensajeTemplate: mensaje,
      recipientIds,
    });
    refreshData();
    return {
      sentCount: result.sentCount,
      createdConversationsCount: result.createdConversationsCount,
    };
  };

  /* ---------------- OPCIONES DE LABORATORIO & ORGANIZACIÓN ---------------- */
  const handleAddOpcionLab = (opcion: Omit<OpcionLaboratorio, 'key'> & { key?: string }) => {
    addOpcionLaboratorio(opcion);
    refreshData();
  };

  const handleUpdateOpcionLab = (opcion: OpcionLaboratorio) => {
    updateOpcionLaboratorio(opcion);
    refreshData();
  };

  const handleDeleteOpcionLab = (key: string) => {
    deleteOpcionLaboratorio(key);
    refreshData();
  };

  const handleSaveOrgInventario = (org: OrganizacionInventario) => {
    saveOrganizacionInventario(org);
    setOrgInventario(org);
  };

  /* ---------------- PROMOCIONES ---------------- */
  const handleAddPromocion = (p: Omit<Promocion, 'id' | 'usosCount' | 'fechaCreacion'>) => {
    addPromocion(p);
    refreshData();
  };

  const handleUpdatePromocion = (p: Promocion) => {
    updatePromocion(p);
    refreshData();
  };

  const handleDeletePromocion = (id: string) => {
    deletePromocion(id);
    refreshData();
  };

  const handleSaveWhatsAppConfig = (cfg: WhatsAppConfig) => {
    saveWhatsAppConfig(cfg);
    setWhatsappConfig(cfg);
    if (cfg?.brand?.accentColor) {
      document.documentElement.style.setProperty('--accent', cfg.brand.accentColor);
    }
    if (cfg?.brand?.storeName) {
      document.title = `${cfg.brand.storeName} · CRM`;
    }
  };

  const handleResetAll = () => {
    resetAllData();
    refreshData();
    setShowResetConfirm(false);
  };

  const handleNavigateToEnviosFromClient = (clientName?: string) => {
    setActiveTab('envios');
    window.location.hash = 'envios';
    if (clientName) {
      // If client already has a pending (unprinted) order, ensure it is selected
      const existing = pedidos.find(
        (p) => !p.imp && p.d.n.toLowerCase().includes(clientName.toLowerCase())
      );
      if (existing) {
        togglePedidoSel(existing.id, true);
      }
    }
  };

  // Counts for header badges
  const lowStockCount = productos.filter((p) => p.stock <= p.min).length;
  const pendingShipmentsCount = pedidos.filter((p) => !p.imp).length;
  const unreadMessagesCount = conversaciones.reduce((sum, c) => sum + c.noLeidos, 0);

  return (
    <div className="min-h-screen flex flex-col transition-colors selection:bg-emerald-500/20"
      style={{ background: 'var(--bg)', color: 'var(--ink)' }}
    >
      {/* Main App Header with Tabs & Controls */}
      <Header
        activeTab={activeTab}
        setActiveTab={handleTabChange}
        lowStockCount={lowStockCount}
        pendingShipmentsCount={pendingShipmentsCount}
        unreadMessagesCount={unreadMessagesCount}
        theme={theme}
        setTheme={handleSetTheme}
        brand={whatsappConfig.brand}
      />

      {/* Main View Area */}
      <main className="flex-1 pb-12">
        {activeTab === 'inventario' && (
          <InventarioView
            productos={productos}
            movimientos={movimientos}
            orgInventario={orgInventario}
            onSaveOrgInventario={handleSaveOrgInventario}
            onAdjustStock={handleAdjustStock}
            onAddProduct={handleAddProduct}
            onUpdateProduct={handleUpdateProduct}
            onDeleteProduct={handleDeleteProduct}
            isModalOpen={isProductModalOpen}
            setIsModalOpen={setIsProductModalOpen}
          />
        )}

        {activeTab === 'envios' && (
          <EnviosView
            pedidos={pedidos}
            productos={productos}
            contactos={contactos}
            labelConfig={labelConfig}
            onUpdateLabelConfig={handleUpdateLabelConfig}
            onTogglePedidoSel={handleTogglePedidoSel}
            onSetAllPedidosSel={handleSetAllPedidosSel}
            onSelectPedidoIds={handleSelectPedidoIds}
            onMarkPedidosImpresos={handleMarkPedidosImpresos}
            onResetPedidosImp={handleResetPedidosImp}
            onAddPedido={handleAddPedido}
            onUpdatePedido={handleUpdatePedido}
            onDeletePedido={handleDeletePedido}
            onRegistrarPago={handleRegistrarPago}
            onEnviarRecordatorioCobro={handleEnviarRecordatorioCobro}
            isOrderModalOpen={isOrderModalOpen}
            setIsOrderModalOpen={setIsOrderModalOpen}
          />
        )}

        {activeTab === 'bandeja' && (
          <BandejaView
            conversaciones={conversaciones}
            productos={productos}
            contactos={contactos}
            leads={leads}
            pedidos={pedidos}
            opcionesLab={opcionesLab}
            orgInventario={orgInventario}
            promociones={promociones}
            brand={whatsappConfig.brand}
            onSendMessage={handleSendMessage}
            onCrearVentaPedido={handleCrearVentaPedido}
            onRegistrarPago={handleRegistrarPago}
            onEnviarRecordatorioCobro={handleEnviarRecordatorioCobro}
            onAddLead={handleAddLead}
            onUpdateLead={handleUpdateLead}
            onUpdateContacto={handleUpdateContacto}
            onUpdateContactoClasificacion={handleUpdateContactoClasificacion}
            onNavigateToEnvios={handleNavigateToEnviosFromClient}
            onNavigateToInventario={() => handleTabChange('inventario')}
            onNavigateToPipeline={() => handleTabChange('pipeline')}
          />
        )}

        {activeTab === 'pipeline' && (
          <PipelineView
            leads={leads}
            contactos={contactos}
            productos={productos}
            promociones={promociones}
            opcionesLab={opcionesLab}
            onAddLead={handleAddLead}
            onUpdateLead={handleUpdateLead}
            onDeleteLead={handleDeleteLead}
            onAddPromocion={handleAddPromocion}
            onUpdatePromocion={handleUpdatePromocion}
            onDeletePromocion={handleDeletePromocion}
            onRegistrarPago={handleRegistrarPago}
            onEnviarRecordatorioCobro={handleEnviarRecordatorioCobro}
            onNavigateToEnvios={handleNavigateToEnviosFromClient}
            onUpdateContactoClasificacion={handleUpdateContactoClasificacion}
          />
        )}

        {activeTab === 'contactos' && (
          <ContactosView
            contactos={contactos}
            pedidos={pedidos}
            leads={leads}
            opcionesLab={opcionesLab}
            onAddContacto={handleAddContacto}
            onUpdateContacto={handleUpdateContacto}
            onDeleteContacto={handleDeleteContacto}
            onRegistrarPago={handleRegistrarPago}
            onEnviarRecordatorioCobro={handleEnviarRecordatorioCobro}
            onNavigateToBandeja={() => handleTabChange('bandeja')}
            onNavigateToEnvios={handleNavigateToEnviosFromClient}
          />
        )}

        {activeTab === 'laboratorio' && (
          <LaboratorioView
            contactos={contactos}
            mensajesMasivos={mensajesMasivos}
            opcionesLab={opcionesLab}
            onAddOpcionLab={handleAddOpcionLab}
            onUpdateOpcionLab={handleUpdateOpcionLab}
            onDeleteOpcionLab={handleDeleteOpcionLab}
            onSendBulkMessage={handleSendBulkMessage}
            onUpdateContactoClasificacion={handleUpdateContactoClasificacion}
            onNavigateToBandeja={() => handleTabChange('bandeja')}
          />
        )}

        {activeTab === 'ajustes' && (
          <AjustesView
            config={whatsappConfig}
            onSaveConfig={handleSaveWhatsAppConfig}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t py-4 px-6 text-center text-xs" style={{ borderColor: 'var(--line)', color: 'var(--muted)', background: 'var(--surface)' }}>
        {whatsappConfig.brand?.storeName || 'FERRYCHAT'} · {whatsappConfig.brand?.slogan || 'Inventario, Envíos y Mensajería'} · Operando en modo local/autónomo
      </footer>

      {/* Reset Confirmation Modal */}
      {showResetConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div
            className="w-full max-w-sm rounded-xl border p-5 shadow-xl animate-in zoom-in-95 duration-100"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <h4 className="text-base font-bold mb-2" style={{ color: 'var(--ink)' }}>
              ¿Restablecer datos de prueba?
            </h4>
            <p className="text-sm mb-4 leading-relaxed" style={{ color: 'var(--muted)' }}>
              Se reiniciarán el inventario, movimientos, pedidos de envío y contactos a los valores iniciales de demostración.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowResetConfirm(false)}
                className="rounded-lg border px-3.5 py-1.5 text-xs font-semibold"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              >
                Cancelar
              </button>
              <button
                onClick={handleResetAll}
                className="rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white"
                style={{ background: 'var(--accent)' }}
              >
                Sí, restablecer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
