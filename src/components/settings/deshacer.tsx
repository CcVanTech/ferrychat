"use client";

import { useState } from "react";
import { AvisoDeshacer } from "@/components/ui/aviso-deshacer";

/** 123 — Aviso «Deshacer» tras guardar; `vigente` falso lo retira (alguien cambió después). */
export function useDeshacer(ocupado: boolean) {
  const [aviso, setAviso] = useState<{ clave: number; texto: string; revertir: () => Promise<boolean> } | null>(null);
  return {
    ofrecer: (texto: string, revertir: () => Promise<boolean>) => setAviso({ clave: Date.now(), texto, revertir }),
    retirar: () => setAviso(null),
    nodo: (vigente = true) =>
      aviso && vigente ? (
        <AvisoDeshacer
          clave={String(aviso.clave)}
          mensaje={aviso.texto}
          ocupado={ocupado}
          onDeshacer={() => void aviso.revertir().then((ok) => { if (ok) setAviso(null); })}
          onCerrar={() => setAviso(null)}
          pausable
        />
      ) : null,
  };
}
