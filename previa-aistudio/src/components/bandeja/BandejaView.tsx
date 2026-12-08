import React, { useState, useEffect } from 'react';
import {
  MessageSquare,
  Search,
  Send,
  User,
  Truck,
  Check,
  CheckCheck,
  Package,
  Sparkles,
  Kanban,
  FileText,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  MapPin,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Tag,
  Layers,
  ChevronRight,
  FlaskConical,
  X,
  Maximize2,
  CheckSquare,
  Square,
  Calendar,
  Bell,
  Wallet,
} from 'lucide-react';
import {
  Conversacion,
  Producto,
  Contacto,
  Lead,
  PedidoEnvio,
  ItemPedido,
  DireccionEnvio,
  ClasificacionCliente,
  BrandConfig,
  DireccionContacto,
  OpcionLaboratorio,
  OrganizacionInventario,
  Promocion,
  ComboComponente,
  EstadoPago,
} from '@/types';
import {
  INITIAL_OPCIONES_LAB,
  INITIAL_ORG_INVENTARIO,
  INITIAL_PROMOCIONES,
  getContactDirecciones,
} from '@/lib/constants';
import { addDireccionContacto } from '@/lib/storage';

const getTodayIso = () => new Date().toISOString().split('T')[0];

const formatShortDate = (isoDate: string) => {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dateObj = new Date(y, m - 1, d);
  return dateObj.toLocaleDateString('es-EC', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });
};

interface BandejaViewProps {
  conversaciones: Conversacion[];
  productos: Producto[];
  contactos: Contacto[];
  leads: Lead[];
  pedidos?: PedidoEnvio[];
  opcionesLab?: OpcionLaboratorio[];
  orgInventario?: OrganizacionInventario;
  promociones?: Promocion[];
  brand?: BrandConfig;
  onSendMessage: (
    convId: string,
    texto: string,
    de: 'cliente' | 'agente',
    productoOfrecido?: { sku: string; nombre: string; precio: number; stock: number }
  ) => void;
  onCrearVentaPedido: (data: {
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
  }) => { success: boolean; pedidoId?: number; error?: string };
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
  onAddLead: (lead: Omit<Lead, 'id'>) => void;
  onUpdateLead: (lead: Lead) => void;
  onUpdateContacto?: (c: Contacto) => void;
  onUpdateContactoClasificacion: (contactoId: string, clasificacion: ClasificacionCliente) => void;
  onNavigateToEnvios: (clientName?: string) => void;
  onNavigateToInventario: () => void;
  onNavigateToPipeline: () => void;
}

const TEMPLATES_FERRETERIA = [
  '¡Hola! Tu pedido ha sido preparado y embalado. Pronto te compartiremos la guía de envío.',
  'Estimado cliente, tenemos stock disponible para entrega inmediata y envíos a nivel nacional.',
  'Adjuntamos la cotización solicitada con precios especiales y descuentos por compra mayorista.',
  'Por favor indícanos tu dirección exacta (calle principal, número y referencia) para generar la etiqueta de despacho.',
];

const getMensajeSolicitudDatos = (brandName: string = 'Ferretería El Martillo') => `¡Hola! Bienvenido a ${brandName} 🛠️. Para procesar tu pedido y coordinar el envío de tus productos, por favor compártenos tus datos de entrega:

1️⃣ Nombre completo
2️⃣ Teléfono de contacto / WhatsApp
3️⃣ Dirección exacta (Calle principal, número y calle secundaria)
4️⃣ Sector / Barrio y Ciudad
5️⃣ Referencia para el repartidor`;

const STAGE_OPTIONS: Array<{ key: Lead['etapa']; label: string }> = [
  { key: 'nuevo', label: 'Nuevo lead' },
  { key: 'conversacion', label: 'En conversación' },
  { key: 'cotizacion', label: 'Cotización enviada' },
  { key: 'negociacion', label: 'En negociación' },
  { key: 'ganado', label: 'Venta ganada' },
  { key: 'perdido', label: 'Perdido' },
];

