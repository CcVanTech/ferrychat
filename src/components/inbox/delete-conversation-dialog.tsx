"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

/**
 * 026 — Confirmación de borrado SOLO de la conversación. Es irreversible, así
 * que dice con todas sus letras qué se va y qué se queda.
 *
 * 118 (opción A): eliminar los datos personales del contacto ya no se ofrece
 * aquí; esa intención va al diálogo real de Privacidad desde el menú de la
 * ficha y jamás se degrada a borrar solo el chat.
 */
export function DeleteConversationDialog({
  contactName,
  agenteIa = true,
  onCancel,
  onConfirm,
}: {
  contactName: string;
  /** 2.2 — Sin módulo de agente activado no se habla de lo que recuerda un agente. */
  agenteIa?: boolean;
  onCancel: () => void;
  /** Devuelve el mensaje de error, o null si se eliminó. */
  onConfirm: () => Promise<string | null>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Escape cancela, como en cualquier diálogo. Enter NO confirma: borrar para
  // siempre no puede salir de una tecla suelta.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);

  async function confirm() {
    setBusy(true);
    setError(null);
    const problema = await onConfirm();
    // Si salió bien, quien abrió el diálogo ya lo cerró: no hay estado que tocar.
    if (problema) {
      setError(problema);
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4"
      onClick={busy ? undefined : onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Eliminar conversación"
        className="w-full max-w-md rounded-lg border bg-card p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="mb-1 font-semibold">¿Eliminar esta conversación?</h3>
        <p className="mb-3 text-[13px] leading-relaxed text-text-2">
          {agenteIa ? (
            <>
              Se borran solo los mensajes con {contactName}, sus adjuntos, la ficha
              y lo que el agente recuerda de esta conversación. Si vuelve a escribir,
              el agente empieza de cero.
            </>
          ) : (
            <>
              Se borran solo los mensajes con {contactName}, sus adjuntos y la ficha.
              Si vuelve a escribir, la conversación empieza de cero.
            </>
          )}
        </p>
        <p className="rounded-md border bg-subtle p-3 text-xs leading-snug text-text-2">
          El contacto, su lead, sus etapas y su consentimiento se conservan. Para
          eliminar o revisar sus datos personales usa «Eliminar datos personales» en
          el menú ⋮ de la ficha.
        </p>

        <p className="mt-3 text-xs font-medium text-danger-text">No se puede deshacer.</p>

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-md border border-danger-soft bg-danger-tint p-2.5 text-xs text-danger-text"
          >
            {error}
          </p>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" disabled={busy} onClick={onCancel}>
            Cancelar
          </Button>
          <Button variant="destructive" disabled={busy} onClick={() => void confirm()}>
            {busy ? "Eliminando…" : "Eliminar conversación"}
          </Button>
        </div>
      </div>
    </div>
  );
}
