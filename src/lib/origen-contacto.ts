import type { Channel } from "@/lib/channels";

/**
 * 087 — De dónde llegó el cliente (`contact.origin`).
 *
 * // PROVISIONAL PROV-04: lista cerrada Instagram, Facebook, TikTok, WhatsApp y
 * // Otro, prellenada con el canal (y con la red del anuncio si lo hay). Se
 * // revisa si Christian cambia la decisión del #14.
 *
 * Es distinto de la «fuente del prospecto» (`contact.source`, spec 018): esa es
 * cómo lo conoció el negocio (anuncio, referido…); esta, la red de donde viene.
 */
export const ORIGENES_CONTACTO = ["instagram", "facebook", "tiktok", "whatsapp", "otro"] as const;
export type OrigenContacto = (typeof ORIGENES_CONTACTO)[number];

export const ETIQUETA_ORIGEN: Record<OrigenContacto, string> = {
  instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", whatsapp: "WhatsApp", otro: "Otro",
};

export const esOrigenContacto = (v: unknown): v is OrigenContacto =>
  typeof v === "string" && (ORIGENES_CONTACTO as readonly string[]).includes(v);

/** El canal por el que escribe → su origen (Messenger es de Facebook). */
const ORIGEN_DE_CANAL: Record<Channel, OrigenContacto> = {
  whatsapp: "whatsapp", instagram: "instagram", messenger: "facebook", tiktok: "tiktok",
};

/** La red del anuncio según la URL de su publicación; null si no se reconoce. */
export function origenDeUrlDeAnuncio(url: string | null | undefined): OrigenContacto | null {
  if (!url) return null;
  let host: string;
  try { host = new URL(url).hostname.toLowerCase(); } catch { return null; }
  const es = (dominio: string) => host === dominio || host.endsWith(`.${dominio}`);
  if (es("instagram.com")) return "instagram";
  if (es("facebook.com") || es("fb.com") || es("fb.me")) return "facebook";
  return null;
}

/**
 * Origen con el que nace un contacto: la red del anuncio de Meta/Instagram si
 * llegó por uno y se reconoce; si no, el del canal por el que escribió.
 */
export function origenPrellenado(entrada: { canal: Channel; anuncioUrl?: string | null }): OrigenContacto {
  return origenDeUrlDeAnuncio(entrada.anuncioUrl) ?? ORIGEN_DE_CANAL[entrada.canal];
}
