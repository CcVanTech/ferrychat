import { armarPlantilla, esNotacionCientifica } from "@/lib/csv-archivo";
import { telefonoInternacional } from "@/lib/region";
import { normalizeMx } from "@/lib/meta/client";
import { leerCedula, leerCiudad, leerCorreo, nombreEsElTelefono, nombreEsNumero } from "@/lib/datos-contacto";
import { sinGuardaDeFormula } from "@/lib/inventario-csv";

/**
 * Importación de contactos desde un CSV: la parte PURA.
 *
 * La usan los dos lados: el diálogo, para enseñar qué se va a importar antes
 * de mandar nada, y el endpoint, que vuelve a validar porque no confía en lo
 * que diga el navegador. Con una sola copia, lo que el dueño ve en la vista
 * previa es exactamente lo que el servidor acepta.
 */

export const IMPORT_MAX_ROWS = 2000;

/** 133 — `id` (del archivo exportado) identifica al contacto; con él, `phone` puede venir vacío. */
export type ImportRow = {
  name: string;
  phone: string;
  id?: string;
  cedula?: string;
  email?: string;
  city?: string;
  /** Renglón del archivo, para los avisos del servidor. */
  line?: number;
};

/** 133 — Una celda que no entra; el renglón sí se importa. */
export type ImportAviso = { line: number; name: string; texto: string };

export type ImportProblem = {
  /** Renglón del archivo, contando el encabezado como 1. */
  line: number;
  name: string;
  reason: "sin_telefono" | "sin_codigo_pais" | "telefono_invalido" | "repetido" | "notacion_cientifica" | "ejemplo" | "telefono_distinto";
};

export const PROBLEM_LABELS: Record<ImportProblem["reason"], string> = {
  sin_telefono: "sin teléfono",
  sin_codigo_pais: "le falta el código de país",
  telefono_invalido: "teléfono inválido",
  repetido: "repetido en el archivo",
  notacion_cientifica: "Excel convirtió el teléfono en notación científica; escríbelo con espacios",
  ejemplo: "es un ejemplo de la plantilla; no se importa",
  telefono_distinto: "el teléfono no coincide con el del contacto; el teléfono no se cambia",
};

/** Comillas abiertas al inicio de un campo y nunca cerradas. */
export class CsvSinCerrar extends Error {
  constructor(readonly linea: number) {
    super(`En la línea ${linea} hay unas comillas sin cerrar. Ciérralas o quítalas y vuelve a subir el archivo.`);
    this.name = "CsvSinCerrar";
  }
}

/**
 * El campo entrecomillado que abre en `desde`: su texto y dónde sigue la
 * lectura. `null` = tras el cierre hay más texto, así que no era un campo
 * entrecomillado y las comillas son suyas (`"Especial" 1/2"`).
 */
function campoEntreComillas(src: string, desde: number, delimiter: string): { texto: string; sigue: number } | null {
  let texto = "";
  for (let i = desde + 1; i < src.length; i++) {
    if (src[i] !== '"') texto += src[i];
    else if (src[i + 1] === '"') texto += src[++i];
    else {
      let sigue = i + 1;
      while (src[sigue] !== delimiter && (src[sigue] === " " || src[sigue] === "\t")) sigue++;
      const fin = sigue >= src.length || [delimiter, "\r", "\n"].includes(src[sigue]!);
      return fin ? { texto, sigue } : null;
    }
  }
  throw new CsvSinCerrar(src.slice(0, desde).split(/\r\n|\r|\n/).length);
}

