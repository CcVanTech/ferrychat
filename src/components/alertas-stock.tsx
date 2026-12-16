"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

/** «N alertas de stock» de la barra: lo anuncia la pantalla de Inventario. */
export function AlertasStock() {
  const enInventario = usePathname().startsWith("/inventory");
  const [n, setN] = useState(0);
  useEffect(() => {
    const alAvisar = (e: Event) => setN((e as CustomEvent<number>).detail);
    window.addEventListener("ferrychat:stock", alAvisar);
    return () => window.removeEventListener("ferrychat:stock", alAvisar);
  }, []);
  if (!enInventario || n === 0) return null;
  return (
    <span className="h-8 shrink-0 rounded-full border border-warning-soft bg-warning-tint px-3 text-xs font-semibold leading-8 text-warning-text">
      {n === 1 ? "1 alerta de stock" : `${n} alertas de stock`}
    </span>
  );
}
