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
