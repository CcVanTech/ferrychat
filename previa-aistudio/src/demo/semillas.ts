// SEMILLAS DE PRUEBA (login local, sin Supabase). Usuarios y claves INVENTADOS, solo para la vista previa.
// Cuando entre Supabase, este archivo se borra: las cuentas reales viven en Supabase Auth.
import type { Producto, Contacto, PedidoEnvio, Lead, OrganizacionInventario, BrandConfig } from '@/types';

export interface EmpresaDemo {
  id: string;
  nombre: string;
  whatsapp: string; // número de WhatsApp de la empresa (llave del límite de 2 cuentas)
  brand: Partial<BrandConfig>;
  estado?: 'activa' | 'demo' | 'bloqueada';
  demoHasta?: number; // fecha-hora (ms) en que termina la demo
}

export interface UsuarioDemo {
  email: string;
  clave: string;
  nombre: string;
  empresaId: string | null; // null = superadmin (no pertenece a ninguna empresa)
  rol?: 'superadmin' | 'dueno' | 'usuario';
}

export const LIMITE_CUENTAS_POR_WHATSAPP = 2;

// Duración de la demo de cuentas nuevas (minutos). El admin también puede cambiarla en su panel.
export const DEMO_MINUTOS_POR_DEFECTO = 10;

// WhatsApp de contacto para activar el plan (pantalla "Tu prueba terminó"). Número de Christian (WhatsApp Business), 2026-12-08.
export const CONTACTO_VENTAS_WHATSAPP = '+593 93 936 0223';

export const EMPRESAS: EmpresaDemo[] = [
  {
    id: 'emp-tornillo',
    nombre: 'Ferretería El Tornillo',
    whatsapp: '+593 99 111 2222',
    brand: {
      storeName: 'Ferretería El Tornillo',
      slogan: 'Herramientas y materiales para construir · Quito',
      whatsappDisplayName: 'Ferretería El Tornillo',
      phone: '+593 99 111 2222',
      email: 'ventas@eltornillo.test',
    },
  },
  {
    id: 'emp-boutique',
    nombre: 'Boutique Malecón',
    whatsapp: '+593 98 555 0101',
    brand: {
      storeName: 'Boutique Malecón',
      slogan: 'Moda y accesorios · Guayaquil',
      whatsappDisplayName: 'Boutique Malecón',
      phone: '+593 98 555 0101',
      email: 'hola@boutiquemalecon.test',
      address: 'Malecón 2000, local 14, Guayaquil',
      welcomeMessage: '¡Hola! Bienvenida a Boutique Malecón 👗 ¿Qué prenda buscas hoy?',
      businessHours: 'Lunes a Sábado: 10:00 - 20:00',
    },
  },
];

// Ferretería tiene 1 cuenta (se puede crear 1 más); Boutique ya usa sus 2 (la 3.ª se bloquea).
export const USUARIOS: UsuarioDemo[] = [
  // Administrador general (solo Christian): ve todas las empresas, crea/borra usuarios, activa/bloquea.
  { email: 'admin@ferrychat.test', clave: 'Admin-Ferry-2026', nombre: 'Christian (admin)', empresaId: null, rol: 'superadmin' },
  { email: 'ana@eltornillo.test', clave: 'Tornillo-2026', nombre: 'Ana (dueña)', empresaId: 'emp-tornillo' },
  { email: 'lucia@boutiquemalecon.test', clave: 'Malecon-2026', nombre: 'Lucía (dueña)', empresaId: 'emp-boutique' },
  { email: 'pedro@boutiquemalecon.test', clave: 'Malecon-2026', nombre: 'Pedro (ventas)', empresaId: 'emp-boutique' },
];

/* ---------- Datos propios de Boutique Malecón (la ferretería usa los datos de ejemplo de AI Studio) ---------- */

const hoy = new Date().toISOString().slice(0, 10);

const prod = (id: string, sku: string, nombre: string, precio: number, stock: number, min: number, familia: string, subfamilia: string, categoria: string): Producto => ({
  id, sku, nombre, unidad: 'unidad', precio, stock, min, familia, subfamilia, categoria, descripcion: '', grabaIva: true, ivaPorcentaje: 15,
});

