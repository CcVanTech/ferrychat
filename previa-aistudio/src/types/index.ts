export type UnidadMedida = 'unidad' | 'kg' | 'metro' | 'litro' | 'juego' | 'galón' | 'rollo' | 'caja' | 'par';

export interface Producto {
  id: string;
  sku: string;
  nombre: string;
  unidad: UnidadMedida | string;
  precio: number;
  stock: number;
  min: number;
  familia?: string;
  subfamilia?: string;
  categoria?: string;
  descripcion?: string;
  grabaIva?: boolean;
  ivaPorcentaje?: number;
}

export interface SubfamiliaInventario {
  id: string;
  nombre: string;
  familia: string;
}

export interface OrganizacionInventario {
  familias: string[];
  subfamilias: SubfamiliaInventario[];
  categorias: string[];
}

export type TipoMovimiento = 'entrada' | 'salida' | 'ajuste';

export interface Movimiento {
  id: string;
  sku: string;
  nombre: string;
  tipo: 'Entrada' | 'Salida' | 'Ajuste';
  signo: 1 | -1;
  cant: number;
  motivo?: string;
  quedan: number;
  fecha: string; // ISO string or human string
  timestamp: number;
}

export interface DireccionEnvio {
  n: string;     // Nombre
  t: string;     // Teléfono
  cp: string;    // Calle principal
  num: string;   // Número
  cs: string;    // Calle secundaria
  sec: string;   // Sector / Barrio
  ci: string;    // Ciudad
  pr: string;    // Provincia
  ref: string;   // Referencia
}

export interface ComboComponente {
  sku: string;
  nombre: string;
  cant: number;
  precioUnit: number;
}

export interface ItemPedido {
  sku: string;
  nombre: string;
  cant: number;
  precio: number;
  ivaPorcentaje?: number;
  esCombo?: boolean;
  comboItems?: ComboComponente[];
}

export interface Promocion {
  id: string;
  codigo: string;
  descripcion: string;
  redSocial?: string;
  tipoDescuento: 'porcentaje' | 'dolares';
  valor: number;
  aplicaATodos: boolean;
  productosSkus: string[];
  activa: boolean;
  usosCount: number;
  fechaCreacion: string;
}

export type EstadoPago = 'completo' | 'abono' | 'pendiente';

export interface PedidoEnvio {
  id: number;
  sel: boolean;
  imp: boolean;
  d: DireccionEnvio;
  items?: ItemPedido[];
  total?: number;
  fecha?: string;
  fechaEnvio?: string;
  estado?: 'pendiente' | 'preparando' | 'en_camino' | 'entregado';
  estadoPago?: EstadoPago;
  montoAbonado?: number;
  saldoPendiente?: number;
  recordatorioCobroFecha?: string;
  recordatorioCobroNota?: string;
  recordatorioEnviado?: boolean;
}

export type FormatoKind = 'hoja' | 'sobre';

export interface FormatoEtiqueta {
  id: string;
  name: string;
  kind: FormatoKind;
  pw: number;   // Page width (mm)
  ph: number;   // Page height (mm)
  cols: number; // Columns
  rows: number; // Rows
  lw: number;   // Label width (mm)
  lh: number;   // Label height (mm)
  gx: number;   // Gap X (mm)
  gy: number;   // Gap Y (mm)
  ml: number;   // Margin left (mm)
  mt: number;   // Margin top (mm)
}

export type ClasificacionCliente = string;

export type ColorOpcionLab = 'emerald' | 'sky' | 'amber' | 'purple' | 'indigo' | 'slate' | 'rose' | 'teal';

export interface OpcionLaboratorio {
  key: string;
  label: string;
  color: ColorOpcionLab | string;
  desc: string;
  status?: 'verde' | 'amarillo' | 'rojo';
  findingsCount?: number;
  sampleMessage?: string;
  agentResponse?: string;
  criteria?: string;
}

export interface DireccionContacto {
  id: string;
  etiqueta: string;    // Ej: "Casa", "Oficina", "Bodega", "Obra Norte", "Taller"
  cp: string;          // Calle principal
  num?: string;        // Número / Lote / Edificio
  cs?: string;         // Calle secundaria
  sec?: string;        // Sector / Barrio
  ci: string;          // Ciudad
  pr?: string;         // Provincia
  ref?: string;        // Referencia
  esPrincipal?: boolean;
}

export interface Contacto {
  id: string;
  cedula?: string;
  nombre: string;
  telefono: string;
  email?: string;
  ciudad?: string;
  direccion?: string;
  direcciones?: DireccionContacto[];
  pedidosCount: number;
  ultimoContacto: string;
  clasificacion?: ClasificacionCliente;
  notasClasificacion?: string;
}

export interface MensajeMasivo {
  id: string;
  titulo: string;
  segmento: ClasificacionCliente | 'todos';
  mensaje: string;
  destinatariosCount: number;
  destinatariosIds?: string[];
  destinatariosNombres?: string[];
  fecha: string;
  estado: 'enviado' | 'programado';
}

export interface EvaluacionLab {
  id: string;
  fecha: string;
  score: number;
  verdes: number;
  amarillos: number;
  rojos: number;
}

export interface Lead {
  id: string;
  contactoId?: string;
  contactoNombre: string;
  telefono: string;
  titulo: string;
  monto: number;
  etapa: 'nuevo' | 'conversacion' | 'cotizacion' | 'negociacion' | 'ganado' | 'perdido';
  prioridad: 'baja' | 'media' | 'alta';
  fecha: string;
  notas?: string;
  pedidoId?: number;
  estadoPago?: EstadoPago;
  montoAbonado?: number;
  saldoPendiente?: number;
  recordatorioCobroFecha?: string;
  recordatorioCobroNota?: string;
  recordatorioEnviado?: boolean;
  promoCodigo?: string;
}

export interface BrandConfig {
  storeName: string;
  slogan: string;
  whatsappDisplayName: string;
  phone: string;
  email: string;
  address: string;
  currency: string;
  accentColor: string;
  welcomeMessage: string;
  botActive: boolean;
  businessHours: string;
}

export interface WhatsAppTemplate {
  id: string;
  name: string;
  category: 'MARKETING' | 'UTILITY' | 'AUTHENTICATION';
  language: string;
  status: 'APPROVED' | 'PENDING' | 'REJECTED';
  body: string;
  description?: string;
}

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: 'Propietario / Admin' | 'Asesor de Ventas' | 'Operador de Despacho';
  status: 'activo' | 'inactivo';
  avatarColor?: string;
}

export interface MensajeChat {
  id: string;
  de: 'cliente' | 'agente' | 'sistema';
  texto: string;
  hora: string;
  estado?: 'enviado' | 'entregado' | 'leido';
  productoOfrecido?: {
    sku: string;
    nombre: string;
    precio: number;
    stock: number;
  };
}

export interface Conversacion {
  id: string;
  contactoId?: string;
  nombre: string;
  telefono: string;
  ultimoMensaje: string;
  hora: string;
  noLeidos: number;
  canal: 'whatsapp' | 'instagram' | 'messenger';
  mensajes: MensajeChat[];
}

