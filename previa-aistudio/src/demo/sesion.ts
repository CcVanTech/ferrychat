// Sesión y "base de datos" de PRUEBA local (reemplaza a Supabase solo en la vista previa).
// - Empresas y usuarios viven en localStorage ('demo_db_v1'), sembrados desde semillas.ts.
// - Los datos de cada empresa se separan prefijando las llaves vocero_crm_* (simula empresa_id + RLS).
// - Límite: 2 cuentas por número de WhatsApp (en Supabase lo hará un trigger).
import { EMPRESAS, USUARIOS, LIMITE_CUENTAS_POR_WHATSAPP, DEMO_MINUTOS_POR_DEFECTO, type EmpresaDemo, type UsuarioDemo,
  BOUTIQUE_PRODUCTOS, BOUTIQUE_ORG, BOUTIQUE_CONTACTOS, BOUTIQUE_PEDIDOS, BOUTIQUE_LEADS } from './semillas';

const SESION_KEY = 'demo_sesion_v1';
const DB_KEY = 'demo_db_v1';

export interface Sesion { email: string; nombre: string; empresaId: string | null; rol: 'superadmin' | 'dueno' | 'usuario' }
export interface Db { empresas: EmpresaDemo[]; usuarios: UsuarioDemo[]; demoMinutos: number }
type Resultado = true | { tipo: 'limite' | 'error'; msg: string };

const raw = { get: Storage.prototype.getItem, set: Storage.prototype.setItem, del: Storage.prototype.removeItem };
const g = (k: string) => raw.get.call(localStorage, k);
const s = (k: string, v: string) => raw.set.call(localStorage, k, v);

/* ---------------- base de prueba ---------------- */
export function getDb(): Db {
  try {
    const d = JSON.parse(g(DB_KEY) || 'null');
    if (d && d.empresas) return d;
  } catch { /* se vuelve a sembrar */ }
  const nueva: Db = {
    empresas: EMPRESAS.map((e) => ({ ...e, estado: 'activa' as const })),
    usuarios: USUARIOS.map((u) => ({ ...u, rol: u.rol ?? 'usuario' })),
    demoMinutos: DEMO_MINUTOS_POR_DEFECTO,
  };
  s(DB_KEY, JSON.stringify(nueva));
  return nueva;
}
function guardarDb(d: Db) { s(DB_KEY, JSON.stringify(d)); }

export const empresaDe = (id: string | null) => (id ? getDb().empresas.find((e) => e.id === id) : undefined);
export const usuariosDe = (empresaId: string) => getDb().usuarios.filter((u) => u.empresaId === empresaId);
const soloDigitos = (t: string) => t.replace(/\D/g, '').replace(/^0/, '593');
const mismoCorreo = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Estado efectivo: una demo vencida cuenta como bloqueada. */
export function estadoEmpresa(e?: EmpresaDemo): 'activa' | 'demo' | 'bloqueada' {
  if (!e) return 'bloqueada';
  if (e.estado === 'demo' && (e.demoHasta ?? 0) <= Date.now()) return 'bloqueada';
  return e.estado ?? 'activa';
}

/* ---------------- sesión ---------------- */
export function getSesion(): Sesion | null {
  try { return JSON.parse(g(SESION_KEY) || 'null'); } catch { return null; }
}

export function iniciarSesion(email: string, clave: string): Sesion | string {
  const u = getDb().usuarios.find((x) => mismoCorreo(x.email, email) && x.clave === clave);
  if (!u) return 'Correo o contraseña incorrectos.';
  const ses: Sesion = { email: u.email, nombre: u.nombre, empresaId: u.empresaId, rol: u.rol ?? 'usuario' };
  s(SESION_KEY, JSON.stringify(ses));
  return ses;
}

export function cerrarSesion() {
  raw.del.call(localStorage, SESION_KEY);
  location.hash = '';
  location.reload();
}

/* ---------------- usuarios (con límite) ---------------- */
export function agregarUsuario(empresaId: string, nombre: string, email: string, clave: string): Resultado {
  const d = getDb();
  const emp = d.empresas.find((e) => e.id === empresaId);
  if (!emp) return { tipo: 'error', msg: 'La empresa no existe.' };
  if (!nombre.trim() || !email.trim()) return { tipo: 'error', msg: 'Completa nombre y correo.' };
  if (d.usuarios.some((u) => mismoCorreo(u.email, email))) return { tipo: 'error', msg: 'Ya existe una cuenta con ese correo.' };
  if (clave.length < 8) return { tipo: 'error', msg: 'La contraseña debe tener al menos 8 caracteres.' };
  const usadas = d.usuarios.filter((u) => u.empresaId === empresaId).length;
  if (usadas >= LIMITE_CUENTAS_POR_WHATSAPP)
    return { tipo: 'limite', msg: `${emp.nombre} ya usa sus ${LIMITE_CUENTAS_POR_WHATSAPP} cuentas para este número de WhatsApp.` };
  d.usuarios.push({ nombre: nombre.trim(), email: email.trim(), clave, empresaId, rol: usadas === 0 ? 'dueno' : 'usuario' });
  guardarDb(d);
  return true;
}