export const BOUTIQUE_PRODUCTOS: Producto[] = [
  prod('bm-1', 'VES-101', 'Vestido floral midi', 34.9, 12, 4, 'Ropa', 'Vestidos', 'Dama'),
  prod('bm-2', 'BLU-204', 'Blusa de lino blanca', 19.5, 3, 5, 'Ropa', 'Blusas', 'Dama'),
  prod('bm-3', 'JEA-310', 'Jean mom fit', 29.0, 0, 3, 'Ropa', 'Pantalones', 'Dama'),
  prod('bm-4', 'BOL-050', 'Bolso de paja playero', 24.0, 8, 2, 'Accesorios', 'Bolsos', 'Accesorios'),
  prod('bm-5', 'SAN-077', 'Sandalias trenzadas', 27.5, 6, 3, 'Calzado', 'Sandalias', 'Dama'),
  prod('bm-6', 'GAF-012', 'Gafas de sol carey', 15.0, 20, 5, 'Accesorios', 'Gafas', 'Accesorios'),
];

export const BOUTIQUE_ORG: OrganizacionInventario = {
  familias: ['Ropa', 'Calzado', 'Accesorios'],
  subfamilias: [
    { id: 'sf-1', nombre: 'Vestidos', familia: 'Ropa' },
    { id: 'sf-2', nombre: 'Blusas', familia: 'Ropa' },
    { id: 'sf-3', nombre: 'Pantalones', familia: 'Ropa' },
    { id: 'sf-4', nombre: 'Sandalias', familia: 'Calzado' },
    { id: 'sf-5', nombre: 'Bolsos', familia: 'Accesorios' },
    { id: 'sf-6', nombre: 'Gafas', familia: 'Accesorios' },
  ],
  categorias: ['Dama', 'Accesorios'],
} as OrganizacionInventario;

export const BOUTIQUE_CONTACTOS: Contacto[] = [
  { id: 'bm-c1', nombre: 'Valeria Mendoza', telefono: '0987001122', email: 'valeria@correo.test', ciudad: 'Guayaquil', direccion: 'Urdesa Central, calle Guayacanes 210', pedidosCount: 3, ultimoContacto: hoy, clasificacion: 'frecuente' },
  { id: 'bm-c2', nombre: 'Camila Rosero', telefono: '0996003344', email: 'camila@correo.test', ciudad: 'Samborondón', direccion: 'Km 2.5 vía Samborondón, Urb. Ciudad Celeste', pedidosCount: 1, ultimoContacto: hoy },
  { id: 'bm-c3', nombre: 'Andrea Vélez', telefono: '0979005566', ciudad: 'Manta', direccion: 'Barrio Umiña, calle 12', pedidosCount: 0, ultimoContacto: hoy },
];

export const BOUTIQUE_PEDIDOS: PedidoEnvio[] = [
  {
    id: 2001, sel: true, imp: false,
    d: { n: 'Valeria Mendoza', t: '0987001122', cp: 'Calle Guayacanes', num: '210', cs: 'Víctor Emilio Estrada', sec: 'Urdesa Central', ci: 'Guayaquil', pr: 'Guayas', ref: 'Casa blanca con rejas negras' },
    items: [{ sku: 'VES-101', nombre: 'Vestido floral midi', cant: 1, precio: 34.9, ivaPorcentaje: 15 }, { sku: 'GAF-012', nombre: 'Gafas de sol carey', cant: 1, precio: 15, ivaPorcentaje: 15 }],
    total: 57.39, fecha: hoy, fechaEnvio: hoy, estado: 'pendiente', estadoPago: 'completo',
  },
  {
    id: 2002, sel: true, imp: false,
    d: { n: 'Camila Rosero', t: '0996003344', cp: 'Vía Samborondón', num: 'Km 2.5', cs: '', sec: 'Ciudad Celeste', ci: 'Samborondón', pr: 'Guayas', ref: 'Garita 2, manzana 4' },
    items: [{ sku: 'BOL-050', nombre: 'Bolso de paja playero', cant: 1, precio: 24, ivaPorcentaje: 15 }],
    total: 27.6, fecha: hoy, fechaEnvio: hoy, estado: 'pendiente', estadoPago: 'pendiente', saldoPendiente: 27.6,
  },
];

export const BOUTIQUE_LEADS: Lead[] = [
  { id: 'bm-l1', contactoId: 'bm-c3', contactoNombre: 'Andrea Vélez', telefono: '0979005566', titulo: '3 vestidos para boda', monto: 104.7, etapa: 'cotizacion', prioridad: 'alta', fecha: hoy },
  { id: 'bm-l2', contactoId: 'bm-c2', contactoNombre: 'Camila Rosero', telefono: '0996003344', titulo: 'Sandalias talla 37', monto: 27.5, etapa: 'conversacion', prioridad: 'media', fecha: hoy },
];
