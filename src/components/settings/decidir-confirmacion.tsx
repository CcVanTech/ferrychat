"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

const ACCION = "/api/oauth/confirmar";

/** 137 — Los botones de la pantalla de confirmación; aprobar pasa por `ConfirmDialog`. */
export function DecidirConfirmacion({ id, version, titulo, destructivo }: {
  id: string;
  version: string;
  titulo: string;
  destructivo: boolean;
}) {
  const aprobar = useRef<HTMLFormElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [enviando, setEnviando] = useState(false);

  // Un solo contenedor: el margen del padre no debe correr el velo del diálogo.
  return (
    <div>
      <div className="flex gap-2">
        <Button type="button" className="flex-1" onClick={() => setAbierto(true)}>
          Aprobar
        </Button>
        <form method="post" action={ACCION}>
          <input type="hidden" name="id" value={id} />
          <Button type="submit" name="decision" value="rechazar" variant="outline">
            Rechazar
          </Button>
        </form>
      </div>
      <form ref={aprobar} method="post" action={ACCION} className="hidden">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="version" value={version} />
        <input type="hidden" name="decision" value="aprobar" />
      </form>
      {abierto && (
        <ConfirmDialog
          titulo={titulo}
          etiquetaConfirmar="Aprobar"
          etiquetaOcupado="Aprobando…"
          destructivo={destructivo}
          ocupado={enviando}
          onCancelar={() => setAbierto(false)}
          onConfirmar={() => {
            setEnviando(true);
            aprobar.current?.submit();
          }}
        >
          Se podrá ejecutar una sola vez, cuando la app repita la petición.
        </ConfirmDialog>
      )}
    </div>
  );
}
