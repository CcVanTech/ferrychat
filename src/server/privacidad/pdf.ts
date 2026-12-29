import { formatMoneyCents } from "@/lib/money";
import { DECLARACION_PEDIDOS_OMITIDOS } from "@/lib/privacidad-exportacion";
import type { armarExportacionContacto } from "./datos";

type DatosCopia = ReturnType<typeof armarExportacionContacto>;

type Estilo = "titulo" | "subtitulo" | "seccion" | "cuerpo";
type Linea = { texto: string; estilo: Estilo };

const ANCHO_PAGINA = 595;
const ALTO_PAGINA = 842;
const MARGEN = 48;
const ANCHO_UTIL = ANCHO_PAGINA - MARGEN * 2;

const TAMANOS: Record<Estilo, number> = {
  titulo: 16,
  subtitulo: 9,
  seccion: 11.5,
  cuerpo: 9.5,
};

/**
 * Ancho aproximado en Helvetica/WinAnsi. Es conservador: prefiere cortar una
 * línea antes que salirse del margen derecho.
 */
function anchoTexto(texto: string, tamano: number, negrita: boolean): number {
  let unidades = 0;
  for (const ch of texto) {
    const cp = ch.codePointAt(0) ?? 63;
    let w = 0.52;
    if (ch === " ") w = 0.28;
    else if (".,:;!|'`".includes(ch)) w = 0.28;
    else if ("ilIj".includes(ch)) w = 0.25;
    else if ("frtt".includes(ch)) w = 0.36;
    else if ("mwMW".includes(ch)) w = 0.83;
    else if (cp >= 65 && cp <= 90) w = 0.67;
    else if (cp >= 48 && cp <= 57) w = 0.56;
    else if (cp >= 97 && cp <= 122) w = 0.5;
    else if (cp >= 0xc0) w = cp <= 0xde ? 0.67 : 0.5;
    unidades += w;
  }
  return unidades * tamano * (negrita ? 1.05 : 1.03);
}

function envolver(texto: string, estilo: Estilo): string[] {
  const tamano = TAMANOS[estilo];
  const negrita = estilo === "titulo" || estilo === "seccion";
  const limpio = texto.replace(/\s+/g, " ").trim();
  if (!limpio) return [""];
  const palabras = limpio.split(" ");
  const lineas: string[] = [];
  let actual = "";
  const cabe = (s: string) => anchoTexto(s, tamano, negrita) <= ANCHO_UTIL - 8;
  for (const palabra of palabras) {
    const intento = actual ? `${actual} ${palabra}` : palabra;
    if (cabe(intento)) {
      actual = intento;
      continue;
    }
    if (actual) {
      lineas.push(actual);
      actual = "";
    }
    if (cabe(palabra)) {
      actual = palabra;
    } else {
      // Palabra muy larga: se parte por caracteres para no salir del margen.
      let trozo = "";
      for (const ch of palabra) {
        if (!cabe(trozo + ch) && trozo) {
          lineas.push(trozo);
          trozo = ch;
        } else {
          trozo += ch;
        }
      }
      actual = trozo;
    }
  }
  if (actual) lineas.push(actual);
  return lineas.length > 0 ? lineas : [""];
}

/** Mapa mínimo a WinAnsiEncoding (Latin-1 + signos tipográficos habituales). */
const WINANSI_EXTRA: Record<string, number> = {
  "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87,
  "ˆ": 0x88, "‰": 0x89, "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c, "Ž": 0x8e,
  "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97,
  "˜": 0x98, "™": 0x99, "š": 0x9a, "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f,
};

/**
 * El PDF usa Helvetica con WinAnsi (Latin-1 + signos tipográficos). Un
 * carácter fuera de ese repertorio (emoji, escrituras no latinas, controles)
 * no se sustituye por «?» en silencio: se rechaza para no alterar identidades
 * ni datos, y la ruta ofrece la copia en JSON.
 */
export class CaracterNoRepresentablePdf extends Error {
  constructor() {
    super("El PDF no puede representar todos los caracteres sin alterarlos");
    this.name = "CaracterNoRepresentablePdf";
  }
}

function esRepresentableWinAnsi(ch: string): boolean {
  if (WINANSI_EXTRA[ch] !== undefined) return true;
  const cp = ch.codePointAt(0) ?? 0;
  if (cp >= 0x20 && cp <= 0x7e) return true;
  if (cp >= 0xa0 && cp <= 0xff) return true;
  return cp === 0x0a || cp === 0x0d || cp === 0x09;
}