/**
 * CSV a tabla. `;`, `,` o tabulador como separador (Excel en español exporta
 * con `;`). Las comillas solo abren texto al INICIO del campo (los espacios de
 * antes no cuentan), y dentro valen comillas dobladas y saltos de línea; en
 * medio son un carácter más: `Tubo 1/2" PVC`. Lanza `CsvSinCerrar`.
 */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = [",", ";", "\t"]
    .map((d) => ({ d, n: firstLine.split(d).length }))
    .sort((a, b) => b.n - a.n)[0]!.d;

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    const entrecomillado = ch === '"' && field.trim() === "" ? campoEntreComillas(src, i, delimiter) : null;
    if (entrecomillado) {
      field = entrecomillado.texto;
      i = entrecomillado.sigue - 1;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  // `""` al final del archivo deja un campo vacío que también cuenta.
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

const PHONE_HEADERS = ["telefono", "phone", "whatsapp", "celular", "movil", "numero", "tel"];
const NAME_HEADERS = ["nombre", "name", "contacto", "first name", "firstname"];
const SURNAME_HEADERS = ["apellido", "apellidos", "last name", "lastname"];
const CEDULA_HEADERS = ["cedula", "ruc", "cedula/ruc", "cedula o ruc", "identificacion"];
const EMAIL_HEADERS = ["correo", "email", "e-mail", "correo electronico"];
const CITY_HEADERS = ["ciudad", "city"];

/**
 * 131 — Las columnas de la plantilla. El encabezado sale de las mismas listas
 * con las que se detectan las columnas al importar. Los teléfonos de ejemplo van
 * con espacios para que Excel no los convierta en número.
 */
export const COLUMNAS_CONTACTOS = [
  { columna: NAME_HEADERS[0]!, obligatoria: true, ejemplos: ["EJEMPLO Ana", "EJEMPLO Luis"], nota: "La columna debe estar; una celda vacía toma el teléfono como nombre." },
  { columna: SURNAME_HEADERS[0]!, obligatoria: false, ejemplos: ["Borra esta fila", ""], nota: "Se une al nombre." },
  { columna: PHONE_HEADERS[0]!, obligatoria: true, ejemplos: ["593 99 000 0000", "099 000 0001"], nota: "Con código de país; un número de Ecuador (099…) se completa solo. Escríbelo con espacios para que Excel no lo cambie." },
  { columna: "cedula", obligatoria: false, ejemplos: ["", ""], nota: "Cédula (10 dígitos) o RUC (13). Escríbelo con guion antes del último dígito de la cédula (171234567-8) para que Excel conserve el cero inicial." },
  { columna: "correo", obligatoria: false, ejemplos: ["ana@example.com", ""], nota: "Un correo por contacto." },
  { columna: "ciudad", obligatoria: false, ejemplos: ["Quito", ""], nota: "Ciudad del cliente." },
];

const NOMBRES_DE_EJEMPLO = new Set(["EJEMPLO Ana Borra esta fila", "EJEMPLO Luis"]);

export const plantillaContactos = (): string =>
  armarPlantilla([
    COLUMNAS_CONTACTOS.map((c) => c.columna),
    ...[0, 1].map((n) => COLUMNAS_CONTACTOS.map((c) => c.ejemplos[n]!)),
  ]);

/**
 * Qué columna es cuál, por el encabezado. Devuelve null si no hay columna de
 * teléfono: sin ella no hay nada que importar, y adivinarla por el contenido
 * acabaría importando una columna de montos como teléfonos.
 */
export function detectColumns(
  header: string[]
): {
  name: number; surname: number | null; phone: number;
  id?: number; cedula?: number; email?: number; city?: number;
} | null {
  const cols = header.map(plain);
  const find = (candidates: string[]) => {
    const exact = cols.findIndex((c) => candidates.includes(c));
    if (exact >= 0) return exact;
    return cols.findIndex((c) => candidates.some((k) => c.startsWith(k)));
  };
  const phone = find(PHONE_HEADERS);
  const name = find(NAME_HEADERS);
  if (phone < 0 || name < 0 || phone === name) return null;
  const surname = find(SURNAME_HEADERS);
  // `id` solo exacto: «identificacion» empieza igual y es la cédula.
  const extras = Object.fromEntries(
    Object.entries({
      id: cols.indexOf("id"),
      cedula: find(CEDULA_HEADERS),
      email: find(EMAIL_HEADERS),
      city: find(CITY_HEADERS),
    }).filter(([, i]) => i >= 0 && i !== name && i !== phone)
  );
  return { name, surname: surname >= 0 && surname !== name ? surname : null, phone, ...extras };
}

/**
 * Teléfono a identidad de WhatsApp, o el motivo por el que no sirve.
 *
 * Exige código de país igual que el alta manual: diez dígitos son un número
 * local en varios países, y asumir uno produciría un contacto que jamás casa
 * con quien escriba después.
 */
export function normalizeImportPhone(
  raw: string
): { ok: true; phone: string } | { ok: false; reason: ImportProblem["reason"] } {
  // 131 — «5,93991E+11» sin esto quedaba como un número de 14 dígitos válido y falso.
  if (esNotacionCientifica(raw)) return { ok: false, reason: "notacion_cientifica" };
  const digits = telefonoInternacional(raw);
  if (!digits) return { ok: false, reason: "sin_telefono" };
  if (digits.length > 15) return { ok: false, reason: "telefono_invalido" };
  if (digits.length < 11) return { ok: false, reason: "sin_codigo_pais" };
  return { ok: true, phone: normalizeMx(digits) };
}

/**
 * Filas crudas a filas importables + lo que se quedó fuera y por qué. Es
 * idempotente: el servidor la vuelve a pasar sobre lo que manda el navegador.
 */
export function prepareImport(rows: ImportRow[]): {
  valid: ImportRow[];
  problems: ImportProblem[];
  avisos: ImportAviso[];
} {
  const valid: ImportRow[] = [];
  const problems: ImportProblem[] = [];
  const avisos: ImportAviso[] = [];
  const seen = new Set<string>();
  const ids = new Set<string>();
  rows.forEach((r, i) => {
    const line = r.line ?? i + 2;
    const name = r.name.replace(/\s+/g, " ").trim().slice(0, 120);
    const id = r.id?.trim();
    const aviso = (texto: string) => avisos.push({ line, name, texto });
    // 131 — Los ejemplos de la plantilla se reconocen por su nombre exacto.
    if (NOMBRES_DE_EJEMPLO.has(name)) {
      problems.push({ line, name, reason: "ejemplo" });
      return;
    }
    const res = normalizeImportPhone(r.phone);
    if (!res.ok && !id) {
      problems.push({ line, name, reason: res.reason });
      return;
    }
    const phone = res.ok ? res.phone : "";
    // 133 — Un número no es un nombre: no reemplaza el que ya hay. Sin aviso si es
    // el propio teléfono (así entra una celda vacía cuando el servidor repasa).
    const numerico = esNotacionCientifica(name) || nombreEsNumero(name);
    if (numerico && !nombreEsElTelefono(name, phone)) aviso("el nombre es un número; no se importa como nombre");
    const nombre = numerico ? "" : name;
    if (!res.ok && res.reason === "notacion_cientifica") aviso(PROBLEM_LABELS.notacion_cientifica);
    if (id ? ids.has(id) : seen.has(phone)) {
      problems.push({ line, name, reason: "repetido" });
      return;
    }
    if (id) ids.add(id);
    if (phone) seen.add(phone);

    const extras: Pick<ImportRow, "cedula" | "email" | "city"> = {};
    const cedula = leerCedula(r.cedula ?? "");
    if (!cedula.ok) {
      aviso(cedula.motivo === "cientifica"
        ? "Excel convirtió la cédula/RUC en notación científica; no se importa ese dato"
        : "la cédula/RUC no tiene 10 ni 13 dígitos; no se importa ese dato");
    } else if (cedula.valor) {
      extras.cedula = cedula.valor;
      if (cedula.completada) aviso("se repuso el cero inicial de la cédula/RUC");
    }
    const email = leerCorreo(r.email ?? "");
    if (!email.ok) aviso("el correo no es válido; no se importa ese dato");
    else if (email.valor) extras.email = email.valor;
    const city = leerCiudad(r.city ?? "");
    if (!city.ok) aviso("la ciudad es demasiado larga; no se importa ese dato");
    else if (city.valor) extras.city = city.valor;

    // Sin nombre se importa igual, con el teléfono como nombre: es lo mismo
    // que hace la ingesta cuando alguien escribe sin nombre de perfil.
    valid.push({ name: nombre || phone, phone, ...(id ? { id, line } : {}), ...extras });
  });
  return { valid, problems, avisos };
}

/** Del texto del archivo a filas listas, o el motivo por el que no se pudo leer. */
export function readImportFile(
  text: string
):
  | {
      ok: true; valid: ImportRow[]; problems: ImportProblem[]; avisos: ImportAviso[]; total: number;
      /** 133 — El archivo trae columna de cédula. */
      conCedula: boolean;
    }
  | { ok: false; error: string } {
  let table: string[][];
  try {
    table = parseCsv(text);
  } catch (err) {
    if (err instanceof CsvSinCerrar) return { ok: false, error: err.message };
    throw err;
  }
  if (table.length < 2) {
    return { ok: false, error: "El archivo está vacío o solo trae el encabezado." };
  }
  const cols = detectColumns(table[0]!);
  if (!cols) {
    return {
      ok: false,
      error:
        "No encontré las columnas. El archivo necesita una columna «nombre» y una «telefono» en el primer renglón.",
    };
  }
  const body = table.slice(1);
  if (body.length > IMPORT_MAX_ROWS) {
    return {
      ok: false,
      error: `El archivo trae ${body.length} renglones; el máximo por importación es ${IMPORT_MAX_ROWS}.`,
    };
  }
  const celda = (r: string[], i: number | undefined) =>
    i === undefined ? "" : sinGuardaDeFormula((r[i] ?? "").trim());
  const rows: ImportRow[] = body.map((r) => ({
    name: [celda(r, cols.name), celda(r, cols.surname ?? undefined)].filter(Boolean).join(" "),
    phone: r[cols.phone] ?? "",
    ...(cols.id !== undefined ? { id: celda(r, cols.id) } : {}),
    ...(cols.cedula !== undefined ? { cedula: celda(r, cols.cedula) } : {}),
    ...(cols.email !== undefined ? { email: celda(r, cols.email) } : {}),
    ...(cols.city !== undefined ? { city: celda(r, cols.city) } : {}),
  }));
  return { ok: true, ...prepareImport(rows), total: body.length, conCedula: cols.cedula !== undefined };
}