export const BandejaView: React.FC<BandejaViewProps> = ({
  conversaciones,
  productos,
  contactos,
  leads,
  pedidos = [],
  opcionesLab = INITIAL_OPCIONES_LAB,
  orgInventario = INITIAL_ORG_INVENTARIO,
  promociones = INITIAL_PROMOCIONES,
  brand,
  onSendMessage,
  onCrearVentaPedido,
  onRegistrarPago,
  onEnviarRecordatorioCobro,
  onAddLead,
  onUpdateLead,
  onUpdateContacto,
  onUpdateContactoClasificacion,
  onNavigateToEnvios,
  onNavigateToInventario,
  onNavigateToPipeline,
}) => {
  const [selectedConvId, setSelectedConvId] = useState<string>(conversaciones[0]?.id || '');
  const [inputText, setInputText] = useState('');
  const [filterQuery, setFilterQuery] = useState('');
  const [showTemplates, setShowTemplates] = useState(false);
  const [showCatalogSelector, setShowCatalogSelector] = useState(false);

  // Right panel view: 'venta' (primary) | 'cliente' (ficha)
  const [activeSideTab, setActiveSideTab] = useState<'venta' | 'cliente'>('venta');

  // Active conversation & matching contact
  const activeConv = conversaciones.find((c) => c.id === selectedConvId) || conversaciones[0];
  const activeContact = contactos.find(
    (c) => c.id === activeConv?.contactoId || c.nombre.toLowerCase() === activeConv?.nombre.toLowerCase()
  );

  // Leads for active customer
  const clientLeads = leads.filter(
    (l) =>
      (activeConv && l.contactoNombre.toLowerCase().includes(activeConv.nombre.toLowerCase())) ||
      (activeConv && l.telefono && l.telefono.replace(/\s+/g, '') === activeConv.telefono.replace(/\s+/g, ''))
  );

  // Cart / Sale items
  const [cartItems, setCartItems] = useState<ItemPedido[]>([]);
  const [selectedProductSku, setSelectedProductSku] = useState<string>('');
  const [selectedProductQty, setSelectedProductQty] = useState<number>(1);
  const [productSearchQuery, setProductSearchQuery] = useState<string>('');
  const [offerSearchQuery, setOfferSearchQuery] = useState<string>('');

  // Large Catalog Selection Modal (opened via Lupa)
  const [isCatalogModalOpen, setIsCatalogModalOpen] = useState(false);
  const [modalSearch, setModalSearch] = useState('');
  const [modalFamilia, setModalFamilia] = useState('todas');
  const [modalSubfamilia, setModalSubfamilia] = useState('todas');
  const [modalCategoria, setModalCategoria] = useState('todas');
  const [modalOnlyAvailable, setModalOnlyAvailable] = useState(true);
  const [catalogSelectionMap, setCatalogSelectionMap] = useState<Record<string, number>>({});

  // Custom Combo Builder ("Personalizado") Modal
  const [isComboModalOpen, setIsComboModalOpen] = useState(false);
  const [comboNombre, setComboNombre] = useState('Combo Personalizado');
  const [comboSearch, setComboSearch] = useState('');
  const [comboFamilia, setComboFamilia] = useState('todas');
  const [comboCategoria, setComboCategoria] = useState('todas');
  const [comboComponents, setComboComponents] = useState<ComboComponente[]>([]);
  const [comboPriceMode, setComboPriceMode] = useState<'mantener' | 'nuevo'>('mantener');
  const [comboCustomPrice, setComboCustomPrice] = useState<string>('');
  const [comboGrabaIva, setComboGrabaIva] = useState<boolean>(true);
  const [comboIvaPct, setComboIvaPct] = useState<string>('15');
  const [comboError, setComboError] = useState<string | null>(null);

  // Promo Code checkout state
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [appliedPromoCode, setAppliedPromoCode] = useState<string | null>(null);
  const [promoFeedback, setPromoFeedback] = useState<{ type: 'error' | 'ok'; text: string } | null>(null);

  // Delivery / Order address form state & scheduled shipping date
  const [destNombre, setDestNombre] = useState<string>('');
  const [destTelefono, setDestTelefono] = useState<string>('');
  const [destCp, setDestCp] = useState<string>('');
  const [destNum, setDestNum] = useState<string>('');
  const [destCs, setDestCs] = useState<string>('');
  const [destSec, setDestSec] = useState<string>('');
  const [destCi, setDestCi] = useState<string>('Quito');
  const [destPr, setDestPr] = useState<string>('Pichincha');
  const [destRef, setDestRef] = useState<string>('');
  const [fechaEnvio, setFechaEnvio] = useState<string>(getTodayIso);

  // Multi-address selection state for Sale
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [saveToContactChecked, setSaveToContactChecked] = useState<boolean>(false);
  const [saveAddressLabel, setSaveAddressLabel] = useState<string>('Dirección adicional');

  // Inline address form in Ficha Cliente
  const [showAddAddressInFicha, setShowAddAddressInFicha] = useState<boolean>(false);
  const [fichaDirEtiqueta, setFichaDirEtiqueta] = useState<string>('Casa');
  const [fichaDirCp, setFichaDirCp] = useState<string>('');
  const [fichaDirNum, setFichaDirNum] = useState<string>('');
  const [fichaDirCs, setFichaDirCs] = useState<string>('');
  const [fichaDirSec, setFichaDirSec] = useState<string>('');
  const [fichaDirCi, setFichaDirCi] = useState<string>('Quito');
  const [fichaDirPr, setFichaDirPr] = useState<string>('Pichincha');
  const [fichaDirRef, setFichaDirRef] = useState<string>('');
  const [fichaDirEsPrincipal, setFichaDirEsPrincipal] = useState<boolean>(false);

  // Payment classification & reminder state (Pago completo vs Solo abono)
  const [estadoPago, setEstadoPago] = useState<'completo' | 'abono'>('completo');
  const [montoAbonadoInput, setMontoAbonadoInput] = useState<string>('');
  const [recordatorioCobroFecha, setRecordatorioCobroFecha] = useState<string>(getTodayIso);
  const [recordatorioCobroNota, setRecordatorioCobroNota] = useState<string>('');

  // Sale result state
  const [saleError, setSaleError] = useState<string | null>(null);
  const [saleSuccess, setSaleSuccess] = useState<{
    pedidoId: number;
    total: number;
    estadoPago: EstadoPago;
    montoAbonado: number;
    saldoPendiente: number;
    recordatorioFecha?: string;
  } | null>(null);

  // New Deal inside Ficha Cliente
  const [showNewDealForm, setShowNewDealForm] = useState(false);
  const [newDealTitle, setNewDealTitle] = useState('');
  const [newDealAmount, setNewDealAmount] = useState<number | string>(100);
  const [newDealStage, setNewDealStage] = useState<Lead['etapa']>('nuevo');

  const contactAddresses = activeContact ? getContactDirecciones(activeContact) : [];

  // Derived taxonomies for classification in Large Catalog & Combo modals
  const allFamilias = Array.from(
    new Set([...orgInventario.familias, ...productos.map((p) => p.familia || 'General')])
  );
  const allModalSubfamilias = Array.from(
    new Set([
      ...orgInventario.subfamilias
        .filter((s) => modalFamilia === 'todas' || s.familia === modalFamilia)
        .map((s) => s.nombre),
      ...productos
        .filter((p) => modalFamilia === 'todas' || (p.familia || 'General') === modalFamilia)
        .map((p) => p.subfamilia || 'General'),
    ])
  );
  const allCategorias = Array.from(
    new Set([...orgInventario.categorias, ...productos.map((p) => p.categoria || 'General')])
  );

  const handleSelectAddressForOrder = (dir: DireccionContacto) => {
    setSelectedAddressId(dir.id);
    setDestCp(dir.cp || '');
    setDestNum(dir.num || '');
    setDestCs(dir.cs || '');
    setDestSec(dir.sec || '');
    setDestCi(dir.ci || 'Quito');
    setDestPr(dir.pr || 'Pichincha');
    setDestRef(dir.ref || '');
  };

  const handleAddAddressFromFicha = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeContact || !fichaDirCp.trim() || !fichaDirCi.trim()) return;

    const newDir = addDireccionContacto(activeContact.id, {
      etiqueta: fichaDirEtiqueta.trim() || 'Dirección',
      cp: fichaDirCp.trim(),
      num: fichaDirNum.trim(),
      cs: fichaDirCs.trim(),
      sec: fichaDirSec.trim(),
      ci: fichaDirCi.trim(),
      pr: fichaDirPr.trim(),
      ref: fichaDirRef.trim(),
      esPrincipal: fichaDirEsPrincipal,
    });

    if (onUpdateContacto) {
      const currentDirs =
        activeContact.direcciones && activeContact.direcciones.length > 0
          ? activeContact.direcciones
          : getContactDirecciones(activeContact);
      const updatedDirs = fichaDirEsPrincipal
        ? [...currentDirs.map((d) => ({ ...d, esPrincipal: false })), newDir]
        : [...currentDirs, newDir];
      onUpdateContacto({
        ...activeContact,
        direcciones: updatedDirs,
        direccion: fichaDirEsPrincipal ? `${newDir.cp} ${newDir.num || ''}`.trim() : activeContact.direccion,
        ciudad: fichaDirEsPrincipal ? newDir.ci : activeContact.ciudad,
      });
    }

    setFichaDirCp('');
    setFichaDirNum('');
    setFichaDirCs('');
    setFichaDirSec('');
    setFichaDirRef('');
    setShowAddAddressInFicha(false);
  };

  // Auto-fill delivery form whenever conversation or activeContact changes
  useEffect(() => {
    if (activeConv) {
      setDestNombre(activeConv.nombre);
      setDestTelefono(activeConv.telefono.replace(/\s+/g, ''));

      const dirs = activeContact ? getContactDirecciones(activeContact) : [];
      if (dirs.length > 0) {
        const primary = dirs.find((d) => d.esPrincipal) || dirs[0];
        setSelectedAddressId(primary.id);
        setDestCp(primary.cp || '');
        setDestNum(primary.num || '');
        setDestCs(primary.cs || '');
        setDestSec(primary.sec || '');
        setDestCi(primary.ci || 'Quito');
        setDestPr(primary.pr || 'Pichincha');
        setDestRef(primary.ref || '');
      } else if (activeContact?.direccion) {
        setSelectedAddressId('');
        setDestCp(activeContact.direccion);
        setDestCi(activeContact.ciudad || 'Quito');
      } else {
        if (activeConv.nombre.toLowerCase().includes('maría')) {
          setDestCp('Av. Amazonas');
          setDestNum('N34-12');
          setDestCs('Av. Atahualpa');
          setDestSec('La Carolina');
          setDestCi('Quito');
          setDestPr('Pichincha');
          setDestRef('Edificio azul, frente a la farmacia');
        } else if (activeConv.nombre.toLowerCase().includes('luis')) {
          setDestCp('Av. Francisco de Orellana');
          setDestNum('215');
          setDestCs('Víctor Hugo Sicouret');
          setDestSec('Urdesa Central');
          setDestCi('Guayaquil');
          setDestPr('Guayas');
          setDestRef('Casa de dos pisos, portón negro');
        } else if (activeConv.nombre.toLowerCase().includes('carmen')) {
          setDestCp('Calle Larga');
          setDestNum('7-45');
          setDestCs('Hermano Miguel');
          setDestSec('Centro Histórico');
          setDestCi('Cuenca');
          setDestPr('Azuay');
          setDestRef('Junto a la panadería');
        } else {
          setDestCp('');
          setDestNum('');
          setDestCs('');
          setDestSec('');
          setDestCi('Quito');
          setDestPr('Pichincha');
          setDestRef('');
        }
      }

      setSaleError(null);
      setSaleSuccess(null);
      setEstadoPago('completo');
      setMontoAbonadoInput('');
      setRecordatorioCobroFecha(getTodayIso());
      setRecordatorioCobroNota('');
      setShowNewDealForm(false);
      setShowAddAddressInFicha(false);
      setSaveToContactChecked(false);
    }
  }, [selectedConvId, activeContact?.id]);

  const filteredConvs = conversaciones.filter((c) => {
    const q = filterQuery.toLowerCase();
    return (
      !q ||
      c.nombre.toLowerCase().includes(q) ||
      c.telefono.includes(q) ||
      c.ultimoMensaje.toLowerCase().includes(q)
    );
  });

  const handleSend = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim() || !activeConv) return;
    onSendMessage(activeConv.id, inputText.trim(), 'agente');
    setInputText('');
  };

  const handleSelectTemplate = (template: string) => {
    setInputText(template);
    setShowTemplates(false);
  };

  const handleSendRequestDataMessage = () => {
    if (!activeConv) return;
    onSendMessage(
      activeConv.id,
      getMensajeSolicitudDatos(brand?.storeName || 'Ferretería El Martillo'),
      'agente'
    );
  };

  const handleSimulateClientResponse = () => {
    if (!activeConv) return;
    const clientName = activeConv.nombre;
    const clientPhone = activeConv.telefono;

    let sampleAddressText = '';
    if (clientName.toLowerCase().includes('maría')) {
      sampleAddressText = `¡Hola! Claro que sí, mis datos para el despacho son:
• Nombre: María Pérez
• Teléfono: ${clientPhone}
• Dirección: Av. Amazonas N34-12 y Av. Atahualpa, Sector La Carolina
• Ciudad: Quito, Pichincha
• Referencia: Edificio azul frente a farmacia

Por favor confírmenme el pedido de los 2 martillos de 16 oz y el juego de brocas.`;
      setDestCp('Av. Amazonas');
      setDestNum('N34-12');
      setDestCs('Av. Atahualpa');
      setDestSec('La Carolina');
      setDestCi('Quito');
      setDestPr('Pichincha');
      setDestRef('Edificio azul frente a farmacia');
      if (cartItems.length === 0) {
        setCartItems([
          { sku: 'MAR-016', nombre: 'Martillo de carpintero 16 oz', cant: 2, precio: 9.5, ivaPorcentaje: 15 },
          { sku: 'BRO-020', nombre: 'Juego de brocas, 20 piezas', cant: 1, precio: 14.8, ivaPorcentaje: 15 },
        ]);
      }
    } else if (clientName.toLowerCase().includes('luis')) {
      sampleAddressText = `Buenas tardes, envío los datos de entrega:
• Nombre: Luis Andrade
• Teléfono: ${clientPhone}
• Dirección: Av. Francisco de Orellana 215 y Víctor Hugo Sicouret, Urdesa Central
• Ciudad: Guayaquil, Guayas
• Referencia: Casa de dos pisos con portón negro

Favor incluir el taladro percutor de 600W.`;
      setDestCp('Av. Francisco de Orellana');
      setDestNum('215');
      setDestCs('Víctor Hugo Sicouret');
      setDestSec('Urdesa Central');
      setDestCi('Guayaquil');
      setDestPr('Guayas');
      setDestRef('Casa de dos pisos con portón negro');
      if (cartItems.length === 0) {
        setCartItems([
          { sku: 'TAL-600', nombre: 'Taladro percutor 600 W', cant: 1, precio: 62.0, ivaPorcentaje: 15 },
        ]);
      }
    } else {
      sampleAddressText = `Hola, envío mis datos:
• Nombre: ${clientName}
• Teléfono: ${clientPhone}
• Dirección: Calle Principal N10-20 y Secundaria
• Ciudad: Quito, Pichincha
• Referencia: Casa esquinera`;
      setDestCp('Calle Principal');
      setDestNum('N10-20');
      setDestCs('Calle Secundaria');
      setDestSec('Centro');
      setDestCi('Quito');
      setDestPr('Pichincha');
      setDestRef('Casa esquinera');
    }

    onSendMessage(activeConv.id, sampleAddressText, 'cliente');
    setActiveSideTab('venta');
  };

  /* ------------------- Product Selection Logic ------------------- */
  const handleAddProductToCart = (prod: Producto, cant = 1) => {
    setSaleError(null);
    setSaleSuccess(null);
    const prodIvaPct = prod.grabaIva === false ? 0 : (prod.ivaPorcentaje ?? 15);
    setCartItems((prev) => {
      const existingIndex = prev.findIndex((i) => i.sku === prod.sku && !i.esCombo);
      if (existingIndex >= 0) {
        const updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          cant: updated[existingIndex].cant + cant,
        };
        return updated;
      }
      return [
        ...prev,
        {
          sku: prod.sku,
          nombre: prod.nombre,
          cant,
          precio: prod.precio,
          ivaPorcentaje: prodIvaPct,
        },
      ];
    });
  };

  const handleUpdateItemQty = (sku: string, delta: number) => {
    setCartItems((prev) =>
      prev
        .map((it) => {
          if (it.sku === sku) {
            const newQty = it.cant + delta;
            return newQty > 0 ? { ...it, cant: newQty } : null;
          }
          return it;
        })
        .filter(Boolean) as ItemPedido[]
    );
  };

  const handleRemoveCartItem = (sku: string) => {
    setCartItems((prev) => prev.filter((i) => i.sku !== sku));
  };

  const handleOfferProductInChat = (prod: Producto) => {
    if (!activeConv) return;
    const msg = `📦 Te ofrecemos: *${prod.nombre}* (${prod.sku})\n• Precio: $${prod.precio.toFixed(2)} por ${prod.unidad}\n• Stock disponible: ${prod.stock} unidades\n\n¿Deseas agregarlo a tu pedido?`;
    onSendMessage(activeConv.id, msg, 'agente', {
      sku: prod.sku,
      nombre: prod.nombre,
      precio: prod.precio,
      stock: prod.stock,
    });
    setShowCatalogSelector(false);
  };

  const handleClientSelectsProduct = (prodData: { sku: string; nombre: string; precio: number; stock: number }) => {
    const prod = productos.find((p) => p.sku === prodData.sku);
    if (prod) {
      handleAddProductToCart(prod, 1);
    } else {
      handleAddProductToCart(
        {
          id: prodData.sku,
          sku: prodData.sku,
          nombre: prodData.nombre,
          precio: prodData.precio,
          stock: prodData.stock,
          min: 1,
          unidad: 'unidad',
        },
        1
      );
    }
    if (activeConv) {
      onSendMessage(activeConv.id, `¡Sí, por favor! Agreguen 1x ${prodData.nombre} a mi pedido.`, 'cliente');
    }
    setActiveSideTab('venta');
  };

  /* ------------------- Large Catalog Modal Handlers (Lupa) ------------------- */
  const openLargeCatalogModal = () => {
    setModalSearch(productSearchQuery);
    setModalFamilia('todas');
    setModalSubfamilia('todas');
    setModalCategoria('todas');
    setCatalogSelectionMap({});
    setIsCatalogModalOpen(true);
  };

  const modalFilteredProducts = productos.filter((p) => {
    const q = modalSearch.trim().toLowerCase();
    const matchQ =
      !q ||
      p.sku.toLowerCase().includes(q) ||
      p.nombre.toLowerCase().includes(q) ||
      (p.categoria && p.categoria.toLowerCase().includes(q)) ||
      (p.familia && p.familia.toLowerCase().includes(q));
    const matchFam = modalFamilia === 'todas' || (p.familia || 'General') === modalFamilia;
    const matchSub = modalSubfamilia === 'todas' || (p.subfamilia || 'General') === modalSubfamilia;
    const matchCat = modalCategoria === 'todas' || (p.categoria || 'General') === modalCategoria;
    const matchAvail = !modalOnlyAvailable || p.stock > 0;
    return matchQ && matchFam && matchSub && matchCat && matchAvail;
  });

  const toggleCatalogItemSelect = (prod: Producto) => {
    if (prod.stock <= 0) return;
    setCatalogSelectionMap((prev) => {
      const next = { ...prev };
      if (next[prod.sku]) {
        delete next[prod.sku];
      } else {
        next[prod.sku] = 1;
      }
      return next;
    });
  };

  const updateCatalogItemQty = (sku: string, qty: number, maxStock: number) => {
    const safeQty = Math.max(1, Math.min(maxStock || 999, qty));
    setCatalogSelectionMap((prev) => ({ ...prev, [sku]: safeQty }));
  };

  const handleAddSelectedFromCatalog = () => {
    const entries = Object.entries(catalogSelectionMap);
    if (entries.length === 0) return;
    for (const [sku, qty] of entries) {
      const prod = productos.find((p) => p.sku === sku);
      if (prod && qty > 0) {
        handleAddProductToCart(prod, qty);
      }
    }
    setCatalogSelectionMap({});
    setProductSearchQuery('');
    setSelectedProductSku('');
    setIsCatalogModalOpen(false);
  };

  /* ------------------- "Personalizado" Combo Builder Handlers ------------------- */
  const openComboModal = () => {
    setComboNombre('Combo Personalizado');
    setComboSearch('');
    setComboFamilia('todas');
    setComboCategoria('todas');
    setComboComponents([]);
    setComboPriceMode('mantener');
    setComboCustomPrice('');
    setComboGrabaIva(true);
    setComboIvaPct('15');
    setComboError(null);
    setIsComboModalOpen(true);
  };

  const comboSummedPrice = comboComponents.reduce(
    (sum, item) => sum + item.cant * item.precioUnit,
    0
  );

  const toggleComboComponent = (prod: Producto) => {
    if (prod.stock <= 0) return;
    setComboError(null);
    setComboComponents((prev) => {
      const exists = prev.find((c) => c.sku === prod.sku);
      if (exists) {
        return prev.filter((c) => c.sku !== prod.sku);
      }
      return [
        ...prev,
        {
          sku: prod.sku,
          nombre: prod.nombre,
          cant: 1,
          precioUnit: prod.precio,
        },
      ];
    });
  };

  const updateComboComponentQty = (sku: string, delta: number) => {
    setComboComponents((prev) =>
      prev
        .map((c) => {
          if (c.sku === sku) {
            const nextQty = c.cant + delta;
            return nextQty > 0 ? { ...c, cant: nextQty } : null;
          }
          return c;
        })
        .filter(Boolean) as ComboComponente[]
    );
  };

  const handleAddComboToCart = () => {
    setComboError(null);
    if (comboComponents.length === 0) {
      setComboError('Selecciona al menos un producto para armar el combo personalizado.');
      return;
    }

    const parsedCustom = parseFloat(comboCustomPrice);
    if (comboPriceMode === 'nuevo' && (Number.isNaN(parsedCustom) || parsedCustom < 0)) {
      setComboError('Ingresa un precio válido para el combo.');
      return;
    }

    const parsedComboIva = parseFloat(comboIvaPct);
    if (comboGrabaIva && (Number.isNaN(parsedComboIva) || parsedComboIva < 0 || parsedComboIva > 100)) {
      setComboError('Ingresa una tarifa de IVA válida entre 0% y 100%.');
      return;
    }

    const finalComboPrice =
      comboPriceMode === 'mantener'
        ? Number(comboSummedPrice.toFixed(2))
        : Number(parsedCustom.toFixed(2));

    const finalComboIva = comboGrabaIva ? Number(parsedComboIva.toFixed(2)) : 0;

    const componentsSummary = comboComponents
      .map((c) => `${c.cant}x ${c.nombre}`)
      .join(' + ');
    const comboTitle = comboNombre.trim() || 'Combo Personalizado';

    setSaleError(null);
    setSaleSuccess(null);
    setCartItems((prev) => [
      ...prev,
      {
        sku: `COMBO-${Date.now().toString().slice(-5)}`,
        nombre: `${comboTitle} (${componentsSummary})`,
        cant: 1,
        precio: finalComboPrice,
        ivaPorcentaje: finalComboIva,
        esCombo: true,
        comboItems: comboComponents,
      },
    ]);

    setIsComboModalOpen(false);
  };

  const comboFilteredProducts = productos.filter((p) => {
    const q = comboSearch.trim().toLowerCase();
    const matchQ =
      !q ||
      p.sku.toLowerCase().includes(q) ||
      p.nombre.toLowerCase().includes(q);
    const matchFam = comboFamilia === 'todas' || (p.familia || 'General') === comboFamilia;
    const matchCat = comboCategoria === 'todas' || (p.categoria || 'General') === comboCategoria;
    return matchQ && matchFam && matchCat && p.stock > 0;
  });

  /* ------------------- Promo Code Calculations ------------------- */
  const subtotalVenta = cartItems.reduce((sum, item) => sum + item.cant * item.precio, 0);
  const activePromos = promociones.filter((p) => p.activa);
  const appliedPromo = appliedPromoCode
    ? activePromos.find((p) => p.codigo.toUpperCase() === appliedPromoCode.toUpperCase())
    : undefined;

  const computePromoDiscount = (promo?: Promocion): { eligibleSubtotal: number; discount: number } => {
    if (!promo || cartItems.length === 0) return { eligibleSubtotal: 0, discount: 0 };

    let eligibleSubtotal = 0;
    if (promo.aplicaATodos) {
      eligibleSubtotal = subtotalVenta;
    } else {
      for (const item of cartItems) {
        if (item.esCombo && item.comboItems && item.comboItems.length > 0) {
          const comboBaseSum = item.comboItems.reduce((s, c) => s + c.cant * c.precioUnit, 0);
          const eligibleBaseSum = item.comboItems
            .filter((c) => promo.productosSkus.includes(c.sku))
            .reduce((s, c) => s + c.cant * c.precioUnit, 0);
          if (comboBaseSum > 0 && eligibleBaseSum > 0) {
            const share = eligibleBaseSum / comboBaseSum;
            eligibleSubtotal += item.cant * item.precio * share;
          }
        } else if (promo.productosSkus.includes(item.sku)) {
          eligibleSubtotal += item.cant * item.precio;
        }
      }
    }

    if (eligibleSubtotal <= 0) return { eligibleSubtotal: 0, discount: 0 };

    const rawDiscount =
      promo.tipoDescuento === 'porcentaje'
        ? eligibleSubtotal * (promo.valor / 100)
        : promo.valor;

    const discount = Number(Math.min(eligibleSubtotal, rawDiscount).toFixed(2));
    return { eligibleSubtotal, discount };
  };

  const getItemIvaPct = (item: ItemPedido): number => {
    if (item.ivaPorcentaje !== undefined) return item.ivaPorcentaje;
    const prod = productos.find((p) => p.sku === item.sku);
    if (!prod) return 15;
    return prod.grabaIva === false ? 0 : (prod.ivaPorcentaje ?? 15);
  };

  const getItemEligibleBase = (item: ItemPedido, promo?: Promocion): number => {
    if (!promo) return 0;
    const lineBase = item.cant * item.precio;
    if (promo.aplicaATodos) return lineBase;
    if (item.esCombo && item.comboItems && item.comboItems.length > 0) {
      const comboBaseSum = item.comboItems.reduce((s, c) => s + c.cant * c.precioUnit, 0);
      const eligibleBaseSum = item.comboItems
        .filter((c) => promo.productosSkus.includes(c.sku))
        .reduce((s, c) => s + c.cant * c.precioUnit, 0);
      return comboBaseSum > 0 && eligibleBaseSum > 0 ? lineBase * (eligibleBaseSum / comboBaseSum) : 0;
    }
    return promo.productosSkus.includes(item.sku) ? lineBase : 0;
  };

  const { eligibleSubtotal: promoEligibleBase, discount: promoDiscount } = computePromoDiscount(appliedPromo);

  const ivaVenta = Number(
    cartItems
      .reduce((sum, item) => {
        const lineBase = item.cant * item.precio;
        const ivaPct = getItemIvaPct(item);
        if (ivaPct <= 0) return sum;
        const itemEligible = getItemEligibleBase(item, appliedPromo);
        const itemDiscount =
          promoEligibleBase > 0 && itemEligible > 0
            ? promoDiscount * (itemEligible / promoEligibleBase)
            : 0;
        const netBase = Math.max(0, lineBase - itemDiscount);
        return sum + netBase * (ivaPct / 100);
      }, 0)
      .toFixed(2)
  );

  const totalVenta = Math.max(0, Number((subtotalVenta - promoDiscount + ivaVenta).toFixed(2)));

  const handleApplyPromoCode = (codeToApply?: string) => {
    const clean = (codeToApply ?? promoCodeInput).trim().toUpperCase();
    if (!clean) {
      setPromoFeedback({ type: 'error', text: 'Escribe un código promocional.' });
      return;
    }
    const found = promociones.find((p) => p.codigo.toUpperCase() === clean);
    if (!found) {
      setPromoFeedback({ type: 'error', text: `El código "${clean}" no existe.` });
      return;
    }
    if (!found.activa) {
      setPromoFeedback({ type: 'error', text: `El código "${clean}" está pausado.` });
      return;
    }
    const { eligibleSubtotal } = computePromoDiscount(found);
    if (cartItems.length > 0 && eligibleSubtotal <= 0) {
      setPromoFeedback({
        type: 'error',
        text: `El código "${clean}" no aplica a los productos en la orden.`,
      });
      return;
    }

    setAppliedPromoCode(found.codigo);
    setPromoCodeInput(found.codigo);
    setPromoFeedback({
      type: 'ok',
      text:
        found.tipoDescuento === 'porcentaje'
          ? `Código ${found.codigo} aplicado (${found.valor}% desc.)`
          : `Código ${found.codigo} aplicado ($${found.valor.toFixed(2)} desc.)`,
    });
  };

  const handleRemovePromoCode = () => {
    setAppliedPromoCode(null);
    setPromoCodeInput('');
    setPromoFeedback(null);
  };

  const parsedAbono = estadoPago === 'completo' ? totalVenta : Math.max(0, parseFloat(montoAbonadoInput) || 0);
  const saldoPendienteCalculado =
    estadoPago === 'completo' ? 0 : Math.max(0, Number((totalVenta - parsedAbono).toFixed(2)));

  /* ------------------- Concretar Venta y Generar Pedido ------------------- */
  const handleConcretarVenta = () => {
    setSaleError(null);

    if (cartItems.length === 0) {
      setSaleError('Debes agregar al menos un producto para concretar la venta.');
      return;
    }
    if (!destNombre.trim()) {
      setSaleError('El nombre del destinatario es obligatorio.');
      return;
    }
    if (!destCp.trim()) {
      setSaleError('La calle principal de entrega es obligatoria.');
      return;
    }
    if (!destCi.trim()) {
      setSaleError('La ciudad de destino es obligatoria.');
      return;
    }
    if (!fechaEnvio) {
      setSaleError('Selecciona la fecha programada de envío.');
      return;
    }

    if (estadoPago === 'abono') {
      if (!parsedAbono || parsedAbono <= 0) {
        setSaleError('Ingresa el monto del abono recibido mayor a $0.00.');
        return;
      }
      if (parsedAbono >= totalVenta) {
        setSaleError('Si el monto cubre todo el total, selecciona "Pago completo".');
        return;
      }
      if (!recordatorioCobroFecha) {
        setSaleError('Selecciona la fecha de recordatorio para cobrar el saldo pendiente.');
        return;
      }
    }

    const res = onCrearVentaPedido({
      clienteNombre: destNombre.trim(),
      telefono: destTelefono.trim(),
      direccion: {
        n: destNombre.trim(),
        t: destTelefono.trim(),
        cp: destCp.trim(),
        num: destNum.trim(),
        cs: destCs.trim(),
        sec: destSec.trim(),
        ci: destCi.trim(),
        pr: destPr.trim(),
        ref: destRef.trim(),
      },
      items: cartItems,
      total: totalVenta,
      ivaTotal: ivaVenta,
      fechaEnvio,
      convId: activeConv?.id,
      promoCodigo: promoDiscount > 0 ? appliedPromo?.codigo : undefined,
      descuento: promoDiscount > 0 ? promoDiscount : undefined,
      estadoPago,
      montoAbonado: estadoPago === 'completo' ? totalVenta : Number(parsedAbono.toFixed(2)),
      saldoPendiente: estadoPago === 'completo' ? 0 : saldoPendienteCalculado,
      recordatorioCobroFecha: estadoPago === 'abono' ? recordatorioCobroFecha : undefined,
      recordatorioCobroNota:
        estadoPago === 'abono' ? recordatorioCobroNota.trim() || `Cobrar saldo pendiente de $${saldoPendienteCalculado.toFixed(2)}` : undefined,
    });

    if (!res.success) {
      setSaleError(res.error || 'No se pudo registrar la venta.');
      return;
    }

    if (saveToContactChecked && activeContact && destCp.trim()) {
      const newDir = addDireccionContacto(activeContact.id, {
        etiqueta: saveAddressLabel.trim() || 'Dirección de entrega',
        cp: destCp.trim(),
        num: destNum.trim(),
        cs: destCs.trim(),
        sec: destSec.trim(),
        ci: destCi.trim(),
        pr: destPr.trim(),
        ref: destRef.trim(),
        esPrincipal: false,
      });
      if (onUpdateContacto) {
        onUpdateContacto({
          ...activeContact,
          direcciones: [...(activeContact.direcciones || []), newDir],
        });
      }
      setSaveToContactChecked(false);
    }

    setSaleSuccess({
      pedidoId: res.pedidoId!,
      total: totalVenta,
      estadoPago,
      montoAbonado: estadoPago === 'completo' ? totalVenta : Number(parsedAbono.toFixed(2)),
      saldoPendiente: estadoPago === 'completo' ? 0 : saldoPendienteCalculado,
      recordatorioFecha: estadoPago === 'abono' ? recordatorioCobroFecha : undefined,
    });
    setCartItems([]);
    setAppliedPromoCode(null);
    setPromoCodeInput('');
    setPromoFeedback(null);
    setEstadoPago('completo');
    setMontoAbonadoInput('');
    setRecordatorioCobroNota('');
  };

  /* ------------------- Create Deal in Pipeline from Ficha ------------------- */
  const handleCreateDealFromFicha = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || !newDealTitle.trim()) return;

    onAddLead({
      contactoNombre: activeConv.nombre,
      telefono: activeConv.telefono.replace(/\s+/g, ''),
      titulo: newDealTitle.trim(),
      monto: typeof newDealAmount === 'string' ? parseFloat(newDealAmount) || 0 : newDealAmount,
      etapa: newDealStage,
      prioridad: 'alta',
      fecha: new Date().toISOString().split('T')[0],
      notas: `Trato creado directamente desde WhatsApp para ${activeConv.nombre}.`,
    });

    setShowNewDealForm(false);
    setNewDealTitle('');
    setNewDealAmount(100);
  };

  const filteredLiveProducts = productos.filter((p) => {
    if (!productSearchQuery.trim()) return false;
    const q = productSearchQuery.trim().toLowerCase();
    return (
      p.sku.toLowerCase().includes(q) ||
      p.nombre.toLowerCase().includes(q) ||
      (p.categoria && p.categoria.toLowerCase().includes(q)) ||
      (p.familia && p.familia.toLowerCase().includes(q))
    );
  });

  const selectedProduct = productos.find((x) => x.sku === selectedProductSku);
  const catalogSelectedCount = Object.keys(catalogSelectionMap).length;
  const catalogSelectedTotal = Object.entries(catalogSelectionMap).reduce((sum, [sku, qty]) => {
    const p = productos.find((item) => item.sku === sku);
    return sum + (p ? p.precio * qty : 0);
  }, 0);

  return (
    <section className="w-full max-w-[1720px] mx-auto py-3 px-2 sm:px-4">
      <div
        className="rounded-xl border shadow-xs grid grid-cols-1 md:grid-cols-12 md:h-[calc(100vh-112px)] md:min-h-[540px] md:overflow-hidden"
        style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
      >
        {/* Left Column: Conversations List */}
        <div
          className="col-span-12 md:col-span-3 border-b md:border-b-0 md:border-r flex flex-col min-h-0 h-full overflow-hidden"
          style={{ borderColor: 'var(--line)', background: 'var(--surface)' }}
        >
          <div className="p-3.5 border-b shrink-0" style={{ borderColor: 'var(--line)' }}>
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-bold text-sm sm:text-base flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                <MessageSquare className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                <span>Bandeja WhatsApp</span>
              </h3>
              <span className="text-[11px] px-2 py-0.5 rounded-full font-bold" style={{ background: 'var(--ok-bg)', color: 'var(--accent)' }}>
                En vivo
              </span>
            </div>
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="search"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder="Buscar cliente o chat..."
                className="w-full rounded-lg border py-1.5 pl-8 pr-2.5 text-xs focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              />
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto divide-y" style={{ borderColor: 'var(--line)' }}>
            {filteredConvs.map((conv) => {
              const isSelected = conv.id === activeConv?.id;
              return (
                <button
                  key={conv.id}
                  onClick={() => setSelectedConvId(conv.id)}
                  className={`w-full text-left p-3 flex items-start gap-2.5 transition-colors ${
                    isSelected ? 'bg-slate-100/90 dark:bg-slate-800/60' : 'hover:bg-black/[0.02] dark:hover:bg-white/[0.02]'
                  }`}
                >
                  <div className="relative shrink-0">
                    <div
                      className="flex h-9 w-9 items-center justify-center rounded-full font-bold text-xs text-white"
                      style={{ background: 'var(--accent)' }}
                    >
                      {conv.nombre.charAt(0)}
                    </div>
                    {conv.noLeidos > 0 && (
                      <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500 px-1 text-[10px] font-bold text-white ring-2 ring-white dark:ring-slate-900">
                        {conv.noLeidos}
                      </span>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-1">
                      <span className="font-bold text-xs sm:text-sm truncate" style={{ color: 'var(--ink)' }}>
                        {conv.nombre}
                      </span>
                      <span className="text-[10px] shrink-0 font-medium" style={{ color: 'var(--muted)' }}>
                        {conv.hora}
                      </span>
                    </div>
                    <p className="text-xs truncate mt-0.5" style={{ color: 'var(--muted)' }}>
                      {conv.ultimoMensaje}
                    </p>
                    <div className="flex items-center justify-between gap-1 mt-1">
                      <span className="text-[10px] inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold truncate">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 inline-block" />
                        {conv.telefono}
                      </span>
                      {(() => {
                        const contact = contactos.find(
                          (c) => c.id === conv.contactoId || c.nombre.toLowerCase() === conv.nombre.toLowerCase()
                        );
                        const arq = opcionesLab.find((c) => c.key === (contact?.clasificacion || 'general'));
                        const unpaidPedido = pedidos.find(
                          (p) =>
                            (p.d.n.trim().toLowerCase() === conv.nombre.trim().toLowerCase() ||
                              (conv.telefono && p.d.t.replace(/\D/g, '') === conv.telefono.replace(/\D/g, ''))) &&
                            (p.estadoPago === 'abono' || p.estadoPago === 'pendiente' || (p.saldoPendiente ?? 0) > 0.009)
                        );
                        if (unpaidPedido) {
                          return (
                            <span
                              className="text-[10px] font-bold text-amber-700 dark:text-amber-400 shrink-0 truncate max-w-[130px] tabular-nums"
                              title={`Saldo pendiente por cobrar: $${(unpaidPedido.saldoPendiente ?? 0).toFixed(2)}`}
                            >
                              Abono · Debe ${(unpaidPedido.saldoPendiente ?? 0).toFixed(2)}
                            </span>
                          );
                        }
                        return (
                          <span
                            className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 shrink-0 flex items-center gap-0.5 max-w-[120px] truncate"
                            title={`Laboratorio: ${arq?.label || 'General'}`}
                          >
                            <FlaskConical className="h-2.5 w-2.5 text-indigo-500 shrink-0" />
                            <span className="truncate">{arq?.label || 'General'}</span>
                          </span>
                        );
                      })()}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Center: Message Thread & Quick Flow Actions */}
        <div
          className="col-span-12 md:col-span-4 flex flex-col border-b md:border-b-0 md:border-r min-h-0 h-full overflow-hidden"
          style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}
        >
          {activeConv ? (
            <>
              {/* Thread Header */}
              <div
                className="p-2.5 sm:p-3 border-b flex flex-wrap items-center justify-between gap-2 shadow-2xs"
                style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-bold text-xs text-white"
                    style={{ background: 'var(--accent)' }}
                  >
                    {activeConv.nombre.charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <h4 className="font-bold text-sm leading-tight truncate" style={{ color: 'var(--ink)' }}>
                      {activeConv.nombre}
                    </h4>
                    <span className="text-[11px] flex items-center gap-1 text-emerald-600 font-medium">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 inline-block" />
                      {activeConv.telefono} · WhatsApp
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <div
                    className="flex items-center gap-1.5 rounded-lg border px-2 py-1 shadow-2xs"
                    style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}
                    title="Clasificar a este cliente en los arquetipos del Laboratorio"
                  >
                    <FlaskConical className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <select
                      value={activeContact?.clasificacion || 'general'}
                      onChange={(e) => {
                        const val = e.target.value as ClasificacionCliente;
                        if (activeContact) {
                          onUpdateContactoClasificacion(activeContact.id, val);
                        }
                      }}
                      className="text-xs font-bold bg-transparent border-0 focus:outline-hidden cursor-pointer"
                      style={{ color: 'var(--ink)' }}
                    >
                      {opcionesLab.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveSideTab('venta')}
                    className="flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold text-white shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
                    style={{ background: 'var(--accent)' }}
                  >
                    <ShoppingCart className="h-3.5 w-3.5" />
                    <span>Venta ({cartItems.length})</span>
                  </button>
                </div>
              </div>

              {/* Quick Flow Toolbar */}
              <div
                className="flex flex-wrap items-center gap-1.5 p-2 border-b text-xs font-semibold"
                style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
              >
                <button
                  type="button"
                  onClick={handleSendRequestDataMessage}
                  title="Enviar mensaje inicial pidiendo nombre, dirección y teléfono"
                  className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold border transition-colors hover:bg-black/5 cursor-pointer whitespace-nowrap shrink-0"
                  style={{ borderColor: 'var(--line)', color: 'var(--accent)' }}
                >
                  <MapPin className="h-3.5 w-3.5" />
                  <span>Pedir datos de entrega</span>
                </button>

                <button
                  type="button"
                  onClick={handleSimulateClientResponse}
                  title="Simular que el cliente responde con sus datos completos y dirección"
                  className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold border transition-colors hover:bg-black/5 cursor-pointer whitespace-nowrap shrink-0"
                  style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}
                >
                  <User className="h-3.5 w-3.5 text-amber-500" />
                  <span>Simular datos</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowCatalogSelector(!showCatalogSelector)}
                  title="Ofrecer un producto del inventario directamente en el chat"
                  className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold border transition-colors hover:bg-black/5 ml-auto cursor-pointer whitespace-nowrap shrink-0"
                  style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}
                >
                  <Package className="h-3.5 w-3.5 text-sky-600" />
                  <span>Ofrecer producto</span>
                </button>
              </div>

              {/* Product catalog quick picker drawer */}
              {showCatalogSelector && (
                <div
                  className="p-3 border-b text-xs animate-in slide-in-from-top-2 duration-100 space-y-2"
                  style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
                >
                  <div className="flex items-center justify-between font-bold text-xs" style={{ color: 'var(--ink)' }}>
                    <div className="flex items-center gap-1.5">
                      <Package className="h-4 w-4 text-sky-600" />
                      <span>Ofrecer producto en el chat</span>
                    </div>
                    <button onClick={() => setShowCatalogSelector(false)} className="text-slate-400 hover:text-slate-600 text-xs font-semibold cursor-pointer">
                      Cerrar
                    </button>
                  </div>

                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Buscar por código (SKU) o nombre..."
                      value={offerSearchQuery}
                      onChange={(e) => setOfferSearchQuery(e.target.value)}
                      className="w-full rounded-md border pl-8 pr-7 py-1 text-xs font-medium focus:outline-hidden"
                      style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                    />
                    {offerSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setOfferSearchQuery('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto">
                    {productos
                      .filter((prod) => {
                        if (!offerSearchQuery.trim()) return true;
                        const q = offerSearchQuery.toLowerCase();
                        return prod.sku.toLowerCase().includes(q) || prod.nombre.toLowerCase().includes(q);
                      })
                      .map((prod) => (
                        <div
                          key={prod.id}
                          className="rounded-lg border p-2 flex items-center justify-between text-xs"
                          style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}
                        >
                          <div className="min-w-0 flex-1 mr-1">
                            <div className="font-semibold truncate" style={{ color: 'var(--ink)' }}>
                              <span className="font-mono text-emerald-600 dark:text-emerald-400 mr-1 text-[11px]">[{prod.sku}]</span>
                              {prod.nombre}
                            </div>
                            <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
                              ${prod.precio.toFixed(2)} · Stock: {prod.stock}
                            </div>
                          </div>
                          <button
                            onClick={() => {
                              handleOfferProductInChat(prod);
                              setShowCatalogSelector(false);
                            }}
                            className="px-2 py-1 rounded text-[11px] font-bold text-white shrink-0 cursor-pointer shadow-2xs"
                            style={{ background: 'var(--accent)' }}
                          >
                            Ofrecer
                          </button>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {/* Messages Area */}
              <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3">
                <div className="text-center my-1">
                  <span
                    className="text-[10.5px] px-2.5 py-0.5 rounded-full border shadow-2xs font-medium inline-block"
                    style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--muted)' }}
                  >
                    WhatsApp oficial · {brand?.whatsappDisplayName || brand?.storeName || 'Ferretería El Martillo'}
                  </span>
                </div>

                {activeConv.mensajes.map((msg) => {
                  const isAgent = msg.de === 'agente';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isAgent ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm shadow-xs ${
                          isAgent ? 'text-white rounded-br-xs' : 'rounded-bl-xs border'
                        }`}
                        style={{
                          background: isAgent ? 'var(--accent)' : 'var(--surface)',
                          borderColor: isAgent ? 'transparent' : 'var(--line)',
                          color: isAgent ? '#FFF' : 'var(--ink)',
                        }}
                      >
                        <p className="leading-relaxed whitespace-pre-wrap">{msg.texto}</p>

                        {msg.productoOfrecido && (
                          <div
                            className="mt-2 rounded-lg p-2.5 border text-xs text-left"
                            style={{
                              background: isAgent ? 'rgba(0,0,0,0.15)' : 'var(--bg)',
                              borderColor: isAgent ? 'rgba(255,255,255,0.2)' : 'var(--line)',
                              color: isAgent ? '#FFF' : 'var(--ink)',
                            }}
                          >
                            <div className="flex items-center justify-between font-bold mb-1">
                              <span>{msg.productoOfrecido.nombre}</span>
                              <span>${msg.productoOfrecido.precio.toFixed(2)}</span>
                            </div>
                            <div className="text-[11px] opacity-80 mb-2">
                              Código: {msg.productoOfrecido.sku} · Quedan {msg.productoOfrecido.stock} en bodega
                            </div>
                            <button
                              onClick={() => handleClientSelectsProduct(msg.productoOfrecido!)}
                              className="w-full flex items-center justify-center gap-1 rounded bg-white text-emerald-800 dark:text-emerald-950 font-bold py-1.5 text-xs shadow-xs hover:bg-slate-100 transition-colors cursor-pointer"
                            >
                              <ShoppingCart className="h-3.5 w-3.5" />
                              <span>Cliente selecciona este producto</span>
                            </button>
                          </div>
                        )}

                        <div
                          className={`flex items-center justify-end gap-1 text-[10px] mt-1 ${
                            isAgent ? 'text-emerald-100' : 'text-slate-400'
                          }`}
                        >
                          <span>{msg.hora}</span>
                          {isAgent && (
                            msg.estado === 'leido' ? (
                              <CheckCheck className="h-3.5 w-3.5 text-sky-200" />
                            ) : (
                              <Check className="h-3.5 w-3.5" />
                            )
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Templates drawer */}
              {showTemplates && (
                <div
                  className="p-3 border-t text-xs animate-in slide-in-from-bottom-2 duration-100"
                  style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
                >
                  <div className="flex items-center justify-between font-bold mb-2 text-xs" style={{ color: 'var(--ink)' }}>
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                      Plantillas rápidas de WhatsApp
                    </span>
                    <button onClick={() => setShowTemplates(false)} className="text-slate-400 hover:text-slate-600">
                      Cerrar
                    </button>
                  </div>
                  <div className="space-y-1.5 max-h-32 overflow-y-auto">
                    {TEMPLATES_FERRETERIA.map((tpl, i) => (
                      <button
                        key={i}
                        onClick={() => handleSelectTemplate(tpl)}
                        className="w-full text-left p-2 rounded-lg border text-xs hover:bg-black/5 dark:hover:bg-white/5 transition-colors line-clamp-2"
                        style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}
                      >
                        {tpl}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Composer */}
              <form
                onSubmit={handleSend}
                className="p-2.5 border-t flex items-center gap-2"
                style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
              >
                <button
                  type="button"
                  onClick={() => setShowTemplates(!showTemplates)}
                  title="Insertar plantilla rápida"
                  className="rounded-lg border p-2 text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-black/5 transition-colors shrink-0"
                  style={{ borderColor: 'var(--line)' }}
                >
                  <FileText className="h-4 w-4" />
                </button>

                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder="Escribe un mensaje por WhatsApp..."
                  className="flex-1 rounded-lg border px-3 py-2 text-xs sm:text-sm focus:outline-hidden"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                />

                <button
                  type="submit"
                  disabled={!inputText.trim()}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-white shadow-xs transition-opacity hover:opacity-90 disabled:opacity-40 shrink-0"
                  style={{ background: 'var(--accent)' }}
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm" style={{ color: 'var(--muted)' }}>
              Selecciona una conversación.
            </div>
          )}
        </div>

        {/* Right Column: Clean Venta-First Workspace */}
        <div
          className="col-span-12 md:col-span-5 p-3.5 pb-8 flex flex-col gap-3 min-h-0 h-full overflow-y-auto"
          style={{ background: 'var(--surface)' }}
        >
          {activeConv ? (
            <>
              {/* Friendly Streamlined Client Header */}
              <div
                className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b shrink-0"
                style={{ borderColor: 'var(--line)' }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-extrabold text-sm truncate" style={{ color: 'var(--ink)' }}>
                    {activeConv.nombre}
                  </span>
                  <span className="text-[11px] font-semibold shrink-0" style={{ color: 'var(--accent)' }}>
                    {activeConv.telefono}
                  </span>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <div
                    className="flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-bold"
                    style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}
                  >
                    <FlaskConical className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                    <select
                      value={activeContact?.clasificacion || 'general'}
                      onChange={(e) => {
                        const val = e.target.value as ClasificacionCliente;
                        if (activeContact) {
                          onUpdateContactoClasificacion(activeContact.id, val);
                        }
                      }}
                      className="bg-transparent border-0 text-xs font-bold focus:outline-hidden cursor-pointer"
                      style={{ color: 'var(--ink)' }}
                      title="Clasificar perfil del cliente en Laboratorio"
                    >
                      {opcionesLab.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {activeSideTab === 'venta' ? (
                    <button
                      type="button"
                      onClick={() => setActiveSideTab('cliente')}
                      className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors hover:opacity-85 cursor-pointer whitespace-nowrap shrink-0"
                      style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                      title="Ver direcciones guardadas, perfil y tratos del cliente"
                    >
                      <User className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Ficha cliente</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveSideTab('venta')}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold text-white shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
                      style={{ background: 'var(--accent)' }}
                    >
                      <ShoppingCart className="h-3.5 w-3.5" />
                      <span>Volver a Venta</span>
                    </button>
                  )}
                </div>
              </div>

              {activeSideTab === 'venta' ? (
                /* Generar Venta: Clean Responsive 2-Column Workspace */
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 items-start pb-4">
                  {/* Left Column: Product Picker & Cart Items */}
                  <div className="space-y-3">
                    {/* 1. Seleccionar producto (Buscador + Lupa modal grande + Personalizado) */}
                    <div
                      className="rounded-lg border p-3 space-y-2.5 overflow-hidden shadow-2xs"
                      style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold block" style={{ color: 'var(--ink)' }}>
                          1. Seleccionar producto
                        </label>
                        <button
                          type="button"
                          onClick={openComboModal}
                          className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
                          style={{
                            background: 'var(--surface)',
                            borderColor: 'var(--accent)',
                            color: 'var(--accent)',
                          }}
                          title="Armar un combo personalizado con varios productos y precio propio"
                        >
                          <Layers className="h-3.5 w-3.5" />
                          <span>Personalizado</span>
                        </button>
                      </div>

                      {/* Buscador con Lupa clickeable para abrir catálogo en grande */}
                      <div className="flex items-center gap-1.5">
                        <div className="relative flex-1 min-w-0">
                          <input
                            type="text"
                            placeholder="Buscar por código (SKU) o nombre..."
                            value={productSearchQuery}
                            onChange={(e) => setProductSearchQuery(e.target.value)}
                            className="w-full rounded-lg border pl-3 pr-8 py-1.5 text-xs font-semibold focus:outline-hidden shadow-2xs"
                            style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                          />
                          {productSearchQuery && (
                            <button
                              type="button"
                              onClick={() => setProductSearchQuery('')}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                              title="Borrar búsqueda"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={openLargeCatalogModal}
                          title="Abrir ventana grande para buscar y clasificar productos"
                          aria-label="Abrir catálogo de productos en grande"
                          className="h-8 px-2.5 rounded-lg border flex items-center gap-1.5 text-xs font-bold text-white shadow-2xs hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
                          style={{ background: 'var(--accent)', borderColor: 'transparent' }}
                        >
                          <Search className="h-3.5 w-3.5" />
                          <Maximize2 className="h-3 w-3 opacity-85" />
                        </button>
                      </div>

                      {/* Resultados instantáneos al escribir en el buscador */}
                      {productSearchQuery.trim() && (
                        <div
                          className="max-h-40 overflow-y-auto rounded-lg border p-1 space-y-1 text-xs"
                          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
                        >
                          {filteredLiveProducts.length === 0 ? (
                            <div className="p-3 text-center text-xs text-slate-500 font-medium">
                              No hay productos con &quot;{productSearchQuery}&quot;. Prueba abrir la lupa.
                            </div>
                          ) : (
                            filteredLiveProducts.map((p) => {
                              const isSelected = selectedProductSku === p.sku;
                              return (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => setSelectedProductSku(p.sku)}
                                  disabled={p.stock <= 0}
                                  className={`w-full text-left p-1.5 rounded-md flex items-center justify-between transition-colors cursor-pointer ${
                                    isSelected
                                      ? 'bg-emerald-500/15 border border-emerald-500/40'
                                      : 'hover:bg-black/5 dark:hover:bg-white/5'
                                  } ${p.stock <= 0 ? 'opacity-50 cursor-not-allowed' : ''}`}
                                >
                                  <div className="min-w-0 flex-1 mr-2">
                                    <div className="flex items-center gap-1.5">
                                      <span className="font-mono font-bold text-[10.5px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200">
                                        {p.sku}
                                      </span>
                                      <span className="font-bold truncate text-xs" style={{ color: 'var(--ink)' }}>
                                        {p.nombre}
                                      </span>
                                    </div>
                                    <div className="text-[11px] mt-0.5 flex items-center gap-2 tabular-nums" style={{ color: 'var(--muted)' }}>
                                      <span>${p.precio.toFixed(2)} c/u</span>
                                      <span>·</span>
                                      <span className={p.stock <= p.min ? 'text-amber-600 font-bold' : ''}>
                                        {p.stock > 0 ? `Stock: ${p.stock}` : 'Agotado'}
                                      </span>
                                    </div>
                                  </div>
                                  <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                                      isSelected
                                        ? 'bg-emerald-600 text-white'
                                        : 'border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    {isSelected ? 'Elegido' : 'Seleccionar'}
                                  </span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      )}

                      {/* Resumen del producto seleccionado */}
                      {selectedProduct && (
                        <div
                          className="p-2 rounded-lg border flex items-center justify-between text-xs animate-in fade-in-50 duration-100"
                          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
                        >
                          <div className="min-w-0">
                            <div className="font-bold truncate" style={{ color: 'var(--ink)' }}>
                              <span className="font-mono text-emerald-600 dark:text-emerald-400 mr-1.5">
                                [{selectedProduct.sku}]
                              </span>
                              {selectedProduct.nombre}
                            </div>
                            <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
                              Precio: <strong style={{ color: 'var(--ink)' }}>${selectedProduct.precio.toFixed(2)}</strong> · Disponible:{' '}
                              <strong style={{ color: 'var(--ink)' }}>{selectedProduct.stock} unid.</strong>
                            </div>
                          </div>
                          <div className="text-right shrink-0 font-extrabold text-xs text-emerald-600 dark:text-emerald-400 tabular-nums">
                            ${(selectedProduct.precio * selectedProductQty).toFixed(2)}
                          </div>
                        </div>
                      )}

                      {/* Quantity stepper & Add button */}
                      <div className="flex items-center gap-2">
                        <div
                          className="flex items-center rounded-lg border shadow-2xs shrink-0"
                          style={{ borderColor: 'var(--line)', background: 'var(--surface)' }}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedProductQty(Math.max(1, selectedProductQty - 1))}
                            className="h-8 w-7 flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
                            title="Disminuir cantidad"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <input
                            type="number"
                            min="1"
                            value={selectedProductQty}
                            onChange={(e) => setSelectedProductQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                            className="w-10 text-center font-bold text-xs bg-transparent focus:outline-hidden tabular-nums"
                            style={{ color: 'var(--ink)' }}
                          />
                          <button
                            type="button"
                            onClick={() => setSelectedProductQty(selectedProductQty + 1)}
                            className="h-8 w-7 flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
                            title="Aumentar cantidad"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={!selectedProductSku}
                          onClick={() => {
                            const p = productos.find((x) => x.sku === selectedProductSku);
                            if (p) {
                              handleAddProductToCart(p, selectedProductQty);
                              setSelectedProductSku('');
                              setSelectedProductQty(1);
                              setProductSearchQuery('');
                            }
                          }}
                          className="flex-1 flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg text-xs font-bold text-white shadow-xs disabled:opacity-40 hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
                          style={{ background: 'var(--accent)' }}
                        >
                          <Plus className="h-4 w-4" />
                          <span>Agregar</span>
                        </button>
                      </div>
                    </div>

                    {/* 2. Productos en la orden */}
                    <div className="rounded-lg border p-3 shadow-2xs" style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}>
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-xs font-bold block" style={{ color: 'var(--ink)' }}>
                          2. Productos en la orden ({cartItems.length})
                        </label>
                        {cartItems.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setCartItems([]);
                              handleRemovePromoCode();
                            }}
                            className="text-[11px] text-rose-500 hover:underline font-semibold cursor-pointer"
                          >
                            Vaciar
                          </button>
                        )}
                      </div>

                      {cartItems.length === 0 ? (
                        <div className="rounded-md border border-dashed p-4 text-center" style={{ borderColor: 'var(--line)' }}>
                          <ShoppingCart className="h-6 w-6 mx-auto text-slate-400 mb-1" />
                          <p className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                            No hay productos en la orden.
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Usa el buscador, abre la lupa o arma un combo personalizado.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                          {cartItems.map((item) => {
                            const itemIva = getItemIvaPct(item);
                            return (
                            <div
                              key={item.sku}
                              className="rounded-md border p-2 flex items-center justify-between text-xs gap-2"
                              style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  {item.esCombo && (
                                    <span className="text-[9.5px] font-black px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200 shrink-0">
                                      COMBO
                                    </span>
                                  )}
                                  <span className="font-semibold block truncate" style={{ color: 'var(--ink)' }}>
                                    {item.nombre}
                                  </span>
                                </div>
                                <span className="text-[10.5px] tabular-nums" style={{ color: 'var(--muted)' }}>
                                  ${item.precio.toFixed(2)} c/u · Subtotal: ${(item.cant * item.precio).toFixed(2)} ·{' '}
                                  <strong style={{ color: itemIva > 0 ? 'var(--accent)' : 'var(--muted)' }}>
                                    {itemIva > 0 ? `+IVA ${itemIva}%` : 'Sin IVA'}
                                  </strong>
                                </span>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleUpdateItemQty(item.sku, -1)}
                                  className="h-5 w-5 rounded border flex items-center justify-center hover:bg-black/5 cursor-pointer"
                                  style={{ borderColor: 'var(--line)' }}
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <span className="w-5 text-center font-bold text-xs tabular-nums">
                                  {item.cant}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleUpdateItemQty(item.sku, 1)}
                                  className="h-5 w-5 rounded border flex items-center justify-center hover:bg-black/5 cursor-pointer"
                                  style={{ borderColor: 'var(--line)' }}
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveCartItem(item.sku)}
                                  className="p-1 text-rose-500 hover:text-rose-700 ml-1 cursor-pointer"
                                  title="Eliminar producto"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                          })}

                          <div
                            className="pt-2 mt-2 border-t flex items-center justify-between font-bold text-xs"
                            style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}
                          >
                            <span>Subtotal ({cartItems.reduce((acc, i) => acc + i.cant, 0)} piezas):</span>
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold text-sm tabular-nums">
                              ${subtotalVenta.toFixed(2)} USD
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Column: Delivery Form, Promo Code & Immediate Confirm Sale */}
                  <div className="space-y-3">
                    {/* 3. Datos de entrega */}
                    <div className="rounded-lg border p-3 space-y-2.5 shadow-2xs" style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}>
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold block" style={{ color: 'var(--ink)' }}>
                          3. Datos de entrega para el pedido
                        </label>
                        <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                          {contactAddresses.length > 0 ? `${contactAddresses.length} dir. registradas` : 'Nueva dirección'}
                        </span>
                      </div>

                      {contactAddresses.length > 0 && (
                        <div className="rounded-lg border p-2 space-y-1.5" style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}>
                          <div className="flex items-center justify-between text-[11px] font-bold" style={{ color: 'var(--ink)' }}>
                            <span className="flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span>Elegir dirección de envío:</span>
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {contactAddresses.map((dir) => {
                              const isSelected = selectedAddressId === dir.id;
                              return (
                                <button
                                  key={dir.id}
                                  type="button"
                                  onClick={() => handleSelectAddressForOrder(dir)}
                                  className={`p-2 rounded-lg border text-left transition-all text-xs cursor-pointer ${
                                    isSelected
                                      ? 'bg-emerald-50 dark:bg-emerald-950/70 border-emerald-500 ring-1 ring-emerald-500 font-bold shadow-2xs'
                                      : 'border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-800/60 hover:bg-black/5 dark:hover:bg-white/5'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="flex items-center gap-1 font-bold text-xs truncate" style={{ color: 'var(--ink)' }}>
                                      {dir.esPrincipal && <span className="text-amber-500">⭐</span>}
                                      <span>{dir.etiqueta || 'Dirección'}</span>
                                    </span>
                                    {isSelected && (
                                      <span className="text-[9.5px] px-1.5 py-0.2 rounded font-black bg-emerald-600 text-white flex items-center gap-0.5 shrink-0">
                                        <Check className="h-2.5 w-2.5" /> Activa
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] line-clamp-1 mt-0.5 font-medium" style={{ color: 'var(--ink)' }}>
                                    {dir.cp} {dir.num || ''} {dir.cs ? `y ${dir.cs}` : ''}
                                  </p>
                                  <p className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                                    {dir.sec ? `${dir.sec}, ` : ''}{dir.ci}
                                  </p>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[11px] font-bold block mb-1" style={{ color: 'var(--ink)' }}>
                            Destinatario *
                          </label>
                          <input
                            type="text"
                            value={destNombre}
                            onChange={(e) => setDestNombre(e.target.value)}
                            placeholder="Nombre cliente"
                            className="w-full rounded border px-2.5 py-1.5 text-xs font-semibold focus:outline-hidden"
                            style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                            required
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold block mb-1" style={{ color: 'var(--ink)' }}>
                            Teléfono *
                          </label>
                          <input
                            type="text"
                            value={destTelefono}
                            onChange={(e) => setDestTelefono(e.target.value)}
                            placeholder="0991234567"
                            className="w-full rounded border px-2.5 py-1.5 text-xs font-semibold focus:outline-hidden"
                            style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                            required
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div className="col-span-2">
                          <label className="text-[11px] font-bold block mb-1" style={{ color: 'var(--ink)' }}>
                            Calle principal *
                          </label>
                          <input
                            type="text"
                            value={destCp}
                            onChange={(e) => {
                              setDestCp(e.target.value);
                              setSelectedAddressId('');
                            }}
                            placeholder="Ej.: Av. Amazonas"
                            className="w-full rounded border px-2.5 py-1.5 text-xs font-semibold focus:outline-hidden"
                            style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                            required
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold block mb-1" style={{ color: 'var(--ink)' }}>
                            Nº
                          </label>
                          <input
                            type="text"
                            value={destNum}
                            onChange={(e) => setDestNum(e.target.value)}
                            placeholder="N34-12"
                            className="w-full rounded border px-2.5 py-1.5 text-xs font-semibold focus:outline-hidden"
                            style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[11px] font-bold block mb-1" style={{ color: 'var(--ink)' }}>
                            Intersección
                          </label>
                          <input
                            type="text"
                            value={destCs}
                            onChange={(e) => setDestCs(e.target.value)}
                            placeholder="Calle secundaria"
                            className="w-full rounded border px-2.5 py-1.5 text-xs font-semibold focus:outline-hidden"
                            style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold block mb-1" style={{ color: 'var(--ink)' }}>
                            Sector / Barrio
                          </label>
                          <input
                            type="text"
                            value={destSec}
                            onChange={(e) => setDestSec(e.target.value)}
                            placeholder="La Carolina"
                            className="w-full rounded border px-2.5 py-1.5 text-xs font-semibold focus:outline-hidden"
                            style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[11px] font-bold block mb-1" style={{ color: 'var(--ink)' }}>
                            Ciudad *
                          </label>
                          <input
                            type="text"
                            value={destCi}
                            onChange={(e) => setDestCi(e.target.value)}
                            placeholder="Quito"
                            className="w-full rounded border px-2.5 py-1.5 text-xs font-semibold focus:outline-hidden"
                            style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                            required
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold block mb-1" style={{ color: 'var(--ink)' }}>
                            Referencia
                          </label>
                          <input
                            type="text"
                            value={destRef}
                            onChange={(e) => setDestRef(e.target.value)}
                            placeholder="Frente a farmacia..."
                            className="w-full rounded border px-2.5 py-1.5 text-xs font-semibold focus:outline-hidden"
                            style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                          />
                        </div>
                      </div>

                      {/* Programar fecha de envío */}
                      <div className="pt-2 border-t space-y-1.5" style={{ borderColor: 'var(--line)' }}>
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[11px] font-bold flex items-center gap-1" style={{ color: 'var(--ink)' }}>
                            <Calendar className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>Programar envío para:</span>
                          </label>
                          <span className="text-[10.5px] font-semibold capitalize" style={{ color: 'var(--accent)' }}>
                            {formatShortDate(fechaEnvio)}
                          </span>
                        </div>

                        <input
                          type="date"
                          value={fechaEnvio}
                          onChange={(e) => setFechaEnvio(e.target.value)}
                          className="w-full rounded border px-2.5 py-1.5 text-xs font-bold focus:outline-hidden"
                          style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                          required
                        />
                      </div>

                      {activeContact && (
                        <div className="pt-2 border-t space-y-1.5" style={{ borderColor: 'var(--line)' }}>
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              id="save-to-contact"
                              checked={saveToContactChecked}
                              onChange={(e) => setSaveToContactChecked(e.target.checked)}
                              className="h-3.5 w-3.5 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                            />
                            <label htmlFor="save-to-contact" className="text-[11px] font-bold cursor-pointer" style={{ color: 'var(--ink)' }}>
                              Guardar esta dirección en la ficha de {activeConv.nombre}
                            </label>
                          </div>
                          {saveToContactChecked && (
                            <div className="flex items-center gap-1.5 pl-5 animate-in fade-in duration-100">
                              <input
                                type="text"
                                value={saveAddressLabel}
                                onChange={(e) => setSaveAddressLabel(e.target.value)}
                                placeholder="Etiqueta (ej.: Obra Cumbayá, Casa playa...)"
                                className="rounded border px-2 py-1 text-xs font-semibold focus:outline-hidden flex-1"
                                style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* 4. Código Promocional, Resumen y Botón de Venta */}
                    <div className="rounded-lg border p-3 space-y-2.5 shadow-2xs" style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}>
                      {/* Promo Code Input */}
                      <div className="space-y-1.5 pb-2 border-b" style={{ borderColor: 'var(--line)' }}>
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] font-bold flex items-center gap-1" style={{ color: 'var(--ink)' }}>
                            <Tag className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                            <span>Código promocional (redes sociales)</span>
                          </label>
                          {appliedPromo && (
                            <button
                              type="button"
                              onClick={handleRemovePromoCode}
                              className="text-[10.5px] font-bold text-rose-500 hover:underline cursor-pointer"
                            >
                              Quitar código
                            </button>
                          )}
                        </div>

                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={promoCodeInput}
                            onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                            placeholder="Ej.: INSTA10"
                            className="flex-1 min-w-0 rounded border px-2.5 py-1 text-xs font-mono font-bold uppercase focus:outline-hidden"
                            style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                          />
                          <button
                            type="button"
                            onClick={() => handleApplyPromoCode()}
                            className="rounded border px-3 py-1 text-xs font-bold hover:opacity-85 cursor-pointer whitespace-nowrap shrink-0"
                            style={{ background: 'var(--surface)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                          >
                            Aplicar
                          </button>
                        </div>

                        {activePromos.length > 0 && !appliedPromo && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {activePromos.slice(0, 3).map((pr) => (
                              <button
                                key={pr.id}
                                type="button"
                                onClick={() => handleApplyPromoCode(pr.codigo)}
                                className="text-[10px] font-bold px-1.5 py-0.5 rounded border hover:border-emerald-500 cursor-pointer"
                                style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--muted)' }}
                                title={pr.descripcion}
                              >
                                {pr.codigo} ({pr.tipoDescuento === 'porcentaje' ? `-${pr.valor}%` : `-$${pr.valor}`})
                              </button>
                            ))}
                          </div>
                        )}

                        {promoFeedback && (
                          <p
                            className="text-[11px] font-semibold"
                            style={{ color: promoFeedback.type === 'ok' ? 'var(--accent)' : 'var(--bad)' }}
                          >
                            {promoFeedback.text}
                          </p>
                        )}
                      </div>

                      {/* Totals Breakdown (Subtotal, Descuento, IVA, Total) */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs" style={{ color: 'var(--muted)' }}>
                          <span>Subtotal:</span>
                          <span className="tabular-nums font-semibold">${subtotalVenta.toFixed(2)} USD</span>
                        </div>
                        {promoDiscount > 0 && (
                          <div className="flex items-center justify-between text-xs font-bold text-emerald-700 dark:text-emerald-400">
                            <span>Descuento ({appliedPromo?.codigo}):</span>
                            <span className="tabular-nums">-${promoDiscount.toFixed(2)} USD</span>
                          </div>
                        )}
                        <div className="flex items-center justify-between text-xs" style={{ color: 'var(--muted)' }}>
                          <span>IVA (productos gravados):</span>
                          <span className="tabular-nums font-semibold" style={{ color: ivaVenta > 0 ? 'var(--ink)' : 'var(--muted)' }}>
                            {ivaVenta > 0 ? `+$${ivaVenta.toFixed(2)} USD` : '$0.00 (Exento)'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between font-bold text-xs pt-1 border-t" style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}>
                          <span>Total a Facturar:</span>
                          <span className="text-emerald-600 dark:text-emerald-400 text-lg font-black tabular-nums">
                            ${totalVenta.toFixed(2)} USD
                          </span>
                        </div>
                      </div>

                      {/* Clasificación de pago: Pago completo vs Solo abono */}
                      <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--line)' }}>
                        <label className="text-[11px] font-bold flex items-center gap-1.5" style={{ color: 'var(--ink)' }}>
                          <Wallet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>Estado de pago del cliente:</span>
                        </label>

                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEstadoPago('completo')}
                            className={`rounded-lg border py-1.5 px-2 text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                              estadoPago === 'completo' ? 'ring-1 ring-emerald-500 border-emerald-500' : ''
                            }`}
                            style={{
                              background: estadoPago === 'completo' ? 'var(--ok-bg)' : 'var(--surface)',
                              borderColor: estadoPago === 'completo' ? 'var(--accent)' : 'var(--line)',
                              color: estadoPago === 'completo' ? 'var(--accent)' : 'var(--ink)',
                            }}
                          >
                            Pago completo
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEstadoPago('abono');
                              if (!montoAbonadoInput && totalVenta > 0) {
                                setMontoAbonadoInput((totalVenta * 0.5).toFixed(2));
                              }
                              if (!recordatorioCobroFecha) {
                                setRecordatorioCobroFecha(fechaEnvio || getTodayIso());
                              }
                            }}
                            className={`rounded-lg border py-1.5 px-2 text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                              estadoPago === 'abono' ? 'ring-1 ring-amber-500 border-amber-500' : ''
                            }`}
                            style={{
                              background: estadoPago === 'abono' ? 'var(--warn-bg)' : 'var(--surface)',
                              borderColor: estadoPago === 'abono' ? 'var(--warn)' : 'var(--line)',
                              color: estadoPago === 'abono' ? 'var(--warn)' : 'var(--ink)',
                            }}
                          >
                            Solo abono / Parcial
                          </button>
                        </div>

                        {estadoPago === 'abono' && (
                          <div
                            className="rounded-lg border p-2.5 space-y-2 animate-in fade-in duration-100"
                            style={{ background: 'var(--surface)', borderColor: 'var(--warn)' }}
                          >
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[10.5px] font-bold mb-1" style={{ color: 'var(--ink)' }}>
                                  Abono recibido ($ USD) *
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0.01"
                                  value={montoAbonadoInput}
                                  onChange={(e) => setMontoAbonadoInput(e.target.value)}
                                  placeholder="0.00"
                                  className="w-full rounded border px-2 py-1 text-xs font-bold tabular-nums focus:outline-hidden"
                                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                                />
                              </div>

                              <div>
                                <label className="block text-[10.5px] font-bold mb-1 flex items-center gap-1" style={{ color: 'var(--ink)' }}>
                                  <Bell className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                                  <span>Recordatorio cobro *</span>
                                </label>
                                <input
                                  type="date"
                                  value={recordatorioCobroFecha}
                                  onChange={(e) => setRecordatorioCobroFecha(e.target.value)}
                                  className="w-full rounded border px-2 py-1 text-xs font-bold focus:outline-hidden"
                                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                                />
                              </div>
                            </div>

                            <input
                              type="text"
                              value={recordatorioCobroNota}
                              onChange={(e) => setRecordatorioCobroNota(e.target.value)}
                              placeholder="Nota del recordatorio (ej.: Cobrar saldo antes de enviar)"
                              className="w-full rounded border px-2 py-1 text-xs focus:outline-hidden"
                              style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                            />

                            <div className="flex items-center justify-between text-xs pt-1 border-t" style={{ borderColor: 'var(--line)' }}>
                              <span className="font-bold text-amber-700 dark:text-amber-400">
                                Saldo pendiente por cobrar:
                              </span>
                              <span className="font-black text-sm tabular-nums text-rose-600 dark:text-rose-400">
                                ${saldoPendienteCalculado.toFixed(2)} USD
                              </span>
                            </div>
                          </div>
                        )}
                      </div>

                      {saleError && (
                        <div
                          className="rounded-lg p-2 text-xs font-semibold flex items-start gap-1.5"
                          style={{ background: 'var(--bad-bg)', color: 'var(--bad)' }}
                        >
                          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                          <span>{saleError}</span>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={handleConcretarVenta}
                        disabled={cartItems.length === 0}
                        className="w-full flex items-center justify-center gap-2 rounded-xl py-2.5 px-4 text-sm font-bold text-white shadow-md transition-all hover:opacity-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        style={{ background: estadoPago === 'abono' ? 'var(--warn)' : 'var(--accent)' }}
                      >
                        <CheckCircle2 className="h-4.5 w-4.5" />
                        <span>
                          {estadoPago === 'abono'
                            ? `Registrar con abono ($${parsedAbono.toFixed(2)} / $${totalVenta.toFixed(2)})`
                            : `Concretar Venta ($${totalVenta.toFixed(2)})`}
                        </span>
                      </button>

                      {saleSuccess && (
                        <div
                          className="rounded-xl border p-3 space-y-2 animate-in zoom-in-95 duration-150"
                          style={{
                            background: saleSuccess.estadoPago === 'abono' ? 'var(--warn-bg)' : 'var(--ok-bg)',
                            borderColor: saleSuccess.estadoPago === 'abono' ? 'var(--warn)' : 'var(--accent)',
                          }}
                        >
                          <div
                            className="flex items-center gap-2 font-bold text-xs"
                            style={{ color: saleSuccess.estadoPago === 'abono' ? 'var(--warn)' : 'var(--accent)' }}
                          >
                            <CheckCircle2 className="h-4 w-4 shrink-0" />
                            <span>
                              {saleSuccess.estadoPago === 'abono'
                                ? `Pedido #${saleSuccess.pedidoId} registrado con ABONO`
                                : `¡Pedido #${saleSuccess.pedidoId} pagado y generado con éxito!`}
                            </span>
                          </div>
                          <p className="text-[11px] leading-snug" style={{ color: 'var(--ink)' }}>
                            {saleSuccess.estadoPago === 'abono' ? (
                              <>
                                Abonó <strong>${saleSuccess.montoAbonado.toFixed(2)}</strong> · Saldo pendiente:{' '}
                                <strong className="text-rose-600 dark:text-rose-400">
                                  ${saleSuccess.saldoPendiente.toFixed(2)}
                                </strong>
                                {saleSuccess.recordatorioFecha ? ` · Recordatorio: ${saleSuccess.recordatorioFecha}` : ''}.
                                Aparecerá alerta de cobro en Envíos antes de imprimir.
                              </>
                            ) : (
                              <>
                                Se descontó stock en <strong>Inventario</strong> y la orden quedó lista en <strong>Envíos</strong>.
                              </>
                            )}
                          </p>
                          <div className="flex gap-2 pt-1">
                            <button
                              onClick={() => onNavigateToEnvios(destNombre)}
                              className="flex-1 flex items-center justify-center gap-1 rounded-lg py-1.5 px-2 text-xs font-bold text-white shadow-xs cursor-pointer"
                              style={{ background: 'var(--accent)' }}
                            >
                              <Truck className="h-3.5 w-3.5" />
                              <span>Ir a Envíos</span>
                              <ArrowRight className="h-3 w-3" />
                            </button>
                            <button
                              onClick={onNavigateToInventario}
                              className="flex-1 flex items-center justify-center gap-1 rounded-lg border py-1.5 px-2 text-xs font-semibold hover:bg-black/5 cursor-pointer"
                              style={{ borderColor: 'var(--line)', color: 'var(--ink)', background: 'var(--surface)' }}
                            >
                              <Package className="h-3.5 w-3.5" />
                              <span>Inventario</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                /* Cliente Profile tab (accessed via header Ficha cliente button) */
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start text-xs">
                  <div className="space-y-3">
                    <div className="rounded-lg border p-3 text-center shadow-2xs" style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}>
                      <div
                        className="mx-auto flex h-11 w-11 items-center justify-center rounded-full font-bold text-base text-white mb-1.5 shadow-xs"
                        style={{ background: 'var(--accent)' }}
                      >
                        {activeConv.nombre.charAt(0)}
                      </div>
                      <h4 className="font-bold text-sm" style={{ color: 'var(--ink)' }}>
                        {activeConv.nombre}
                      </h4>
                      <p className="text-xs font-mono text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">
                        {activeConv.telefono}
                        {activeContact?.cedula ? ` · C.I. ${activeContact.cedula}` : ''}
                      </p>
                    </div>

                    <div className="rounded-lg border p-3 space-y-3 shadow-2xs" style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}>
                      <div className="flex items-center justify-between">
                        <div className="font-bold text-xs flex items-center gap-1.5" style={{ color: 'var(--ink)' }}>
                          <MapPin className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          <span>Direcciones de entrega ({contactAddresses.length})</span>
                        </div>

                        {activeContact && !showAddAddressInFicha && (
                          <button
                            type="button"
                            onClick={() => setShowAddAddressInFicha(true)}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                            <span>Agregar dirección</span>
                          </button>
                        )}
                      </div>

                      {showAddAddressInFicha && (
                        <form
                          onSubmit={handleAddAddressFromFicha}
                          className="rounded-lg border p-2.5 space-y-2 animate-in fade-in duration-100 shadow-xs"
                          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
                        >
                          <div className="flex items-center justify-between pb-1 border-b" style={{ borderColor: 'var(--line)' }}>
                            <span className="text-xs font-bold" style={{ color: 'var(--ink)' }}>
                              Nueva dirección para {activeConv.nombre}
                            </span>
                            <button
                              type="button"
                              onClick={() => setShowAddAddressInFicha(false)}
                              className="text-slate-400 hover:text-slate-600 text-xs"
                            >
                              Cancelar
                            </button>
                          </div>

                          <div className="flex flex-wrap gap-1">
                            {['Casa', 'Oficina Matriz', 'Bodega', 'Obra Norte', 'Taller'].map((tag) => (
                              <button
                                key={tag}
                                type="button"
                                onClick={() => setFichaDirEtiqueta(tag)}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                                  fichaDirEtiqueta === tag
                                    ? 'bg-emerald-600 text-white border-emerald-700'
                                    : 'hover:bg-black/5 dark:hover:bg-white/5 border-slate-300 dark:border-slate-700'
                                }`}
                                style={{ color: fichaDirEtiqueta === tag ? '#fff' : 'var(--ink)' }}
                              >
                                {tag}
                              </button>
                            ))}
                          </div>

                          <div className="grid grid-cols-3 gap-1.5">
                            <div className="col-span-2">
                              <input
                                type="text"
                                value={fichaDirCp}
                                onChange={(e) => setFichaDirCp(e.target.value)}
                                placeholder="Calle principal *"
                                className="w-full rounded border px-2 py-1 text-xs font-semibold focus:outline-hidden"
                                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                                required
                              />
                            </div>
                            <div>
                              <input
                                type="text"
                                value={fichaDirNum}
                                onChange={(e) => setFichaDirNum(e.target.value)}
                                placeholder="Nº / Lote"
                                className="w-full rounded border px-2 py-1 text-xs font-semibold focus:outline-hidden"
                                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              type="text"
                              value={fichaDirCs}
                              onChange={(e) => setFichaDirCs(e.target.value)}
                              placeholder="Intersección"
                              className="w-full rounded border px-2 py-1 text-xs font-semibold focus:outline-hidden"
                              style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                            />
                            <input
                              type="text"
                              value={fichaDirSec}
                              onChange={(e) => setFichaDirSec(e.target.value)}
                              placeholder="Sector / Barrio"
                              className="w-full rounded border px-2 py-1 text-xs font-semibold focus:outline-hidden"
                              style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              type="text"
                              value={fichaDirCi}
                              onChange={(e) => setFichaDirCi(e.target.value)}
                              placeholder="Ciudad *"
                              className="w-full rounded border px-2 py-1 text-xs font-semibold focus:outline-hidden"
                              style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                              required
                            />
                            <input
                              type="text"
                              value={fichaDirRef}
                              onChange={(e) => setFichaDirRef(e.target.value)}
                              placeholder="Referencia de entrega"
                              className="w-full rounded border px-2 py-1 text-xs font-semibold focus:outline-hidden"
                              style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                            />
                          </div>

                          <div className="flex items-center justify-between pt-1">
                            <label className="text-[10.5px] font-bold flex items-center gap-1 cursor-pointer" style={{ color: 'var(--ink)' }}>
                              <input
                                type="checkbox"
                                checked={fichaDirEsPrincipal}
                                onChange={(e) => setFichaDirEsPrincipal(e.target.checked)}
                                className="h-3.5 w-3.5 rounded text-emerald-600"
                              />
                              <span>Dirección principal</span>
                            </label>

                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => setShowAddAddressInFicha(false)}
                                className="px-2 py-0.5 rounded text-xs border"
                                style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}
                              >
                                Cancelar
                              </button>
                              <button
                                type="submit"
                                className="px-2.5 py-0.5 rounded text-xs font-bold text-white shadow-2xs"
                                style={{ background: 'var(--accent)' }}
                              >
                                Guardar
                              </button>
                            </div>
                          </div>
                        </form>
                      )}

                      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                        {contactAddresses.length === 0 ? (
                          <div className="p-2.5 text-center text-xs text-slate-500 rounded border border-dashed" style={{ borderColor: 'var(--line)' }}>
                            No hay direcciones registradas.
                          </div>
                        ) : (
                          contactAddresses.map((dir) => (
                            <div
                              key={dir.id}
                              className="p-2 rounded-lg border flex items-start justify-between gap-2"
                              style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
                            >
                              <div className="space-y-0.5 min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-extrabold text-xs" style={{ color: 'var(--ink)' }}>
                                    {dir.etiqueta || 'Dirección'}
                                  </span>
                                  {dir.esPrincipal && (
                                    <span className="inline-flex items-center gap-0.5 text-[9.5px] font-black px-1.5 py-0.2 rounded-full bg-amber-500 text-white">
                                      ⭐ Principal
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs truncate font-medium" style={{ color: 'var(--ink)' }}>
                                  {dir.cp} {dir.num || ''} {dir.cs ? `y ${dir.cs}` : ''}
                                </p>
                                <p className="text-[10.5px]" style={{ color: 'var(--muted)' }}>
                                  {dir.sec ? `${dir.sec}, ` : ''}{dir.ci} {dir.pr ? `(${dir.pr})` : ''}
                                </p>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  handleSelectAddressForOrder(dir);
                                  setActiveSideTab('venta');
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded text-[10.5px] font-bold text-white shadow-2xs hover:opacity-90 shrink-0 cursor-pointer"
                                style={{ background: 'var(--accent)' }}
                              >
                                <Truck className="h-3 w-3" />
                                <span>Enviar aquí</span>
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="rounded-lg border p-3 space-y-2.5 shadow-2xs" style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 font-bold text-xs" style={{ color: 'var(--ink)' }}>
                          <FlaskConical className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                          <span>Opciones del Laboratorio</span>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {opcionesLab.map((c) => {
                          const isSelected = (activeContact?.clasificacion || 'general') === c.key;
                          return (
                            <button
                              key={c.key}
                              type="button"
                              onClick={() => {
                                if (activeContact) {
                                  onUpdateContactoClasificacion(activeContact.id, c.key);
                                }
                              }}
                              className={`text-left p-2 rounded-lg border text-xs transition-all cursor-pointer ${
                                isSelected
                                  ? 'bg-indigo-50 border-indigo-500 text-indigo-950 dark:bg-indigo-950/70 dark:text-indigo-200 ring-1 ring-indigo-500 font-extrabold shadow-xs'
                                  : 'border-slate-200 dark:border-slate-700 bg-white/70 dark:bg-slate-800/60 hover:bg-black/5 dark:hover:bg-white/5 font-medium'
                              }`}
                              style={{ color: isSelected ? undefined : 'var(--ink)' }}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="truncate">{c.label}</span>
                                {isSelected && <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="rounded-lg border p-3 space-y-2.5 border-slate-300 dark:border-slate-700 shadow-2xs" style={{ background: 'var(--bg)' }}>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 font-bold text-xs" style={{ color: 'var(--ink)' }}>
                          <Kanban className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                          <span>Tratos del cliente ({clientLeads.length})</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowNewDealForm(!showNewDealForm)}
                          className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-0.5 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>{showNewDealForm ? 'Cancelar' : 'Nuevo trato'}</span>
                        </button>
                      </div>

                      {showNewDealForm && (
                        <form
                          onSubmit={handleCreateDealFromFicha}
                          className="rounded-lg border p-3 space-y-2.5 animate-in fade-in duration-100 shadow-xs"
                          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
                        >
                          <input
                            type="text"
                            value={newDealTitle}
                            onChange={(e) => setNewDealTitle(e.target.value)}
                            placeholder="Título del trato..."
                            className="w-full rounded border px-2.5 py-1.5 text-xs font-semibold focus:outline-hidden"
                            style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                            required
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={newDealAmount}
                              onChange={(e) => setNewDealAmount(e.target.value)}
                              className="w-full rounded border px-2 py-1 text-xs font-bold focus:outline-hidden"
                              style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                              required
                            />
                            <select
                              value={newDealStage}
                              onChange={(e) => setNewDealStage(e.target.value as Lead['etapa'])}
                              className="w-full rounded border px-2 py-1 text-xs font-bold focus:outline-hidden cursor-pointer"
                              style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                            >
                              {STAGE_OPTIONS.map((s) => (
                                <option key={s.key} value={s.key}>
                                  {s.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="submit"
                              className="px-3 py-1 rounded text-xs font-bold text-white shadow-xs cursor-pointer"
                              style={{ background: 'var(--accent)' }}
                            >
                              Guardar trato
                            </button>
                          </div>
                        </form>
                      )}

                      {clientLeads.length === 0 ? (
                        <p className="text-[11px] text-center py-2" style={{ color: 'var(--muted)' }}>
                          Este cliente aún no tiene tratos activos en el Pipeline.
                        </p>
                      ) : (
                        <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                          {clientLeads.map((lead) => {
                            const hasPending = lead.estadoPago === 'abono' || lead.estadoPago === 'pendiente' || (lead.saldoPendiente ?? 0) > 0.009;
                            return (
                            <div
                              key={lead.id}
                              className="rounded-lg border p-2.5 shadow-2xs space-y-1.5"
                              style={{ background: 'var(--surface)', borderColor: hasPending ? 'var(--warn)' : 'var(--line)' }}
                            >
                              <div className="flex items-start justify-between gap-1">
                                <span className="font-extrabold text-xs truncate leading-snug" style={{ color: 'var(--ink)' }}>
                                  {lead.titulo}
                                </span>
                                <span className="font-black text-xs text-emerald-600 dark:text-emerald-400 shrink-0 tabular-nums">
                                  ${lead.monto.toFixed(2)}
                                </span>
                              </div>
                              {hasPending && (
                                <div className="rounded border p-2 space-y-1.5 text-[11px]" style={{ background: 'var(--warn-bg)', borderColor: 'var(--warn)' }}>
                                  <div className="flex items-center justify-between font-bold text-amber-800 dark:text-amber-300 tabular-nums">
                                    <span>Abonado: ${(lead.montoAbonado ?? 0).toFixed(2)}</span>
                                    <span className="text-rose-700 dark:text-rose-300">
                                      Debe: ${(lead.saldoPendiente ?? Math.max(0, lead.monto - (lead.montoAbonado ?? 0))).toFixed(2)}
                                    </span>
                                  </div>
                                  {lead.recordatorioCobroFecha && (
                                    <div className="text-[10.5px] font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1">
                                      <Bell className="h-3 w-3 shrink-0" />
                                      <span>Recordatorio: {lead.recordatorioCobroFecha}</span>
                                    </div>
                                  )}
                                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                                    {onRegistrarPago && (
                                      <button
                                        type="button"
                                        onClick={() => onRegistrarPago({ leadId: lead.id, pedidoId: lead.pedidoId, marcarCompleto: true })}
                                        className="rounded px-2 py-1 text-[10.5px] font-bold text-white cursor-pointer"
                                        style={{ background: 'var(--accent)' }}
                                      >
                                        Marcar pagado completo
                                      </button>
                                    )}
                                    {onEnviarRecordatorioCobro && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onEnviarRecordatorioCobro({
                                            clienteNombre: lead.contactoNombre,
                                            telefono: lead.telefono,
                                            saldoPendiente: lead.saldoPendiente ?? Math.max(0, lead.monto - (lead.montoAbonado ?? 0)),
                                            montoTotal: lead.monto,
                                            montoAbonado: lead.montoAbonado,
                                            fechaRecordatorio: lead.recordatorioCobroFecha,
                                            nota: lead.recordatorioCobroNota,
                                            pedidoId: lead.pedidoId,
                                            leadId: lead.id,
                                          })
                                        }
                                        className="rounded border px-2 py-1 text-[10.5px] font-bold cursor-pointer"
                                        style={{ background: 'var(--surface)', borderColor: 'var(--warn)', color: 'var(--warn)' }}
                                      >
                                        Enviar recordatorio
                                      </button>
                                    )}
                                  </div>
                                </div>
                              )}
                              <div className="flex items-center justify-between pt-1 border-t text-[11px]" style={{ borderColor: 'var(--line)' }}>
                                <span className="font-bold" style={{ color: 'var(--ink)' }}>Etapa:</span>
                                <select
                                  value={lead.etapa}
                                  onChange={(e) => onUpdateLead({ ...lead, etapa: e.target.value as Lead['etapa'] })}
                                  className="rounded border px-2 py-1 text-[11px] font-bold focus:outline-hidden cursor-pointer"
                                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                                >
                                  {STAGE_OPTIONS.map((st) => (
                                    <option key={st.key} value={st.key}>
                                      {st.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                            );
                          })}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={onNavigateToPipeline}
                        className="w-full flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-bold transition-colors hover:bg-black/5 dark:hover:bg-white/5 shadow-2xs cursor-pointer"
                        style={{ borderColor: 'var(--line)', color: 'var(--ink)', background: 'var(--surface)' }}
                      >
                        <Kanban className="h-4 w-4 text-amber-500" />
                        <span>Ir a Pipeline & Promociones</span>
                        <ChevronRight className="h-3.5 w-3.5 opacity-60" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>

      {/* =================================================================== */}
      {/* LARGE CATALOG MODAL (Abierto al hacer clic en la Lupa)              */}
      {/* =================================================================== */}
      {isCatalogModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-xs animate-in fade-in duration-100">
          <div
            className="w-full max-w-5xl rounded-2xl border shadow-2xl flex flex-col max-h-[90vh] overflow-hidden animate-in zoom-in-95 duration-100"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            {/* Modal Header */}
            <div
              className="flex items-center justify-between gap-3 px-5 py-4 border-b shrink-0"
              style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}
            >
              <div>
                <h3 className="text-base sm:text-lg font-extrabold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                  <Search className="h-5 w-5" style={{ color: 'var(--accent)' }} />
                  <span>Catálogo completo de productos</span>
                </h3>
                <p className="text-xs" style={{ color: 'var(--muted)' }}>
                  Clasifica por familia, subfamilia o categoría y selecciona uno o varios productos para agregarlos a la venta.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCatalogModalOpen(false)}
                className="rounded-lg border p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                style={{ borderColor: 'var(--line)', background: 'var(--surface)' }}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Search & Classification Toolbar */}
            <div className="p-4 border-b space-y-3 shrink-0" style={{ borderColor: 'var(--line)' }}>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="relative sm:col-span-2 lg:col-span-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={modalSearch}
                    onChange={(e) => setModalSearch(e.target.value)}
                    placeholder="Buscar SKU o nombre..."
                    autoFocus
                    className="w-full rounded-lg border pl-9 pr-3 py-2 text-xs font-semibold focus:outline-hidden"
                    style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                  />
                </div>

                <select
                  value={modalFamilia}
                  onChange={(e) => {
                    setModalFamilia(e.target.value);
                    setModalSubfamilia('todas');
                  }}
                  className="rounded-lg border px-3 py-2 text-xs font-semibold focus:outline-hidden cursor-pointer"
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
                  value={modalSubfamilia}
                  onChange={(e) => setModalSubfamilia(e.target.value)}
                  className="rounded-lg border px-3 py-2 text-xs font-semibold focus:outline-hidden cursor-pointer"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                >
                  <option value="todas">Todas las subfamilias</option>
                  {allModalSubfamilias.map((sub) => (
                    <option key={sub} value={sub}>
                      Subfamilia: {sub}
                    </option>
                  ))}
                </select>

                <select
                  value={modalCategoria}
                  onChange={(e) => setModalCategoria(e.target.value)}
                  className="rounded-lg border px-3 py-2 text-xs font-semibold focus:outline-hidden cursor-pointer"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                >
                  <option value="todas">Todas las categorías</option>
                  {allCategorias.map((cat) => (
                    <option key={cat} value={cat}>
                      Categoría: {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end">
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer" style={{ color: 'var(--ink)' }}>
                  <input
                    type="checkbox"
                    checked={modalOnlyAvailable}
                    onChange={(e) => setModalOnlyAvailable(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-emerald-600"
                  />
                  <span>Solo con stock ({modalFilteredProducts.length})</span>
                </label>
              </div>
            </div>

            {/* Large Products Table */}
            <div className="flex-1 overflow-y-auto p-4">
              {modalFilteredProducts.length === 0 ? (
                <div className="py-12 text-center text-sm" style={{ color: 'var(--muted)' }}>
                  No hay productos que coincidan con los filtros seleccionados.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--line)' }}>
                  <table className="w-full text-left text-xs sm:text-sm border-collapse">
                    <thead>
                      <tr className="border-b" style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}>
                        <th className="py-2.5 px-3 w-10"></th>
                        <th className="py-2.5 px-3 font-semibold text-xs" style={{ color: 'var(--muted)' }}>Código</th>
                        <th className="py-2.5 px-3 font-semibold text-xs" style={{ color: 'var(--muted)' }}>Producto & Clasificación</th>
                        <th className="py-2.5 px-3 font-semibold text-xs text-right" style={{ color: 'var(--muted)' }}>Stock</th>
                        <th className="py-2.5 px-3 font-semibold text-xs text-right" style={{ color: 'var(--muted)' }}>Precio</th>
                        <th className="py-2.5 px-3 font-semibold text-xs text-center" style={{ color: 'var(--muted)' }}>Cantidad</th>
                        <th className="py-2.5 px-3 font-semibold text-xs text-right" style={{ color: 'var(--muted)' }}>Acción rápida</th>
                      </tr>
                    </thead>
                    <tbody>
                      {modalFilteredProducts.map((p) => {
                        const selectedQty = catalogSelectionMap[p.sku] || 0;
                        const isChecked = selectedQty > 0;
                        return (
                          <tr
                            key={p.id}
                            className={`border-b last:border-b-0 transition-colors ${
                              isChecked ? 'bg-emerald-500/5' : 'hover:bg-black/[0.02] dark:hover:bg-white/[0.02]'
                            }`}
                            style={{ borderColor: 'var(--line)' }}
                          >
                            <td className="py-2.5 px-3">
                              <button
                                type="button"
                                onClick={() => toggleCatalogItemSelect(p)}
                                disabled={p.stock <= 0}
                                className="text-emerald-600 dark:text-emerald-400 disabled:opacity-30 cursor-pointer"
                              >
                                {isChecked ? <CheckSquare className="h-4.5 w-4.5" /> : <Square className="h-4.5 w-4.5 text-slate-400" />}
                              </button>
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-xs" style={{ color: 'var(--ink)' }}>
                              {p.sku}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-bold text-xs sm:text-sm" style={{ color: 'var(--ink)' }}>
                                {p.nombre}
                              </div>
                              <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
                                {p.familia || 'General'} › {p.subfamilia || 'General'} · <strong style={{ color: 'var(--ink)' }}>{p.categoria || 'General'}</strong>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums font-bold text-xs" style={{ color: p.stock <= p.min ? 'var(--bad)' : 'var(--ink)' }}>
                              {p.stock} {p.unidad}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums">
                              <span className="font-extrabold text-emerald-700 dark:text-emerald-400 block">
                                ${p.precio.toFixed(2)}
                              </span>
                              <span className="text-[10px]" style={{ color: 'var(--muted)' }}>
                                {p.grabaIva === false ? 'Sin IVA' : `IVA ${p.ivaPorcentaje ?? 15}%`}
                              </span>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  disabled={!isChecked}
                                  onClick={() => updateCatalogItemQty(p.sku, selectedQty - 1, p.stock)}
                                  className="h-6 w-6 rounded border flex items-center justify-center disabled:opacity-30 cursor-pointer"
                                  style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <span className="w-7 text-center font-bold text-xs tabular-nums" style={{ color: 'var(--ink)' }}>
                                  {isChecked ? selectedQty : 1}
                                </span>
                                <button
                                  type="button"
                                  disabled={p.stock <= 0}
                                  onClick={() => {
                                    if (!isChecked) {
                                      setCatalogSelectionMap((prev) => ({ ...prev, [p.sku]: 1 }));
                                    } else {
                                      updateCatalogItemQty(p.sku, selectedQty + 1, p.stock);
                                    }
                                  }}
                                  className="h-6 w-6 rounded border flex items-center justify-center disabled:opacity-30 cursor-pointer"
                                  style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <button
                                type="button"
                                disabled={p.stock <= 0}
                                onClick={() => {
                                  handleAddProductToCart(p, isChecked ? selectedQty : 1);
                                  setIsCatalogModalOpen(false);
                                }}
                                className="rounded-lg border px-2.5 py-1 text-xs font-bold hover:opacity-85 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                                style={{ background: 'var(--bg)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                              >
                                + Agregar ahora
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t shrink-0"
              style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}
            >
              <div className="text-xs sm:text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                {catalogSelectedCount > 0 ? (
                  <span>
                    <strong className="text-emerald-600 dark:text-emerald-400">{catalogSelectedCount} producto(s)</strong> seleccionados · Total parcial:{' '}
                    <strong className="tabular-nums">${catalogSelectedTotal.toFixed(2)} USD</strong>
                  </span>
                ) : (
                  <span style={{ color: 'var(--muted)' }}>
                    Marca las casillas para elegir varios productos o usa &quot;+ Agregar ahora&quot;.
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsCatalogModalOpen(false)}
                  className="rounded-lg border px-4 py-2 text-xs font-semibold cursor-pointer"
                  style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={catalogSelectedCount === 0}
                  onClick={handleAddSelectedFromCatalog}
                  className="rounded-lg px-4 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  style={{ background: 'var(--accent)' }}
                >
                  Agregar seleccionados ({catalogSelectedCount})
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* COMBO PERSONALIZADO MODAL ("Personalizado")                         */}
      {/* =================================================================== */}
      {isComboModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-xs animate-in fade-in duration-100">
          <div
            className="w-full max-w-4xl rounded-2xl border shadow-2xl flex flex-col max-h-[90vh] overflow-hidden animate-in zoom-in-95 duration-100"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div
              className="flex items-center justify-between gap-3 px-5 py-4 border-b shrink-0"
              style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}
            >
              <div>
                <h3 className="text-base sm:text-lg font-extrabold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                  <Layers className="h-5 w-5" style={{ color: 'var(--accent)' }} />
                  <span>Producto Personalizado (Armar Combo)</span>
                </h3>
                <p className="text-xs" style={{ color: 'var(--muted)' }}>
                  Escoge varios productos del inventario para unirlos en un solo combo y mantén o define un nuevo precio.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsComboModalOpen(false)}
                className="rounded-lg border p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                style={{ borderColor: 'var(--line)', background: 'var(--surface)' }}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Left: Inventory Picker */}
              <div className="lg:col-span-7 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={comboSearch}
                      onChange={(e) => setComboSearch(e.target.value)}
                      placeholder="Buscar código o nombre..."
                      className="w-full rounded-lg border pl-8 pr-2.5 py-1.5 text-xs focus:outline-hidden"
                      style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                    />
                  </div>
                  <select
                    value={comboFamilia}
                    onChange={(e) => setComboFamilia(e.target.value)}
                    className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus:outline-hidden"
                    style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                  >
                    <option value="todas">Todas las familias</option>
                    {allFamilias.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                  <select
                    value={comboCategoria}
                    onChange={(e) => setComboCategoria(e.target.value)}
                    className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus:outline-hidden"
                    style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                  >
                    <option value="todas">Todas las categorías</option>
                    {allCategorias.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="rounded-xl border divide-y max-h-96 overflow-y-auto" style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}>
                  {comboFilteredProducts.length === 0 ? (
                    <div className="p-6 text-center text-xs" style={{ color: 'var(--muted)' }}>
                      No hay productos disponibles con esos filtros.
                    </div>
                  ) : (
                    comboFilteredProducts.map((p) => {
                      const inCombo = comboComponents.find((c) => c.sku === p.sku);
                      return (
                        <div
                          key={p.id}
                          className="p-2.5 flex items-center justify-between gap-2 text-xs hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-bold truncate" style={{ color: 'var(--ink)' }}>
                              <span className="font-mono text-emerald-700 dark:text-emerald-400 mr-1.5">[{p.sku}]</span>
                              {p.nombre}
                            </div>
                            <div className="text-[11px] tabular-nums" style={{ color: 'var(--muted)' }}>
                              ${p.precio.toFixed(2)} · Stock: {p.stock} · {p.categoria || 'General'}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => toggleComboComponent(p)}
                            className={`rounded-lg px-2.5 py-1 text-xs font-bold border cursor-pointer whitespace-nowrap shrink-0 ${
                              inCombo ? 'text-white' : ''
                            }`}
                            style={{
                              background: inCombo ? 'var(--accent)' : 'var(--surface)',
                              borderColor: inCombo ? 'var(--accent)' : 'var(--line)',
                              color: inCombo ? '#fff' : 'var(--ink)',
                            }}
                          >
                            {inCombo ? `Incluido (${inCombo.cant})` : '+ Incluir'}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right: Combo Builder Summary & Price Control */}
              <div className="lg:col-span-5 rounded-xl border p-3.5 space-y-3 flex flex-col justify-between" style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}>
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                      Nombre del combo personalizado
                    </label>
                    <input
                      type="text"
                      value={comboNombre}
                      onChange={(e) => setComboNombre(e.target.value)}
                      placeholder="Ej.: Combo Maestro Carpintero"
                      className="w-full rounded-lg border px-3 py-1.5 text-xs font-semibold focus:outline-hidden"
                      style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                    />
                  </div>

                  <div>
                    <span className="text-xs font-bold block mb-1.5" style={{ color: 'var(--ink)' }}>
                      Productos en este combo ({comboComponents.length})
                    </span>

                    {comboComponents.length === 0 ? (
                      <div className="rounded-lg border border-dashed p-5 text-center text-xs" style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}>
                        Haz clic en &quot;+ Incluir&quot; en los productos de la izquierda para armar el combo.
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                        {comboComponents.map((comp) => (
                          <div
                            key={comp.sku}
                            className="rounded-lg border p-2 flex items-center justify-between gap-2 text-xs"
                            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
                          >
                            <div className="min-w-0 flex-1">
                              <span className="font-bold block truncate" style={{ color: 'var(--ink)' }}>
                                {comp.nombre}
                              </span>
                              <span className="text-[11px] tabular-nums" style={{ color: 'var(--muted)' }}>
                                ${comp.precioUnit.toFixed(2)} × {comp.cant} = ${(comp.precioUnit * comp.cant).toFixed(2)}
                              </span>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => updateComboComponentQty(comp.sku, -1)}
                                className="h-6 w-6 rounded border flex items-center justify-center cursor-pointer"
                                style={{ borderColor: 'var(--line)' }}
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="w-5 text-center font-bold tabular-nums">{comp.cant}</span>
                              <button
                                type="button"
                                onClick={() => updateComboComponentQty(comp.sku, 1)}
                                className="h-6 w-6 rounded border flex items-center justify-center cursor-pointer"
                                style={{ borderColor: 'var(--line)' }}
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Precio sumado vs Nuevo precio */}
                  <div className="rounded-xl border p-3 space-y-2.5" style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}>
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span style={{ color: 'var(--muted)' }}>Precio sumado de productos:</span>
                      <span className="text-sm font-black tabular-nums" style={{ color: 'var(--ink)' }}>
                        ${comboSummedPrice.toFixed(2)} USD
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setComboPriceMode('mantener')}
                        className={`rounded-lg border p-2 text-xs font-bold cursor-pointer ${
                          comboPriceMode === 'mantener' ? 'ring-1 ring-emerald-500 border-emerald-500' : ''
                        }`}
                        style={{
                          background: comboPriceMode === 'mantener' ? 'var(--ok-bg)' : 'var(--bg)',
                          borderColor: comboPriceMode === 'mantener' ? 'var(--accent)' : 'var(--line)',
                          color: comboPriceMode === 'mantener' ? 'var(--accent)' : 'var(--ink)',
                        }}
                      >
                        Mantener precio (${comboSummedPrice.toFixed(2)})
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setComboPriceMode('nuevo');
                          if (!comboCustomPrice && comboSummedPrice > 0) {
                            setComboCustomPrice(comboSummedPrice.toFixed(2));
                          }
                        }}
                        className={`rounded-lg border p-2 text-xs font-bold cursor-pointer ${
                          comboPriceMode === 'nuevo' ? 'ring-1 ring-emerald-500 border-emerald-500' : ''
                        }`}
                        style={{
                          background: comboPriceMode === 'nuevo' ? 'var(--ok-bg)' : 'var(--bg)',
                          borderColor: comboPriceMode === 'nuevo' ? 'var(--accent)' : 'var(--line)',
                          color: comboPriceMode === 'nuevo' ? 'var(--accent)' : 'var(--ink)',
                        }}
                      >
                        Designar nuevo precio
                      </button>
                    </div>

                    {comboPriceMode === 'nuevo' && (
                      <div className="space-y-1">
                        <label className="block text-[11px] font-bold" style={{ color: 'var(--ink)' }}>
                          Nuevo precio del combo ($ USD)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={comboCustomPrice}
                          onChange={(e) => setComboCustomPrice(e.target.value)}
                          placeholder="0.00"
                          className="w-full rounded-lg border px-3 py-1.5 text-sm font-black tabular-nums focus:outline-hidden"
                          style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                        />
                      </div>
                    )}

                    {/* IVA configuration on Custom Combo */}
                    <div className="flex items-center justify-between gap-2 pt-2 border-t" style={{ borderColor: 'var(--line)' }}>
                      <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer" style={{ color: 'var(--ink)' }}>
                        <input
                          type="checkbox"
                          checked={comboGrabaIva}
                          onChange={(e) => setComboGrabaIva(e.target.checked)}
                          className="h-3.5 w-3.5 rounded accent-emerald-600 cursor-pointer"
                        />
                        <span>Combo grava IVA</span>
                      </label>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px]" style={{ color: 'var(--muted)' }}>%</span>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          max="100"
                          disabled={!comboGrabaIva}
                          value={comboGrabaIva ? comboIvaPct : '0'}
                          onChange={(e) => setComboIvaPct(e.target.value)}
                          className="w-16 rounded border px-2 py-0.5 text-xs font-bold text-center tabular-nums disabled:opacity-50 focus:outline-hidden"
                          style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                        />
                      </div>
                    </div>
                  </div>

                  {comboError && (
                    <p className="text-xs font-semibold" style={{ color: 'var(--bad)' }}>
                      {comboError}
                    </p>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--line)' }}>
                  <button
                    type="button"
                    onClick={() => setIsComboModalOpen(false)}
                    className="rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer"
                    style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleAddComboToCart}
                    disabled={comboComponents.length === 0}
                    className="rounded-lg px-4 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-40 cursor-pointer whitespace-nowrap"
                    style={{ background: 'var(--accent)' }}
                  >
                    Agregar combo (${(comboPriceMode === 'mantener' ? comboSummedPrice : parseFloat(comboCustomPrice) || 0).toFixed(2)})
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