function validarRepresentableWinAnsi(texto: string): void {
  for (const ch of texto) {
    // Los espacios (cualquiera) se normalizan a espacio simple en `envolver`.
    if (/\s/.test(ch)) continue;
    if (!esRepresentableWinAnsi(ch)) throw new CaracterNoRepresentablePdf();
  }
}

function codigoWinAnsi(ch: string): number {
  const extra = WINANSI_EXTRA[ch];
  if (extra !== undefined) return extra;
  const cp = ch.codePointAt(0) ?? 0x3f;
  if (cp >= 0x20 && cp <= 0x7e) return cp;
  if (cp >= 0xa0 && cp <= 0xff) return cp;
  if (cp === 0x0a || cp === 0x0d || cp === 0x09) return 0x20;
  throw new CaracterNoRepresentablePdf();
}

/** Cadena literal PDF en ASCII con escapes octales WinAnsi. */
function literalPdf(texto: string): string {
  let salida = "(";
  for (const ch of texto) {
    const c = codigoWinAnsi(ch);
    if (c === 0x28 || c === 0x29 || c === 0x5c) {
      salida += `\\${String.fromCharCode(c)}`;
    } else if (c >= 0x20 && c <= 0x7e) {
      salida += String.fromCharCode(c);
    } else {
      salida += `\\${c.toString(8).padStart(3, "0")}`;
    }
  }
  return `${salida})`;
}

function fmtImporte(minor: number | null | undefined, moneda: string | null | undefined): string {
  if (minor === null || minor === undefined || !moneda) return "No disponible";
  const formateado = formatMoneyCents(minor, moneda) ?? `${(minor / 100).toFixed(2)} ${moneda}`;
  return `${formateado} (${moneda})`;
}

function fmtFecha(iso: string | null | undefined): string {
  if (!iso) return "—";
  const texto = String(iso).replace("T", " ").replace(/\.\d+Z$/, " UTC").replace(/Z$/, " UTC");
  return texto;
}

