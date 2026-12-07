import {
  Apple, BedDouble, BrickWall, Boxes, Briefcase, Cable, Car, Coffee, Compass, Drill, Droplets,
  HardHat, Hammer, Lightbulb, Luggage, Map as MapIcon, Mountain, Nut, Package, PaintBucket,
  Paintbrush, Plane, PlugZap, Ruler, ShieldCheck, Ship, ShoppingBag, ShoppingCart, Star, Sun,
  Tag, Ticket, TreePalm, Utensils, Wheat, Wrench,
  type LucideIcon,
} from "lucide-react";
import { z } from "zod";

/**
 * 081 — Lista cerrada de íconos de categoría. La base guarda la CLAVE propia
 * (estable), nunca el nombre del export de lucide. Reglas: una clave no se
 * renombra ni se reutiliza; se pueden añadir; quitar una la vuelve «sin ícono».
 */
const ICONOS = {
  // Ferretería y construcción
  "hammer": Hammer,
  "wrench": Wrench,
  "drill": Drill,
  "plug-zap": PlugZap,
  "lightbulb": Lightbulb,
  "paint-bucket": PaintBucket,
  "paintbrush": Paintbrush,
  "brick-wall": BrickWall,
  "hard-hat": HardHat,
  "cable": Cable,
  "nut": Nut,
  "ruler": Ruler,
  "droplets": Droplets,
  // Comercio y alimentos
  "shopping-bag": ShoppingBag,
  "shopping-cart": ShoppingCart,
  "tag": Tag,
  "apple": Apple,
  "wheat": Wheat,
  "utensils": Utensils,
  "coffee": Coffee,
  // Servicios y viajes
  "plane": Plane,
  "map": MapIcon,
  "bed-double": BedDouble,
  "shield-check": ShieldCheck,
  "car": Car,
  "ticket": Ticket,
  "compass": Compass,
  "sun": Sun,
  "mountain": Mountain,
  "luggage": Luggage,
  "tree-palm": TreePalm,
  "ship": Ship,
  // Neutros
  "package": Package,
  "boxes": Boxes,
  "star": Star,
  "briefcase": Briefcase,
} as const satisfies Record<string, LucideIcon>;

export type ClaveIcono = keyof typeof ICONOS;

export const CLAVES_ICONO = Object.keys(ICONOS) as [ClaveIcono, ...ClaveIcono[]];

/** Para `z.enum` en POST/PATCH de categorías. */
export const claveIconoSchema = z.enum(CLAVES_ICONO);

/** Componente de la clave, o `null` si es NULL o desconocida (nunca lanza). */
export function iconoDeCategoria(clave: string | null | undefined): LucideIcon | null {
  if (!clave || !Object.prototype.hasOwnProperty.call(ICONOS, clave)) return null;
  return ICONOS[clave as ClaveIcono];
}

export function esClaveIcono(valor: unknown): valor is ClaveIcono {
  return typeof valor === "string" && Object.prototype.hasOwnProperty.call(ICONOS, valor);
}

/** 081 — Nombre legible en español de cada clave (para `aria-label` del selector). */
export const ETIQUETAS_ICONO: Record<ClaveIcono, string> = {
  "hammer": "Martillo",
  "wrench": "Llave",
  "drill": "Taladro",
  "plug-zap": "Electricidad",
  "lightbulb": "Foco",
  "paint-bucket": "Cubeta de pintura",
  "paintbrush": "Brocha",
  "brick-wall": "Muro de ladrillos",
  "hard-hat": "Casco de obra",
  "cable": "Cable",
  "nut": "Tuerca",
  "ruler": "Regla",
  "droplets": "Gotas de agua",
  "shopping-bag": "Bolsa de compras",
  "shopping-cart": "Carrito de compras",
  "tag": "Etiqueta",
  "apple": "Manzana",
  "wheat": "Trigo",
  "utensils": "Cubiertos",
  "coffee": "Café",
  "plane": "Avión",
  "map": "Mapa",
  "bed-double": "Cama de hotel",
  "shield-check": "Escudo de seguro",
  "car": "Auto",
  "ticket": "Boleto",
  "compass": "Brújula",
  "sun": "Sol",
  "mountain": "Montaña",
  "luggage": "Equipaje",
  "tree-palm": "Palmera",
  "ship": "Barco",
  "package": "Paquete",
  "boxes": "Cajas",
  "star": "Estrella",
  "briefcase": "Maletín",
};

/** 081 — Las claves agrupadas por rubro, en el orden en que las muestra el selector. */
export const GRUPOS_ICONO: ReadonlyArray<{ titulo: string; claves: readonly ClaveIcono[] }> = [
  {
    titulo: "Ferretería y construcción",
    claves: ["hammer", "wrench", "drill", "plug-zap", "lightbulb", "paint-bucket", "paintbrush", "brick-wall", "hard-hat", "cable", "nut", "ruler", "droplets"],
  },
  {
    titulo: "Comercio y alimentos",
    claves: ["shopping-bag", "shopping-cart", "tag", "apple", "wheat", "utensils", "coffee"],
  },
  {
    titulo: "Servicios y viajes",
    claves: ["plane", "map", "bed-double", "shield-check", "car", "ticket", "compass", "sun", "mountain", "luggage", "tree-palm", "ship"],
  },
  {
    titulo: "Neutros",
    claves: ["package", "boxes", "star", "briefcase"],
  },
];
