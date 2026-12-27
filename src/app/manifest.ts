import type { MetadataRoute } from "next";
import { DEFAULT_BRANDING } from "@/lib/branding";
import { productName } from "@/lib/channels";
import { buildManifest } from "@/lib/pwa";
import { getBranding } from "@/server/branding";
import { descripcionDelProducto } from "@/server/agent/descripcion";
import { enabledChannels } from "@/server/channels/enabled";

export const dynamic = "force-dynamic";

/**
 * 048 — El manifest de la app instalable, con la marca de la organización
 * (`/manifest.webmanifest`). Público: el navegador lo pide sin sesión.
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const branding = await getBranding().catch(() => DEFAULT_BRANDING);
  const producto = productName([...enabledChannels()]);
  return buildManifest(branding, `${branding.name} — ${await descripcionDelProducto(producto)}`);
}