function construirLineas(datos: DatosCopia): Linea[] {
  const l: Linea[] = [];
  const agregar = (texto: string, estilo: Estilo = "cuerpo") => l.push({ texto, estilo });
  const seccion = (texto: string) => {
    l.push({ texto: "", estilo: "cuerpo" });
    agregar(texto, "seccion");
  };

  agregar("Datos personales", "titulo");
  agregar(`Copia parcial · Generado en UTC: ${fmtFecha(datos.generadoEn)}`, "subtitulo");
  agregar("Este documento reúne los datos personales y el historial comercial que este CRM guarda sobre ti. No es una certificación ni cierra una solicitud.", "cuerpo");
  if (datos.pedidos !== null) {
    agregar("Los importes se muestran en la moneda indicada en cada pedido. Las fechas están en UTC.", "cuerpo");
  }
  agregar("Algunos datos, como mensajes, adjuntos o información de terceros, pueden requerir revisión separada para proteger a otras personas. Si necesitas más datos, la solicitud se revisará por separado.", "cuerpo");
  agregar("Conserva este documento en un lugar seguro.", "cuerpo");

  seccion("Qué incluye");
  for (const item of [
    "Tu perfil: nombre, canal, origen y fechas.",
    "Teléfono, identidad del canal e identificador de usuario de WhatsApp, si existe.",
    "Direcciones de entrega del contacto, sin referencias libres.",
    "Consentimientos y bajas registrados, sin notas libres.",
    ...(datos.pedidosIncluidos
      ? [
          "Pedidos propios: folio, estado, fechas, importes, abonos y devoluciones.",
          "Líneas de pedido: producto, cantidad, precio e impuesto, sin costos.",
        ]
      : []),
  ]) agregar(`• ${item}`);
  seccion("Qué omite");
  for (const item of [
    "Mensajes y conversaciones.",
    "Notas internas del equipo.",
    "Notas y ficha libre del contacto.",
    "Nota libre del consentimiento.",
    "Notas, referencias y motivos libres de pedidos, pagos y devoluciones.",
    "Direcciones copiadas en pedidos y referencias de dirección.",
    "Referencias de pago y claves internas.",
    "Costos, márgenes y autorizaciones internas.",
    "Datos de terceros, empleados y otros contactos.",
    "Adjuntos y medios privados.",
    "Secretos y credenciales.",
    "Respaldos, copias externas y sistemas de terceros.",
    "Promociones y canjes.",
    ...(datos.pedidosIncluidos ? [] : [DECLARACION_PEDIDOS_OMITIDOS]),
  ]) agregar(`• ${item}`);

  seccion("Datos del contacto");
  const c = datos.contacto;
  agregar(`Nombre: ${c.nombre}`);
  agregar(`Canal: ${c.canal}`);
  agregar(`Identidad de canal: ${c.identidadCanal}`);
  if (c.telefono) agregar(`Teléfono: ${c.telefono}`);
  if (c.correo) agregar(`Correo: ${c.correo}`);
  if (c.ciudad) agregar(`Ciudad: ${c.ciudad}`);
  if (c.cedulaRuc) agregar(`Cédula o RUC: ${c.cedulaRuc}`);
  if (c.waUserId) agregar(`Identificador de usuario de WhatsApp: ${c.waUserId}`);
  if (c.origen) agregar(`Origen: ${c.origen}`);
  if (c.fuente) agregar(`Fuente: ${c.fuente}`);
  if (c.archivadoEn) agregar(`Archivado en: ${fmtFecha(c.archivadoEn)}`);
  agregar(`Creado en: ${fmtFecha(c.creadoEn)}`);
  agregar(`Actualizado en: ${fmtFecha(c.actualizadoEn)}`);

  seccion("Direcciones de entrega del contacto");
  if (datos.direcciones.length === 0) agregar("Sin direcciones registradas.");
  datos.direcciones.forEach((d, i) => {
    agregar(`Dirección ${i + 1}${d.principal ? " (principal)" : ""}: ${d.etiqueta ?? "Sin etiqueta"}`);
    agregar(`  ${d.calle}${d.ciudad ? `, ${d.ciudad}` : ""}${d.sector ? `, ${d.sector}` : ""}`);
    agregar(`  Creada: ${fmtFecha(d.creadaEn)} · Actualizada: ${fmtFecha(d.actualizadaEn)}`);
  });

  seccion("Consentimientos y bajas");
  if (datos.consentimientos.length === 0) agregar("Sin consentimientos registrados.");
  for (const consentimiento of datos.consentimientos) {
    agregar(
      `${consentimiento.finalidad}: ${consentimiento.estado} · ${fmtFecha(consentimiento.ocurridoEn)} · Origen: ${consentimiento.origen} · Registrado: ${fmtFecha(consentimiento.registradoEn)}`
    );
  }

  seccion("Pedidos propios");
  if (datos.pedidos === null) {
    agregar(DECLARACION_PEDIDOS_OMITIDOS);
  } else {
    if (datos.pedidos.length === 0) agregar("Sin pedidos registrados.");
    for (const p of datos.pedidos) {
      agregar(`Pedido ${p.folio} · Estado: ${p.estado} · Moneda: ${p.moneda}`);
      agregar(`  Creado: ${fmtFecha(p.creadoEn)}${p.confirmadoEn ? ` · Confirmado: ${fmtFecha(p.confirmadoEn)}` : ""}`);
      agregar(`  Entrega: ${p.tipoEntrega}${p.fechaEntrega ? ` · Fecha de entrega: ${p.fechaEntrega}` : ""}${p.fechaEnvio ? ` · Fecha de envío: ${p.fechaEnvio}` : ""}`);
      agregar(`  Subtotal: ${fmtImporte(p.subtotalMinor, p.moneda)} · Descuento: ${fmtImporte(p.descuentoMinor, p.moneda)} · Impuesto: ${fmtImporte(p.impuestoMinor, p.moneda)} · Total: ${fmtImporte(p.totalMinor, p.moneda)}`);
      if (p.lineas.length === 0) {
        agregar("  Líneas: sin líneas registradas.");
      } else {
        agregar("  Líneas:");
        for (const linea of p.lineas) {
          agregar(
            `    ${linea.sku} · ${linea.nombre} · ${linea.cantidad} ${linea.unidad} · Precio unitario: ${fmtImporte(linea.precioUnitarioMinor, p.moneda)} · Subtotal: ${fmtImporte(linea.subtotalMinor, p.moneda)} · Descuento: ${fmtImporte(linea.descuentoMinor, p.moneda)} · Impuesto: ${fmtImporte(linea.impuestoMinor, p.moneda)}`
          );
        }
      }
      if (p.abonos.length === 0) {
        agregar("  Abonos: sin abonos registrados.");
      } else {
        agregar("  Abonos:");
        for (const a of p.abonos) {
          agregar(`    ${fmtImporte(a.importeMinor, p.moneda)} · ${a.metodo} · ${fmtFecha(a.fecha)} · ${a.estado}`);
        }
      }
      if (p.devoluciones.length === 0) {
        agregar("  Devoluciones: sin devoluciones registradas.");
      } else {
        agregar("  Devoluciones:");
        for (const d of p.devoluciones) {
          agregar(`    ${fmtImporte(d.importeMinor, p.moneda)} · ${d.metodo} · ${fmtFecha(d.fecha)} · ${d.estado}`);
        }
      }
    }
  }
  return l;
}

