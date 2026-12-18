/** Dirección de entrega por campos. Puro: se guarda por partes y se escribe en una línea. */
export type CamposDireccion = {
  label: string;
  street: string;
  crossStreet?: string | null;
  houseNumber?: string | null;
  sector?: string | null;
  city: string;
  province?: string | null;
  reference?: string | null;
  isPrimary?: boolean;
};

export const ORIGENES = ["instagram", "facebook", "tiktok", "whatsapp", "otro"] as const;
export type Origen = (typeof ORIGENES)[number];
export const ETIQUETA_ORIGEN: Record<Origen, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  whatsapp: "WhatsApp",
  otro: "Otro",
};

/** "Av. A y Calle B, N34-12, La Primavera, Quito. Ref.: portón verde" */
export function componerDireccion(d: CamposDireccion): string {
  const limpio = (v: string | null | undefined) => (v ?? "").trim();
  const calle = [limpio(d.street), limpio(d.crossStreet)].filter(Boolean).join(" y ");
  const linea = [calle, limpio(d.houseNumber), limpio(d.sector), limpio(d.city), limpio(d.province)].filter(Boolean).join(", ");
  const ref = limpio(d.reference);
  return ref ? `${linea}. Ref.: ${ref}` : linea;
}
