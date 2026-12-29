/**
 * Registro técnico seguro (ADR 0010). La ÚNICA puerta a la consola del servidor
 * (`tests/unit/consistencia-registro.test.ts` lo vigila). Guía: docs/agents/registro.md.
 *
 * Una línea por evento: `[área] mensaje nivel=error clave=valor … ref=…`.
 * El mensaje es un texto FIJO; lo variable entra solo por `datos`, con claves de
 * una lista cerrada que se validan una a una. De un error sale su categoría
 * (nombre, código, restricción, estado HTTP y archivo:línea): nunca el mensaje,
 * los parámetros ni la `cause`.
 *
 * Sin dependencias de Node: sirve igual en servidor, edge y navegador.
 */

export type CategoriaDeError = { nombre: string; codigo?: string; restriccion?: string };

type Anidable = { name?: unknown; code?: unknown; constraint?: unknown; constraint_name?: unknown; cause?: unknown };

const texto = (v: unknown, max = 80): string | undefined =>
  typeof v === "string" && /^[\w.:-]+$/.test(v) && !/\d{7,}/.test(v) ? v.slice(0, max) : undefined;

export function categoriaDeError(err: unknown): CategoriaDeError {
  const e = (typeof err === "object" && err !== null ? err : {}) as Anidable;
  // El error de Postgres suele venir envuelto (`DrizzleQueryError.cause`).
  const interno = (typeof e.cause === "object" && e.cause !== null ? e.cause : e) as Anidable;
  return {
    nombre: texto(e.name) ?? (err instanceof Error ? "Error" : typeof err),
    codigo: texto(interno.code) ?? texto(e.code),
    restriccion: texto(interno.constraint_name) ?? texto(interno.constraint),
  };
}

/** Primer punto del código propio (o compilado) en la pila, sin el mensaje. */
function origenDeError(err: unknown): string | undefined {
  if (!(err instanceof Error) || typeof err.stack !== "string") return undefined;
  // El mensaje encabeza la pila y puede traer datos: se descarta antes de mirar.
  const pila = err.message ? (err.stack.split(err.message).pop() ?? "") : err.stack;
  for (const linea of pila.split("\n")) {
    const m = /^\s+at .*?([\w.[\]-]+\.(?:tsx?|m?js)):(\d+):\d+\)?$/.exec(linea);
    if (m && !linea.includes("node_modules") && !linea.includes("node:")) return `${m[1]}:${m[2]}`;
  }
  return undefined;
}

/**
 * Error propio y accionable para quien instala (configuración): su mensaje SÍ se
 * registra. Úsalo solo con textos que no lleven datos ni secretos.
 */
export class ErrorDeConfiguracion extends Error {
  readonly registrable = true;
  override name = "ErrorDeConfiguracion";
}

const PISTAS: Record<string, string> = {
  ECONNREFUSED: "el servicio no acepta conexiones: revisa host, puerto y que esté arriba",
  ENOTFOUND: "el host configurado no existe",
  "28P01": "usuario o clave de la base incorrectos",
  "3D000": "la base de datos indicada no existe",
  "42P01": "falta una tabla: ¿se aplicaron las migraciones?",
};

/**
 * Errores de Next y Node con mensaje FIJO que salen sin código ni archivo. Lista
 * cerrada: se compara el mensaje y se escribe el motivo, nunca el texto (el de
 * Next puede traer el id que mandó quien hizo la petición).
 */
const CONOCIDOS: { motivo: string; nivel: Nivel; es: (e: Error & { code?: unknown }) => boolean }[] = [
  {
    // Esta versión no tiene esa acción: un escáner o una pestaña de otra versión. Se responde 404.
    motivo: "accion_de_servidor_inexistente",
    nivel: "aviso",
    es: (e) =>
      /^Failed to find Server Action( "[^"]*")?\. This request might be from an older or newer deployment\./.test(e.message) ||
      e.message.startsWith("The Server Reference ID did not match the expected format."),
  },
  // El que se fue antes de terminar de enviar (Node). Un ECONNRESET saliente dice «read ECONNRESET» y no entra.
  { motivo: "cliente_corto_la_peticion", nivel: "info", es: (e) => e.message === "aborted" && e.code === "ECONNRESET" },
  // El que se fue antes de recibir la página (Next).
  { motivo: "cliente_corto_la_respuesta", nivel: "info", es: (e) => e.name === "ResponseAborted" },
  {
    motivo: "cabecera_de_router_invalida",
    nivel: "aviso",
    es: (e) => e.message === "The router state header was sent but could not be parsed.",
  },
];

