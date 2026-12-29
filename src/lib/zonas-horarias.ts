/**
 * Zonas horarias para Ajustes: desfase, etiqueta y búsqueda. Todo sale de
 * `Intl` para la fecha que se le pase (el desfase cambia con el horario de
 * verano); aquí no se escribe ninguno a mano. La lista la arma el servidor
 * (`opcionesDeZona`); el navegador solo la filtra.
 */
import { isValidTimeZone } from "@/lib/time/slots";

/** Los nombres IANA no dicen el país: las zonas habituales, con nombre en español. */
export const HABITUALES = [
  ["America/Guayaquil", "Ecuador (Quito, Guayaquil)"],
  ["Pacific/Galapagos", "Ecuador (Galápagos)"],
  ["America/Bogota", "Colombia"],
  ["America/Lima", "Perú"],
  ["America/Mexico_City", "México (centro)"],
  ["America/Santiago", "Chile"],
  ["America/Argentina/Buenos_Aires", "Argentina"],
  ["America/New_York", "Estados Unidos (este)"],
  ["Europe/Madrid", "España (península)"],
] as const;

/** Ciudades que `Intl` aún lista con su nombre antiguo: también se buscan por el actual. */
const OTROS_NOMBRES: Record<string, string> = {
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Europe/Kiev": "Europe/Kyiv",
};

export type OpcionZona = {
  /** Nombre IANA: es lo que se guarda. */
  zona: string;
  etiqueta: string;
  /** Minutos respecto a UTC en la fecha consultada. */
  desfase: number;
  /** Texto normalizado en el que busca `buscarZonas`. */
  indice: string;
};

const relojes = new Map<string, Intl.DateTimeFormat>();

function reloj(zona: string) {
  let formato = relojes.get(zona);
  if (!formato) {
    formato = new Intl.DateTimeFormat("en-US", {
      timeZone: zona,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    });
    relojes.set(zona, formato);
  }
  return formato;
}

function partes(zona: string, fecha: Date) {
  const valores: Record<string, number> = {};
  for (const parte of reloj(zona).formatToParts(fecha)) valores[parte.type] = Number(parte.value);
  return valores as Record<"year" | "month" | "day" | "hour" | "minute", number>;
}

export function desfaseMinutos(zona: string, fecha: Date): number {
  const p = partes(zona, fecha);
  const local = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return Math.round((local - Math.floor(fecha.getTime() / 60_000) * 60_000) / 60_000);
}

/** «UTC−5», «UTC+5:30», «UTC+0». */
export function textoDesfase(minutos: number): string {
  const total = Math.abs(minutos);
  const resto = total % 60;
  return `UTC${minutos < 0 ? "−" : "+"}${Math.floor(total / 60)}${resto ? `:${String(resto).padStart(2, "0")}` : ""}`;
}

/** «Ahora son las 10:15 en esta zona» (a la una, «es la»); null si este `Intl` no conoce la zona. */
export function fraseHora(zona: string, fecha: Date): string | null {
  if (!isValidTimeZone(zona)) return null;
  const { hour, minute } = partes(zona, fecha);
  return `Ahora ${hour === 1 ? "es la" : "son las"} ${hour}:${String(minute).padStart(2, "0")} en esta zona`;
}

function nombreDeZona(zona: string): string {
  return HABITUALES.find(([z]) => z === zona)?.[1] ?? zona.replace(/_/g, " ").replace(/\//g, " / ");
}

/** Sin acentos, en minúsculas y con `_` y `/` como espacios. */
function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[_/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type LocaleConZonas = Intl.Locale & { getTimeZones?: () => string[]; timeZones?: string[] };

let paises: Map<string, string[]> | null = null;

/** Zona → países en español. Donde el navegador no lo sepa, queda vacío. */
function paisesPorZona(): Map<string, string[]> {
  if (paises) return paises;
  paises = new Map();
  const nombres = new Intl.DisplayNames(["es"], { type: "region", fallback: "none" });
  const letras = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  for (const a of letras) {
    for (const b of letras) {
      const pais = nombres.of(a + b);
      if (!pais) continue;
      const locale = new Intl.Locale(`und-${a}${b}`) as LocaleConZonas;
      for (const zona of locale.getTimeZones?.() ?? locale.timeZones ?? []) {
        paises.set(zona, [...(paises.get(zona) ?? []), pais]);
      }
    }
  }
  return paises;
}

const genericos = new Map<string, string>();

/** «hora de Venezuela», «hora estándar de Japón»: otra vía para buscar por país. */
function nombreGenerico(zona: string): string {
  let nombre = genericos.get(zona);
  if (nombre === undefined) {
    nombre =
      new Intl.DateTimeFormat("es", { timeZone: zona, timeZoneName: "longGeneric" })
        .formatToParts()
        .find((p) => p.type === "timeZoneName")?.value ?? "";
    genericos.set(zona, nombre);
  }
  return nombre;
}

function opcion(zona: string, fecha: Date): OpcionZona {
  const desfase = desfaseMinutos(zona, fecha);
  const nombre = nombreDeZona(zona);
  return {
    zona,
    desfase,
    etiqueta: `${nombre} · ${textoDesfase(desfase)}`,
    indice: normalizar(
      [nombre, zona, OTROS_NOMBRES[zona], nombreGenerico(zona), ...(paisesPorZona().get(zona) ?? [])].join(" ")
    ),
  };
}

/**
 * Habituales primero, en su orden; el resto por desfase y nombre. `guardada`
 * se conserva aunque no esté en la lista. Solo ofrece lo que acepta el PUT
 * (`isValidTimeZone`).
 */
export function opcionesDeZona(fecha: Date, guardada: string): OpcionZona[] {
  const habituales: string[] = HABITUALES.map(([z]) => z);
  // `Intl` puede listar una habitual con otro nombre (America/Buenos_Aires).
  const repetidas = new Set([...habituales, ...habituales.map((z) => reloj(z).resolvedOptions().timeZone)]);
  const resto = Intl.supportedValuesOf("timeZone").filter((z) => !repetidas.has(z));
  if (!habituales.includes(guardada) && !resto.includes(guardada)) resto.push(guardada);
  return [
    ...habituales.filter(isValidTimeZone).map((z) => opcion(z, fecha)),
    ...resto
      .filter(isValidTimeZone)
      .map((z) => opcion(z, fecha))
      .sort((a, b) => a.desfase - b.desfase || a.zona.localeCompare(b.zona, "es")),
  ];
}

/** «utc-5», «UTC −5», «-5», «gmt-5», «-05:00» → −300. */
function desfaseEscrito(consulta: string): number | null {
  const m = /^(?:utc|gmt)?([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(consulta.replace(/\s/g, "").replace(/−/g, "-"));
  if (!m) return null;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0));
}

export function buscarZonas(opciones: OpcionZona[], texto: string): OpcionZona[] {
  const consulta = normalizar(texto);
  if (!consulta) return opciones;
  const desfase = desfaseEscrito(consulta);
  if (desfase !== null) return opciones.filter((o) => o.desfase === desfase);
  const palabras = consulta.split(" ");
  const halladas = opciones.filter((o) => palabras.every((p) => o.indice.includes(p)));
  // Palabra completa primero («india» antes que «Indiana»), sin alterar el resto del orden.
  const completa = (o: OpcionZona) => {
    const suyas = new Set(o.indice.split(/[^a-z0-9]+/));
    return palabras.every((p) => suyas.has(p));
  };
  return [...halladas.filter(completa), ...halladas.filter((o) => !completa(o))];
}
