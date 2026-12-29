import { conApariencia } from "./apariencia";
import type { Apariencia, DemoArticulo, DemoFamilia, DemoPromo } from "./tipos";

export const FAMILIAS_EC: DemoFamilia[] = [
  { name: "Construcción", icon: "brick-wall" },
  { name: "Cementos", madre: "Construcción", icon: "package" },
  { name: "Morteros", madre: "Construcción", icon: "package" },
  { name: "Acero y alambres", madre: "Construcción", icon: "cable" },
  { name: "Herramienta", icon: "hammer" },
  { name: "Eléctrica", madre: "Herramienta", icon: "drill" },
  { name: "Manual", madre: "Herramienta", icon: "wrench" },
  { name: "Insumos", madre: "Herramienta", icon: "ruler" },
  { name: "Pintura", icon: "paint-bucket" },
  { name: "Látex", madre: "Pintura", icon: "paint-bucket" },
  { name: "Impermeabilizantes", madre: "Pintura", icon: "droplets" },
  { name: "Barnices", madre: "Pintura", icon: "paintbrush" },
  { name: "Eléctrico", icon: "plug-zap" },
  { name: "Cables", madre: "Eléctrico", icon: "cable" },
  { name: "Accesorios", madre: "Eléctrico", icon: "lightbulb" },
  { name: "Fijación", icon: "nut" },
  { name: "Clavos y tornillos", madre: "Fijación", icon: "nut" },
  { name: "Plomería", icon: "droplets" },
  { name: "PVC y conexiones", madre: "Plomería", icon: "wrench" },
];

// Los 11 precios históricos ya son finales en los chats. En el modelo aditivo
// del CRM no se les recarga IVA: 0 explícito en nueve y sin tasa en dos.
const ARTICULOS_HISTORICOS_EC: DemoArticulo[] = [
  { sku: "TAL-BOS-20", name: "Taladro inalámbrico Bosch 20V", unit: "pieza", priceMinor: 8990, taxRateBps: 0, costMinor: 6200, stock: 6, minimumStock: 2, familia: "Eléctrica", descripcion: "Taladro a batería con cargador y juego de 5 brocas." },
  { sku: "CEM-50", name: "Cemento gris 50 kg", unit: "saco", priceMinor: 850, taxRateBps: 0, costMinor: 680, stock: 40, minimumStock: 10, familia: "Cementos", descripcion: "Cemento Portland para hormigón, cimientos y mampostería." },
  { sku: "MOR-50", name: "Mortero 50 kg", unit: "saco", priceMinor: 420, taxRateBps: 0, costMinor: 290, stock: 12, minimumStock: 8, familia: "Morteros", descripcion: "Mortero para ladrillo y bloque, listo para mezclar con agua.", reposicionEnDias: 3 },
  { sku: "ALA-REC", name: "Alambre recocido (rollo)", unit: "rollo", priceMinor: 550, taxRateBps: null, costMinor: 365, stock: 8, minimumStock: 2, familia: "Acero y alambres", descripcion: "Alambre calibre 18 para amarre de armaduras." },
  { sku: "CLAVO-3", name: "Clavo 3 pulgadas (kg)", unit: "kg", priceMinor: 140, taxRateBps: 0, costMinor: 85, stock: 4, minimumStock: 5, familia: "Clavos y tornillos", descripcion: "Clavo de acero para carpintería y estructuras ligeras.", reposicionEnDias: 2 },
  { sku: "BAR-MAR-1", name: "Barniz marino 1 L", unit: "litro", priceMinor: 950, taxRateBps: 0, costMinor: 635, stock: 12, minimumStock: 4, familia: "Barnices", descripcion: "Barniz brillante para madera expuesta a humedad y sol." },
  { sku: "LIJ-MAD", name: "Lija para madera", unit: "pieza", priceMinor: 120, taxRateBps: null, costMinor: 55, stock: 80, minimumStock: 20, familia: "Insumos", descripcion: "Pliego de grano medio para pulir madera antes de pintar." },
  { sku: "PIN-LAT-19", name: "Pintura látex blanca 19 L", unit: "caneca", priceMinor: 6200, taxRateBps: 0, costMinor: 3900, stock: 6, minimumStock: 2, familia: "Látex", descripcion: "Látex blanco mate de interior y exterior; rinde unos 90 m²." },
  { sku: "IMP-ACR-19", name: "Impermeabilizante acrílico 5 años 19 L", unit: "caneca", priceMinor: 8500, taxRateBps: 0, costMinor: 6200, stock: 5, minimumStock: 2, familia: "Impermeabilizantes", descripcion: "Recubrimiento elástico de 5 años; cubre unos 40 m² por caneca." },
  { sku: "CAB-12-100", name: "Cable #12 THHN (rollo 100 m)", unit: "rollo", priceMinor: 7800, taxRateBps: 0, costMinor: 5400, stock: 4, minimumStock: 1, familia: "Cables", descripcion: "Cable de cobre THHN Electrocables para instalaciones residenciales." },
  { sku: "CON-DOB", name: "Tomacorriente doble Legrand", unit: "pieza", priceMinor: 220, taxRateBps: 0, costMinor: 135, stock: 60, minimumStock: 15, familia: "Accesorios", descripcion: "Tomacorriente doble polarizado con placa blanca." },
];