function conocido(err: unknown) {
  return err instanceof Error ? CONOCIDOS.find((c) => c.es(err)) : undefined;
}

/** `error`, salvo que el catálogo diga que ese fallo es del cliente. */
export function nivelDeError(err: unknown): Nivel {
  return conocido(err)?.nivel ?? "error";
}

/** Los campos seguros de un error, ya como `clave=valor`. */
export function describirError(err: unknown): string {
  const { nombre, codigo, restriccion } = categoriaDeError(err);
  const e = (typeof err === "object" && err !== null ? err : {}) as {
    status?: unknown;
    code?: unknown;
    type?: unknown;
    digest?: unknown;
    __NEXT_ERROR_CODE?: unknown;
  };
  const partes = [`error=${nombre}`];
  if (codigo) partes.push(`codigo=${codigo}`);
  if (restriccion) partes.push(`restriccion=${restriccion}`);
  if (typeof e.status === "number") partes.push(`http=${e.status}`);
  if (typeof e.code === "number") partes.push(`codigoProveedor=${e.code}`);
  const tipo = texto(e.type);
  if (tipo) partes.push(`tipo=${tipo}`);
  const motivo = conocido(err)?.motivo;
  if (motivo) partes.push(`motivo=${motivo}`);
  // Sin motivo, lo que Next pone para distinguir un error de otro: su código y su digest (un hash).
  const codigoNext = e.__NEXT_ERROR_CODE;
  if (typeof codigoNext === "string" && /^E\d{1,5}$/.test(codigoNext)) partes.push(`next=${codigoNext}`);
  if (!motivo && typeof e.digest === "string" && /^\d{1,10}$/.test(e.digest)) partes.push(`digest=${e.digest}`);
  const en = origenDeError(err);
  if (en) partes.push(`en=${en}`);
  if (codigo && Object.hasOwn(PISTAS, codigo)) partes.push(`pista="${PISTAS[codigo]}"`);
  if (err instanceof Error && (err as { registrable?: unknown }).registrable === true) {
    partes.push(`mensaje="${err.message.replace(/\s*\n\s*/g, " | ")}"`);
  }
  return partes.join(" ");
}

/* ── Enmascaradores ───────────────────────────────────────────────────────── */

/** `+593 99 123 4567` → `+593 •••• 4567`. Sin `+`, solo los últimos 4. */
export function enmascararTelefono(valor: string): string {
  const digitos = valor.replace(/\D/g, "");
  if (digitos.length < 7) return "••••";
  // Prefijo de país: 1 y 7 son de un dígito; los demás se muestran con hasta 3.
  const pais = valor.trim().startsWith("+") ? `+${digitos.slice(0, /^[17]/.test(digitos) ? 1 : 3)} ` : "";
  return `${pais}•••• ${digitos.slice(-4)}`;
}

/** `bea@dominio.com` → `b•••@dominio.com`. */
export function enmascararCorreo(valor: string): string {
  const arroba = valor.lastIndexOf("@");
  return arroba < 1 ? "•••" : `${valor.charAt(0)}•••${valor.slice(arroba)}`;
}

/** Llaves y tokens: solo los últimos 4. */
export function enmascararSecreto(valor: string): string {
  return valor.length > 8 ? `••••${valor.slice(-4)}` : "••••";
}

