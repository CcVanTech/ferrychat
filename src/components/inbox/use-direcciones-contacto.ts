"use client";

import { useCallback, useEffect, useState } from "react";
import type { DireccionGuardada, NuevaDireccion } from "@/lib/pedidos-entrega";

/**
 * 087 — Direcciones guardadas de un cliente (`/api/contacts/[id]/addresses`).
 * `lista` es null mientras carga o si no se pudo leer. `crear` guarda una
 * dirección nueva y la suma a la lista; devuelve null si el servidor la rechaza.
 */
export function useDireccionesContacto(contactId: string | null, activo = true) {
  const [lista, setLista] = useState<DireccionGuardada[] | null>(null);

  useEffect(() => {
    if (!contactId || !activo) return;
    let vivo = true;
    void fetch(`/api/contacts/${encodeURIComponent(contactId)}/addresses`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() as Promise<{ addresses: DireccionGuardada[] }> : null))
      .catch(() => null)
      .then((data) => { if (vivo) setLista(data?.addresses ?? null); });
    return () => { vivo = false; };
  }, [contactId, activo]);

  const crear = useCallback(async (n: NuevaDireccion): Promise<DireccionGuardada | null> => {
    if (!contactId) return null;
    const r = await fetch(`/api/contacts/${encodeURIComponent(contactId)}/addresses`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ label: n.label, street: n.street, city: n.city, sector: n.sector, reference: n.reference }),
    }).catch(() => null);
    if (!r?.ok) return null;
    const { address } = await r.json() as { address: DireccionGuardada };
    // 201 si se creó; 200 si ya existía una igual (alta idempotente): no se duplica en la lista.
    setLista((prev) => (prev?.some((d) => d.id === address.id) ? prev : [...(prev ?? []), address]));
    return address;
  }, [contactId]);

  return { lista, crear };
}
