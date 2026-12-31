"use client";

import { useState } from "react";
import {
  COLUMNAS_CONTACTOS,
  plantillaContactos,
  PROBLEM_LABELS,
  type ImportAviso,
  readImportFile,
  type ImportProblem,
  type ImportRow,
} from "@/lib/contact-import";
import { formatPhone } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { PasoPlantilla } from "@/components/ui/paso-plantilla";
import { SelectorArchivo } from "@/components/ui/selector-archivo";
import { AVISO_ANSI, leerArchivoCsv } from "@/lib/csv-archivo";

type Preview = {
  valid: ImportRow[]; problems: ImportProblem[]; avisos: ImportAviso[]; total: number; ansi: boolean; conCedula: boolean;
};
type Result = {
  created: number; existing: number; paused: number; updated: number;
  cedulasRepetidas?: number; skipped: ImportProblem[];
};

/**
 * Importar una lista que ya existe en otro lado (clientes, miembros de una
 * comunidad, un export de contactos). El archivo se lee en el navegador para
 * enseñar qué va a entrar ANTES de escribir nada: un CSV mal armado se
 * descubre en la vista previa, no con doscientos contactos basura creados.
 */
export function ImportContactsDialog({
  onClose,
  onImported,
  agenteIa = false,
  puedeEditar = false,
}: {
  /** 133 — `contactos.editar`: cédula y actualizar existentes. */
  puedeEditar?: boolean;
  onClose: () => void;
  onImported: () => void;
  /** 2.2 — Solo con el módulo de agente de IA activado se ofrece la pausa de IA. */
  agenteIa?: boolean;
}) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [errorArchivo, setErrorArchivo] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [aiPaused, setAiPaused] = useState(false);
  const [actualizar, setActualizar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  function reiniciar(elegido: File | null, motivo: string | null) {
    setArchivo(elegido);
    setErrorArchivo(motivo);
    setError(null);
    setPreview(null);
  }

  async function leer(file: File) {
    reiniciar(file, null);
    setLeyendo(true);
    const leido = await leerArchivoCsv(file);
    setLeyendo(false);
    if (!leido.ok) return setErrorArchivo(leido.error);
    const read = readImportFile(leido.texto);
    if (!read.ok) return setErrorArchivo(read.error);
    const { ok: _, valid, avisos, ...resto } = read;
    setPreview({
      ...resto,
      ansi: leido.codificacion === "windows-1252",
      valid: puedeEditar ? valid : valid.map(({ cedula: __, ...r }) => r),
      avisos: puedeEditar ? avisos : avisos.filter((a) => !a.texto.includes("cédula")),
    });
  }

  async function importar() {
    if (!preview) return;
    setSaving(true);
    setError(null);
    const res = await fetch("/api/contacts/import", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contacts: preview.valid, aiPaused: agenteIa ? aiPaused : false,
        actualizar: puedeEditar && actualizar,
      }),
    }).catch(() => null);
    setSaving(false);
    const data = (await res?.json().catch(() => null)) as
      | (Result & { error?: { message?: string } })
      | null;
    if (!res?.ok || !data) {
      setError(data?.error?.message ?? "No se pudo importar. Revisa tu conexión.");
      return;
    }
    setResult(data);
    onImported();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-overlay p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Importar contactos"
        className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-lg border bg-card p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="mb-1 font-semibold">Importar contactos</h3>
        <p className="mb-4 text-xs text-text-3">A quien ya exista no se le duplica, y no se le cambia nada salvo que lo pidas.</p>

        {result ? (
          <div className="space-y-1 rounded-md border border-success-soft bg-success-tint px-3 py-2.5 text-[13px] text-success-text">
            <p>
              <strong>{result.created}</strong>{" "}
              {result.created === 1 ? "contacto nuevo" : "contactos nuevos"}
              {result.existing > 0 && (
                <>
                  {" "}
                  · <strong>{result.existing}</strong> ya{" "}
                  {result.existing === 1 ? "existía" : "existían"}
                </>
              )}
              .
            </p>
            {result.updated > 0 && (
              <p><strong>{result.updated}</strong> {result.updated === 1 ? "actualizado" : "actualizados"}.</p>
            )}
            {!!result.cedulasRepetidas && (
              <p className="text-warning-text">
                Cédulas que están en más de un contacto: <strong>{result.cedulasRepetidas}</strong>.
              </p>
            )}
            {result.skipped.length > 0 && (
              <ul className="max-h-32 overflow-y-auto text-xs text-warning-text">
                {result.skipped.map((p, i) => (
                  <li key={i}>{p.name || `Renglón ${p.line}`}: {PROBLEM_LABELS[p.reason]}</li>
                ))}
              </ul>
            )}
            {result.paused > 0 && (
              <p>
                El agente quedó apagado para <strong>{result.paused}</strong>.
              </p>
            )}
          </div>
        ) : (
          <>
            <PasoPlantilla csv={plantillaContactos()} nombre="plantilla-contactos.csv" columnas={COLUMNAS_CONTACTOS} />
            <h4 className="mb-2 text-sm font-semibold">2. Súbela y revisa antes de importar</h4>
            <SelectorArchivo
              nombreAccesible="Archivo CSV de contactos"
              archivo={archivo}
              error={errorArchivo}
              leyendo={leyendo}
              deshabilitado={saving}
              onArchivo={(f) => void leer(f)}
              onRechazo={(motivo) => reiniciar(null, motivo)}
            />

            {preview && (
              <div className="mt-4 space-y-3">
                <p className="text-sm">
                  <strong>{preview.valid.length}</strong> de {preview.total}{" "}
                  renglones de <span className="break-all text-text-3">{archivo?.name}</span>{" "}
                  se pueden importar.
                </p>

                {preview.ansi && (
                  <p className="rounded-md border border-warning-soft bg-warning-tint px-3 py-2 text-xs text-warning-text">
                    {AVISO_ANSI}
                  </p>
                )}

                {preview.valid.length > 0 && (
                  <ul className="rounded-md border text-xs">
                    {preview.valid.slice(0, 5).map((r) => (
                      <li
                        key={r.id ?? r.phone}
                        className="flex justify-between gap-3 border-b px-3 py-1.5 last:border-b-0"
                      >
                        <span className="min-w-0">
                          <span className="block truncate">{r.name}</span>
                          {(r.cedula || r.email || r.city) && (
                            <span className="block truncate text-text-3">
                              {[r.cedula, r.email, r.city].filter(Boolean).join(" · ")}
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 text-text-3">
                          {r.phone ? formatPhone(r.phone) : "Sin teléfono"}
                        </span>
                      </li>
                    ))}
                    {preview.valid.length > 5 && (
                      <li className="px-3 py-1.5 text-text-3">
                        … y {preview.valid.length - 5} más
                      </li>
                    )}
                  </ul>
                )}

                {preview.problems.length > 0 && (
                  <details className="rounded-md border border-warning-soft bg-warning-tint px-3 py-2 text-xs text-warning-text">
                    <summary className="cursor-pointer">
                      {preview.problems.length}{" "}
                      {preview.problems.length === 1
                        ? "renglón se queda fuera"
                        : "renglones se quedan fuera"}
                    </summary>
                    <ul className="mt-2 max-h-32 space-y-0.5 overflow-y-auto">
                      {preview.problems.map((p) => (
                        <li key={p.line}>
                          Renglón {p.line}
                          {p.name ? ` (${p.name})` : ""}: {PROBLEM_LABELS[p.reason]}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}

                {!puedeEditar && preview.conCedula && (
                  <p className="rounded-md border border-warning-soft bg-warning-tint px-3 py-2 text-xs text-warning-text">
                    La columna de cédula se ignora: tu perfil no puede editar contactos.
                  </p>
                )}

                {preview.avisos.length > 0 && (
                  <details className="rounded-md border border-warning-soft bg-warning-tint px-3 py-2 text-xs text-warning-text">
                    <summary className="cursor-pointer">
                      {preview.avisos.length} {preview.avisos.length === 1 ? "aviso sobre un dato" : "avisos sobre datos"}
                    </summary>
                    <ul className="mt-2 max-h-32 space-y-0.5 overflow-y-auto">
                      {preview.avisos.map((a, i) => (
                        <li key={i}>Renglón {a.line}{a.name ? ` (${a.name})` : ""}: {a.texto}</li>
                      ))}
                    </ul>
                  </details>
                )}

                {puedeEditar && (
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={actualizar}
                      onChange={(e) => setActualizar(e.target.checked)}
                      className="mt-0.5 accent-primary"
                    />
                    <span>
                      Actualizar también los contactos que ya existen
                      <span className="block text-[11px] text-text-3">
                        Cada celda con dato reemplaza el actual; una celda vacía no borra nada. El teléfono no se cambia.
                      </span>
                    </span>
                  </label>
                )}

                {agenteIa && (
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={aiPaused}
                      onChange={(e) => setAiPaused(e.target.checked)}
                      className="mt-0.5 accent-primary"
                    />
                    <span>
                      El agente no les responde
                      <span className="block text-[11px] text-text-3">
                        Para clientes o miembros que quieres atender tú. Sus
                        mensajes llegan a la Bandeja sin que el agente conteste.
                        Aplica también a los que ya existían.
                      </span>
                    </span>
                  </label>
                )}
              </div>
            )}
          </>
        )}

        {error && <p className="mt-3 text-xs text-danger-text">{error}</p>}

        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {result ? "Cerrar" : "Cancelar"}
          </Button>
          {!result && (
            <Button
              disabled={!preview || preview.valid.length === 0 || saving}
              onClick={() => void importar()}
            >
              {saving
                ? "Importando…"
                : preview && preview.valid.length > 0
                  ? `Importar ${preview.valid.length}`
                  : "Importar"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