export function borrarUsuario(email: string) {
  const d = getDb();
  d.usuarios = d.usuarios.filter((u) => !(mismoCorreo(u.email, email) && u.rol !== 'superadmin'));
  guardarDb(d);
}

/* ---------------- empresas ---------------- */
export function crearEmpresa(nombre: string, whatsapp: string, estado: 'activa' | 'demo'): EmpresaDemo | { tipo: 'error'; msg: string } {
  const d = getDb();
  if (!nombre.trim() || soloDigitos(whatsapp).length < 9) return { tipo: 'error', msg: 'Escribe el nombre y un número de WhatsApp válido.' };
  if (d.empresas.some((e) => soloDigitos(e.whatsapp) === soloDigitos(whatsapp)))
    return { tipo: 'error', msg: 'Ese número de WhatsApp ya tiene una empresa en FERRYCHAT.' };
  const emp: EmpresaDemo = {
    id: 'emp-' + Date.now().toString(36),
    nombre: nombre.trim(),
    whatsapp: whatsapp.trim(),
    brand: { storeName: nombre.trim(), whatsappDisplayName: nombre.trim(), phone: whatsapp.trim(), slogan: 'Tu negocio en FERRYCHAT' },
    estado,
    demoHasta: estado === 'demo' ? Date.now() + d.demoMinutos * 60_000 : undefined,
  };
  d.empresas.push(emp);
  guardarDb(d);
  return emp;
}

export function cambiarEstadoEmpresa(id: string, estado: 'activa' | 'bloqueada') {
  const d = getDb();
  const e = d.empresas.find((x) => x.id === id);
  if (e) { e.estado = estado; e.demoHasta = undefined; guardarDb(d); }
}

export function setDemoMinutos(min: number) {
  const d = getDb();
  d.demoMinutos = Math.max(1, Math.round(min) || DEMO_MINUTOS_POR_DEFECTO);
  guardarDb(d);
}

/** Registro público: crea la empresa en DEMO y su primera cuenta (dueño). */
export function registrarEmpresaDemo(empresa: string, whatsapp: string, nombre: string, email: string, clave: string): Resultado {
  const d = getDb();
  if (d.usuarios.some((u) => mismoCorreo(u.email, email))) return { tipo: 'error', msg: 'Ya existe una cuenta con ese correo.' };
  if (clave.length < 8) return { tipo: 'error', msg: 'La contraseña debe tener al menos 8 caracteres.' };
  const existente = d.empresas.find((e) => soloDigitos(e.whatsapp) === soloDigitos(whatsapp));
  if (existente) {
    // El número ya tiene empresa: se suma como compañero si hay cupo (máx. 2 por WhatsApp).
    return agregarUsuario(existente.id, nombre, email, clave);
  }
  const emp = crearEmpresa(empresa, whatsapp, 'demo');
  if ('tipo' in emp) return emp;
  return agregarUsuario(emp.id, nombre, email, clave);
}

/* ---------------- aislamiento de datos ---------------- */
export function activarEmpresa(empresaId: string) {
  const pref = (k: string) => (k.startsWith('vocero_crm_') ? `emp:${empresaId}:${k}` : k);
  Storage.prototype.getItem = function (k: string) { return raw.get.call(this, pref(k)); };
  Storage.prototype.setItem = function (k: string, v: string) { return raw.set.call(this, pref(k), v); };
  Storage.prototype.removeItem = function (k: string) { return raw.del.call(this, pref(k)); };
  sembrar(empresaId);
}

function sembrar(empresaId: string) {
  const listo = `emp:${empresaId}:demo_sembrado_v1`;
  if (g(listo)) return;
  const emp = empresaDe(empresaId);
  if (!emp) return;
  const k = (n: string) => `emp:${empresaId}:vocero_crm_${n}_v1`;
  // Marca y WhatsApp de la empresa; el resto de datos son los de ejemplo de AI Studio.
  s(k('whatsapp_config'), JSON.stringify({ brand: emp.brand, connectedNumber: emp.whatsapp }));
  if (empresaId === 'emp-boutique') {
    s(k('productos'), JSON.stringify(BOUTIQUE_PRODUCTOS));
    s(k('movimientos'), '[]');
    s(k('org_inventario'), JSON.stringify(BOUTIQUE_ORG));
    s(k('contactos'), JSON.stringify(BOUTIQUE_CONTACTOS));
    s(k('pedidos'), JSON.stringify(BOUTIQUE_PEDIDOS));
    s(k('leads'), JSON.stringify(BOUTIQUE_LEADS));
    s(k('conversaciones'), '[]');
    s(k('promociones'), '[]');
    s(k('seed_4ejemplos'), '1');
  }
  s(listo, '1');
}