/** Texto libre de una librería ajena: fuera correos, URLs con query, tokens y cifras largas. */
export function redactar(libre: string): string {
  return libre
    .replace(/[\r\n]+/g, " ")
    .replace(/[^\s"'<>]+@[^\s"'<>]+/g, "[correo]")
    .replace(/(https?:\/\/[^\s/"']+)[^\s"']*/g, "$1/…")
    .replace(/\+?\d[\d ()-]{5,}\d/g, "[número]")
    .replace(/[A-Za-z0-9_+/=-]{24,}/g, "[token]")
    .slice(0, 200);
}

/** Método + ruta sin query ni el token que va en la ruta de los webhooks. */
export function rutaSegura(valor: string): string {
  return valor
    .replace(/^[a-z]+:\/\/[^/]+/i, "")
    .replace(/[?#].*$/s, "")
    .replace(/(\/webhooks\/[^/]+\/)[^/]+/, "$1…")
    .replace(/[^\w/.…[\]-]/g, "")
    .slice(0, 160);
}

/* ── Lista permitida ──────────────────────────────────────────────────────── */

type Validador = (v: unknown) => string | undefined;

const patron =
  (re: RegExp): Validador =>
  (v) =>
    typeof v === "string" && re.test(v) ? v : undefined;

const numero: Validador = (v) => (typeof v === "number" && Number.isFinite(v) ? String(v) : undefined);
/** Id interno opaco (nunca una tira de dígitos que pueda ser un teléfono). */
const id: Validador = (v) =>
  typeof v === "string" && /^[\w-]{1,80}$/.test(v) && !/^\d{7,}$/.test(v) ? v : undefined;
/** Id de la cuenta DEL NEGOCIO en Meta o Zernio; no identifica a un contacto. */
const cuentaDelNegocio = patron(/^[\w.:@-]{1,80}$/);
const palabra: Validador = (v) => texto(v);
const archivo = patron(/^[\w./-]{1,200}$/);
const conTexto =
  (f: (s: string) => string): Validador =>
  (v) =>
    typeof v === "string" && v ? f(v) : undefined;

const DATOS = {
  organizacion: id,
  conversacion: id,
  contacto: id,
  despacho: id,
  evento: id,
  asset: id,
  usuario: id,
  lead: id,
  cliente: id,
  cuenta: cuentaDelNegocio,
  anuncio: cuentaDelNegocio,
  canal: palabra,
  tipo: palabra,
  motivo: palabra,
  codigo: palabra,
  eventoCapi: palabra,
  conector: palabra,
  herramienta: palabra,
  persona: palabra,
  concesion: palabra,
  prefijoLlave: patron(/^[\w.-]{1,24}$/),
  permisos: patron(/^[a-z0-9_:. ]{1,200}$/),
  /** Solo frases fijas del propio código (rechazos de OAuth). */
  razon: patron(/^[A-Za-zÁÉÍÓÚáéíóúñ_ ()-]{1,80}$/),
  /** Solo las frases de la entrega al cerebro (`brains/deliver.ts`, `contract.ts`). */
  causa: patron(
    /^(el cerebro (respondió \d{3}( \(no se reintenta\))?|no contestó en \d+ s)|no se pudo conectar con el cerebro)$/
  ),
  http: numero,
  estado: numero,
  intento: numero,
  vuelta: numero,
  minutos: numero,
  horas: numero,
  maximo: numero,
  total: numero,
  fallidos: numero,
  descartados: numero,
  organizaciones: numero,
  caracteres: numero,
  duracionMs: numero,
  hora: patron(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/),
  metodo: patron(/^[A-Z]{3,7}$/),
  ruta: conTexto(rutaSegura),
  host: patron(/^[A-Za-z0-9.[\]:-]{1,120}$/),
  directorio: archivo,
  objeto: archivo,
  /** Huella ya calculada (`@/server/registro/huella`); un id crudo sale como «?». */
  mensajeExterno: patron(/^(?:(?!\d{12}$)[0-9a-f]{12}|h:\d{12})$/),
  telefono: conTexto(enmascararTelefono),
  correo: conTexto(enmascararCorreo),
  secreto: conTexto(enmascararSecreto),
} satisfies Record<string, Validador>;

export type DatosDeRegistro = Partial<Record<keyof typeof DATOS, unknown>>;

/* ── Escritura ────────────────────────────────────────────────────────────── */

type Nivel = "info" | "aviso" | "error";

function referenciaNueva(): string {
  try {
    return globalThis.crypto.randomUUID();
  } catch {
    // Navegador sin contexto seguro: basta con que sirva para buscar.
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

/** Nunca lanza: registrar no puede romper la operación que se registra. */
function escribir(nivel: Nivel, area: string, mensaje: string, datos?: DatosDeRegistro, err?: unknown): string {
  const ref = referenciaNueva();
  let linea = `[${area}] ${mensaje}`;
  try {
    const usados = new Set<string>();
    const valores = new Map<string, string>();
    for (const [clave, bruto] of Object.entries(datos ?? {})) {
      const validar = Object.hasOwn(DATOS, clave) ? DATOS[clave as keyof typeof DATOS] : undefined;
      if (!validar || bruto === undefined || bruto === null || bruto === "") continue;
      valores.set(clave, validar(bruto) ?? "?");
    }
    linea = linea.replace(/\{(\w+)\}/g, (entero, clave: string) => {
      usados.add(clave);
      return valores.get(clave) ?? "?";
    });
    linea += ` nivel=${nivel}`;
    for (const [clave, valor] of valores) {
      if (usados.has(clave)) continue;
      linea += ` ${clave}=${valor.includes(" ") ? `"${valor}"` : valor}`;
    }
    if (err !== undefined) linea += ` ${describirError(err)}`;
    if (nivel === "error" || err !== undefined) linea += ` ref=${ref}`;
  } catch {
    linea += ` nivel=${nivel} ref=${ref}`;
  }
  try {
    if (nivel === "error") console.error(linea);
    else if (nivel === "aviso") console.warn(linea);
    else console.log(linea);
  } catch {
    // Sin consola no hay nada que hacer.
  }
  return ref;
}

/** `mensaje` es un literal; lo variable va en `datos` (o en `{clave}` dentro del texto). Devuelve la referencia. */
export const log = {
  info: (area: string, mensaje: string, datos?: DatosDeRegistro, err?: unknown) =>
    escribir("info", area, mensaje, datos, err),
  aviso: (area: string, mensaje: string, datos?: DatosDeRegistro, err?: unknown) =>
    escribir("aviso", area, mensaje, datos, err),
  error: (area: string, mensaje: string, datos?: DatosDeRegistro, err?: unknown) =>
    escribir("error", area, mensaje, datos, err),
};

/** Puente para librerías que traen su propio logger (Better Auth): texto redactado, sin argumentos. */
export function registrarDeTercero(area: string, nivel: string, libre: string, err?: unknown): void {
  escribir(nivel === "error" ? "error" : nivel === "warn" ? "aviso" : "info", area, redactar(libre), undefined, err);
}

/** Registra la categoría segura y devuelve el id de correlación (también viaja en `X-Request-Id`). */
export function registrarErrorSeguro(prefijo: string, err: unknown): string {
  const m = /^\[([^\]]+)\] (.*)$/.exec(prefijo);
  return escribir("error", m?.[1] ?? "app", m?.[2] ?? prefijo, undefined, err);
}

/**
 * Red de seguridad para lo que NO pasa por `log`: Next imprime el objeto de todo
 * error no capturado, con sus parámetros SQL. Se sustituye por la categoría; los
 * demás objetos se omiten. Los textos pasan tal cual.
 */
export function protegerConsola(consola: Console = console): void {
  const marcada = consola as Console & { __protegida?: boolean };
  if (marcada.__protegida) return;
  marcada.__protegida = true;
  for (const metodo of ["log", "info", "warn", "error", "debug"] as const) {
    const original = consola[metodo].bind(consola);
    consola[metodo] = (...args: unknown[]) => {
      original(
        ...args.map((a) => {
          if (a instanceof Error) {
            return `[servidor] error no capturado nivel=${nivelDeError(a)} ${describirError(a)} ref=${referenciaNueva()}`;
          }
          return typeof a === "object" && a !== null ? "[objeto omitido]" : a;
        })
      );
    };
  }
}

/** El 500 genérico de siempre, con el id de correlación en la cabecera. */
export function respuestaInterna(id: string, crear: () => Response): Response {
  const r = crear();
  r.headers.set("x-request-id", id);
  return r;
}