const APARIENCIA: Record<string, Apariencia> = {
  "TAL-BOS-20": { categoria: "Herramienta", icon: "drill", bg: "warning" },
  "CEM-50": { categoria: "Construcción", icon: "brick-wall", fit: "contain", bg: "neutral" },
  "MOR-50": { categoria: "Construcción", icon: "package", fit: "contain", bg: "info" },
  "ALA-REC": { categoria: "Construcción", icon: "cable", bg: "#e5e7eb" },
  "CLAVO-3": { categoria: "Fijación", icon: "nut" },
  "BAR-MAR-1": { categoria: "Pintura", icon: "paintbrush", bg: "brand" },
  "LIJ-MAD": { categoria: "Herramienta", icon: "ruler", bg: "success" },
  "PIN-LAT-19": { categoria: "Pintura", icon: "paint-bucket", bg: "danger" },
  "IMP-ACR-19": { categoria: "Pintura", icon: "droplets", bg: "info" },
  "CAB-12-100": { categoria: "Eléctrico", icon: "cable", fit: "contain", bg: "#fde68a" },
  "CON-DOB": { categoria: "Eléctrico", icon: "plug-zap", bg: "warning" },
};

const NUEVOS: Array<Omit<DemoArticulo, "taxRateBps">> = [
  { sku: "TAL-DEW-20", name: "Taladro DeWalt 20V MAX", unit: "pieza", priceMinor: 22522, costMinor: 16500, stock: 4, minimumStock: 2, categoria: "Herramienta", familia: "Eléctrica", icon: "drill", descripcion: "Incluye batería y cargador en maletín." },
  { sku: "BRO-MIX-30", name: "Juego de brocas mixtas (30 piezas)", unit: "juego", priceMinor: 1696, costMinor: 1080, stock: 18, minimumStock: 4, categoria: "Herramienta", familia: "Insumos", icon: "drill", descripcion: "Brocas para madera, hormigón y metal en estuche." },
  { sku: "MAR-ST-16", name: "Martillo Stanley de uña 16 oz", unit: "pieza", priceMinor: 1090, costMinor: 700, stock: 12, minimumStock: 3, categoria: "Herramienta", familia: "Manual", icon: "hammer", descripcion: "Cabeza de acero forjado y mango con agarre de goma." },
  { sku: "FLEX-5", name: "Flexómetro 5 m", unit: "pieza", priceMinor: 495, costMinor: 280, stock: 16, minimumStock: 6, categoria: "Herramienta", familia: "Manual", icon: "ruler", descripcion: "Cinta métrica retráctil con seguro y clip." },
  { sku: "LLA-AJU-10", name: "Llave ajustable 10 pulgadas", unit: "pieza", priceMinor: 1240, costMinor: 780, stock: 2, minimumStock: 4, categoria: "Herramienta", familia: "Manual", icon: "wrench", descripcion: "Llave cromada con escala grabada en la mordaza.", reposicionEnDias: 4 },
  { sku: "DIS-COR-45", name: "Disco de corte 4½ pulgadas", unit: "pieza", priceMinor: 155, costMinor: 90, stock: 29, minimumStock: 15, categoria: "Herramienta", familia: "Insumos", icon: "nut", descripcion: "Disco delgado para acero al carbono." },
  { sku: "VAR-10-T", name: "Varilla corrugada 10 mm", unit: "tonelada", priceMinor: 75652, costMinor: 61000, stock: 3, minimumStock: 1, categoria: "Construcción", familia: "Acero y alambres", icon: "brick-wall", descripcion: "Lote de varilla de refuerzo para estructuras." },
  { sku: "PLA-GAL-26", name: "Plancha galvanizada calibre 26", unit: "plancha", priceMinor: 1470, costMinor: 1050, stock: 10, minimumStock: 3, categoria: "Construcción", familia: "Acero y alambres", icon: "brick-wall", descripcion: "Plancha lisa de 0,9 × 2,4 m para cubiertas y remates." },
  { sku: "CEM-BLA-25", name: "Cemento blanco 25 kg", unit: "saco", priceMinor: 1290, costMinor: 930, stock: 0, minimumStock: 4, categoria: "Construcción", familia: "Cementos", icon: "package", descripcion: "Para trabajos decorativos y acabados claros.", reposicionEnDias: 5 },
  { sku: "MAS-FIN-5", name: "Masilla fina 5 kg", unit: "balde", priceMinor: 540, costMinor: 330, stock: 24, minimumStock: 6, categoria: "Construcción", familia: "Morteros", icon: "package", descripcion: "Empaste fino para reparar y alisar paredes interiores." },
  { sku: "ROD-9", name: "Rodillo antigoteo 9 pulgadas", unit: "pieza", priceMinor: 380, costMinor: 190, stock: 22, minimumStock: 6, categoria: "Pintura", familia: "Pintura", icon: "paintbrush", descripcion: "Rodillo de microfibra para paredes lisas." },
  { sku: "PIN-SAT-1", name: "Pintura satinada arena 1 galón", unit: "galón", priceMinor: 2390, costMinor: 1500, stock: 9, minimumStock: 3, categoria: "Pintura", familia: "Látex", icon: "paint-bucket", descripcion: "Látex lavable de acabado satinado para interiores." },
  { sku: "SEL-HUM-1", name: "Sellador antihumedad 1 L", unit: "litro", priceMinor: 725, costMinor: 435, stock: 14, minimumStock: 5, categoria: "Pintura", familia: "Impermeabilizantes", icon: "droplets", descripcion: "Imprimación selladora para mampostería exterior." },
  { sku: "BRE-20", name: "Breaker unipolar 20 A", unit: "pieza", priceMinor: 550, costMinor: 310, stock: 15, minimumStock: 5, categoria: "Eléctrico", familia: "Accesorios", icon: "plug-zap", descripcion: "Protector termomagnético para tablero DIN." },
  { sku: "LED-9", name: "Foco LED 9 W luz neutra", unit: "pieza", priceMinor: 210, costMinor: 105, stock: 30, minimumStock: 10, categoria: "Eléctrico", familia: "Accesorios", icon: "lightbulb", descripcion: "Bombillo de rosca E27, 4000 K." },
  { sku: "CAB-14-M", name: "Cable #14 THHN por metro", unit: "metro", priceMinor: 55, costMinor: 32, stock: 120, minimumStock: 25, categoria: "Eléctrico", familia: "Cables", icon: "cable", descripcion: "Conductor de cobre rojo para circuitos de iluminación." },
  { sku: "TOR-MAD-100", name: "Tornillo para madera (caja 100)", unit: "caja", priceMinor: 450, costMinor: 260, stock: 11, minimumStock: 4, categoria: "Fijación", familia: "Clavos y tornillos", icon: "nut", descripcion: "Tornillos zincados de 1½ pulgadas con cabeza Phillips." },
  { sku: "PVC-12-3", name: "Tubo PVC presión ½ pulgada", unit: "tramo", priceMinor: 289, costMinor: 175, stock: 18, minimumStock: 8, categoria: "Plomería", familia: "PVC y conexiones", icon: "droplets", descripcion: "Tubo de 3 m para instalaciones de agua fría." },
  { sku: "COD-PVC-12", name: "Codo PVC 90° de ½ pulgada", unit: "pieza", priceMinor: 35, costMinor: 18, stock: 40, minimumStock: 12, categoria: "Plomería", familia: "PVC y conexiones", icon: "wrench", descripcion: "Conexión cementable para tubo a presión." },
];

export const INVENTARIO_EC: DemoArticulo[] = [
  ...conApariencia(ARTICULOS_HISTORICOS_EC, APARIENCIA),
  ...NUEVOS.map((articulo) => ({ ...articulo, taxRateBps: 1500 })),
];

export const PROMOS_EC: DemoPromo[] = [
  { code: "BIENVENIDA10", description: "10 % de bienvenida en todo el catálogo", network: "instagram", percentBps: 1000, desdeDias: -10, hastaDias: 20, maxUses: 50 },
  { code: "PINTURA15", description: "15 % en pintura para la obra", network: "facebook", percentBps: 1500, familia: "Pintura", desdeDias: -5, hastaDias: 8, maxUses: 20 },
  { code: "VACACIONES20", description: "20 % de la temporada pasada", network: "tiktok", percentBps: 2000, desdeDias: -30, hastaDias: -2, maxUses: 30 },
];