function crearPdf(datos: DatosCopia): Buffer {
  const lineas = construirLineas(datos);
  for (const linea of lineas) validarRepresentableWinAnsi(linea.texto);
  const paginas: string[] = [];
  let comandos: string[] = [];
  let y = ALTO_PAGINA - MARGEN;

  const cerrarPagina = () => {
    if (comandos.length === 0) return;
    paginas.push(comandos.join("\n"));
    comandos = [];
    y = ALTO_PAGINA - MARGEN;
  };

  for (const linea of lineas) {
    const tamano = TAMANOS[linea.estilo];
    const negrita = linea.estilo === "titulo" || linea.estilo === "seccion";
    const alto = tamano * 1.45;
    const segmentos = envolver(linea.texto, linea.estilo);
    for (const segmento of segmentos) {
      if (y - alto < MARGEN) cerrarPagina();
      if (segmento) {
        const fuente = negrita ? "F2" : "F1";
        comandos.push(
          `BT /${fuente} ${tamano} Tf 1 0 0 1 ${MARGEN} ${y.toFixed(1)} Tm ${literalPdf(segmento)} Tj ET`
        );
      }
      y -= alto;
    }
    if (linea.estilo === "seccion") y -= 3;
    if (linea.estilo === "titulo") y -= 4;
  }
  cerrarPagina();
  if (paginas.length === 0) paginas.push("");

  const objetos: Buffer[] = [];
  const agregarObjeto = (cuerpo: string | Buffer): number => {
    objetos.push(Buffer.isBuffer(cuerpo) ? cuerpo : Buffer.from(cuerpo, "latin1"));
    return objetos.length;
  };
  // 1 catálogo, 2 páginas, 3 Helvetica, 4 Helvetica-Bold.
  agregarObjeto("<< /Type /Catalog /Pages 2 0 R >>");
  agregarObjeto(""); // se completa cuando existan las páginas
  agregarObjeto("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  agregarObjeto("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");

  const idsPaginas: number[] = [];
  for (const contenido of paginas) {
    const stream = Buffer.from(contenido, "latin1");
    const idContenido = agregarObjeto(
      Buffer.concat([
        Buffer.from(`<< /Length ${stream.length} >>\nstream\n`, "latin1"),
        stream,
        Buffer.from("\nendstream", "latin1"),
      ])
    );
    const idPagina = agregarObjeto(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ANCHO_PAGINA} ${ALTO_PAGINA}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${idContenido} 0 R >>`
    );
    idsPaginas.push(idPagina);
  }
  objetos[1] = Buffer.from(
    `<< /Type /Pages /Kids [${idsPaginas.map((id) => `${id} 0 R`).join(" ")}] /Count ${idsPaginas.length} >>`,
    "latin1"
  );

  const partes: Buffer[] = [
    Buffer.from("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n", "latin1"),
  ];
  const offsets: number[] = [0];
  let offset = partes[0]!.length;
  objetos.forEach((cuerpo, i) => {
    offsets.push(offset);
    const bloque = Buffer.concat([
      Buffer.from(`${i + 1} 0 obj\n`, "latin1"),
      cuerpo,
      Buffer.from("\nendobj\n", "latin1"),
    ]);
    partes.push(bloque);
    offset += bloque.length;
  });
  const inicioXref = offset;
  const xref = [
    `xref`,
    `0 ${objetos.length + 1}`,
    "0000000000 65535 f ",
    ...offsets.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n `),
    `trailer`,
    `<< /Size ${objetos.length + 1} /Root 1 0 R >>`,
    `startxref`,
    String(inicioXref),
    `%%EOF`,
    "",
  ].join("\n");
  partes.push(Buffer.from(xref, "latin1"));
  return Buffer.concat(partes);
}

export function renderizarPdfCopia(datos: DatosCopia): Buffer {
  return crearPdf(datos);
}
