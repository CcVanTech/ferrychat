import { z } from "zod";
import { esNotacionCientifica } from "@/lib/csv-archivo";
import { normalizeMx } from "@/lib/meta/client";

/**
 * 133 — Cédula/RUC, correo y ciudad: reglas puras, compartidas por la ficha, el
 * alta, el importador y el exportador.
 */

export const MAX_CORREO = 254;
export const MAX_CIUDAD = 80;
export const ERROR_CEDULA = "Escribe una cédula de 10 dígitos o un RUC de 13";
export const ERROR_CORREO = "El correo no es válido";
export const ERROR_CIUDAD = `La ciudad admite hasta ${MAX_CIUDAD} caracteres`;
export const AVISO_VERIFICADOR = "Revisa la cédula: el dígito verificador no coincide.";

const compacta = (v: string) => v.replace(/[\s.\-\u00a0]/g, "");

/** Algoritmo de la cédula ecuatoriana (provincia 01–24 o 30, módulo 10). */
export function verificadorCedulaCorrecto(cedula: string): boolean {
  if (!/^\d{10}$/.test(cedula)) return false;
  const provincia = Number(cedula.slice(0, 2));
  if (!((provincia >= 1 && provincia <= 24) || provincia === 30) || Number(cedula[2]) > 5) return false;
  let suma = 0;
  for (let i = 0; i < 9; i++) {
    const p = Number(cedula[i]) * (i % 2 === 0 ? 2 : 1);
    suma += p > 9 ? p - 9 : p;
  }
  return (10 - (suma % 10)) % 10 === Number(cedula[9]);
}

/** Solo avisa, y solo en cédulas: los RUC de sociedades siguen otras reglas. */
export const avisoDeCedula = (cedula: string | null | undefined): string | null =>
  cedula && cedula.length === 10 && !verificadorCedulaCorrecto(cedula) ? AVISO_VERIFICADOR : null;

export type CedulaLeida =
  | { ok: true; valor: string | null; completada: boolean }
  | { ok: false; motivo: "cientifica" | "formato" };

export function leerCedula(crudo: string): CedulaLeida {
  if (esNotacionCientifica(crudo)) return { ok: false, motivo: "cientifica" };
  const v = compacta(crudo);
  if (!v) return { ok: true, valor: null, completada: false };
  if (!/^\d+$/.test(v)) return { ok: false, motivo: "formato" };
  if (v.length === 10 || v.length === 13) return { ok: true, valor: v, completada: false };
  // Excel le quitó el cero inicial: se repone solo si el verificador lo confirma.
  if ((v.length === 9 || (v.length === 12 && !v.endsWith("000"))) && verificadorCedulaCorrecto(`0${v}`.slice(0, 10))) {
    return { ok: true, valor: `0${v}`, completada: true };
  }
  return { ok: false, motivo: "formato" };
}

export function leerCorreo(crudo: string): { ok: true; valor: string | null } | { ok: false } {
  const v = crudo.trim();
  if (!v) return { ok: true, valor: null };
  return v.length <= MAX_CORREO && z.string().email().safeParse(v).success ? { ok: true, valor: v } : { ok: false };
}

export function leerCiudad(crudo: string): { ok: true; valor: string | null } | { ok: false } {
  const v = crudo.replace(/\s+/g, " ").trim();
  return v.length <= MAX_CIUDAD ? { ok: true, valor: v || null } : { ok: false };
}

function campo(leer: (v: string) => { ok: true; valor: string | null } | { ok: false }, mensaje: string) {
  return z.string().max(400).nullable().transform((v, ctx) => {
    const r = leer(v ?? "");
    if (r.ok) return r.valor;
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: mensaje });
    return z.NEVER;
  }).optional();
}

/** Los tres campos en el cuerpo de alta y edición; "" o null los borra. */
export const camposDeContacto = {
  cedula: campo(leerCedula, ERROR_CEDULA),
  email: campo(leerCorreo, ERROR_CORREO),
  city: campo(leerCiudad, ERROR_CIUDAD),
};

/** Con guion no es un número para Excel: conserva el cero inicial sin apóstrofo. */
export const cedulaParaCsv = (v: string): string =>
  v.length >= 10 ? `${v.slice(0, 9)}-${v.slice(9)}` : v;

/** Grupos irregulares: Excel no lo convierte en número ni en notación científica. */
export const telefonoParaCsv = (v: string): string => {
  const d = v.replace(/\D/g, "");
  return [d.slice(0, 3), d.slice(3, 5), d.slice(5, 8), d.slice(8)].filter(Boolean).join(" ");
};

/** `parseBody` antepone la llave («email: …»): a la persona, solo el motivo. */
export const sinNombreDeCampo = (mensaje: string | undefined): string | undefined =>
  mensaje?.replace(/(^|; )(cedula|email|city): /g, "$1");

const SOLO_NUMEROS = /^[\d\s.+()\-]*$/;

/** Un «nombre» sin una sola letra: es un número, no cómo se llama la persona. */
export const nombreEsNumero = (nombre: string): boolean => SOLO_NUMEROS.test(nombre) && /\d/.test(nombre);

/** ¿El nombre es el propio teléfono, escrito de cualquier forma? (521 y 52 son el mismo). */
export const nombreEsElTelefono = (nombre: string, telefono: string): boolean =>
  nombreEsNumero(nombre) && telefono !== "" &&
  normalizeMx(nombre.replace(/\D/g, "")) === normalizeMx(telefono.replace(/\D/g, ""));

/**
 * La única regla de «esto puede ser una cédula» (solo números, 3 o más). La usan
 * la pantalla (buscar por POST y no dejarlo en la dirección) y el servidor
 * (buscar por cédula), así que exportar devuelve lo mismo que se ve.
 */
export const buscaPorCedula = (q: string): boolean => SOLO_NUMEROS.test(q) && q.replace(/\D/g, "").length >= 3;

/**
 * `GET /api/contacts`, o `POST /api/contacts/search` cuando el texto puede ser
 * una cédula: se busca solo así, para que no quede en ninguna URL.
 */
export function buscarContactos(params: URLSearchParams, init: RequestInit = {}): Promise<Response> {
  if (!buscaPorCedula(params.get("q") ?? "")) {
    const qs = params.toString();
    return fetch(`/api/contacts${qs ? `?${qs}` : ""}`, init);
  }
  return fetch("/api/contacts/search", {
    ...init, method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify(Object.fromEntries(params)),
  });
}
