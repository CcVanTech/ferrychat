"use client";

import { buscarContactos } from "@/lib/datos-contacto";
import { useEffect, useId, useState } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatPhone } from "@/lib/utils";
import { formatMoneyCents, parseMoneyToCents } from "@/lib/money";
import type { ContactDto, StageDto } from "@/lib/types";
import { ContactAvatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { DialogoModal } from "@/components/ui/dialogo-modal";

/**
 * «Nuevo trato» desde el Pipeline: elegir un contacto existente (buscador),
 * la etapa inicial y un monto opcional. Un contacto que ya tiene trato sale
 * deshabilitado en la búsqueda (un trato por contacto, `lead_contact_uq`), y
 * el servidor lo respalda con un 409 por si el tablero quedó desfasado.
 *
 * Datos inválidos → error dentro del diálogo y NO se crea nada: el trato solo
 * nace cuando el POST responde 201.
 */
export function NuevoTratoDialog({
  stages,
  currency,
  onCerrar,
  onCreado,
}: {
  stages: StageDto[];
  currency: string;
  onCerrar: () => void;
  onCreado: () => void;
}) {
  const idTitulo = useId();
  const etapasAbiertas = stages.filter((s) => s.kind === "open");

  const [texto, setTexto] = useState("");
  const [resultados, setResultados] = useState<ContactDto[] | null>(null);
  const [errorBusqueda, setErrorBusqueda] = useState(false);
  const [contacto, setContacto] = useState<ContactDto | null>(null);
  const [stageId, setStageId] = useState(etapasAbiertas[0]?.id ?? "");
  const [monto, setMonto] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Búsqueda con espera corta; una respuesta vieja nunca pisa a una más nueva.
  useEffect(() => {
    let vigente = true;
    setErrorBusqueda(false);
    const t = setTimeout(async () => {
      const q = texto.trim();
      const res = await buscarContactos(new URLSearchParams(q ? { q } : {})).catch(
        () => null
      );
      if (!vigente) return;
      if (!res?.ok) {
        setErrorBusqueda(true);
        setResultados(null);
        return;
      }
      const data = (await res.json()) as { contacts: ContactDto[] };
      setResultados(data.contacts.slice(0, 30));
    }, texto ? 250 : 0);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [texto]);

  const parsedMonto = monto.trim() ? parseMoneyToCents(monto) : null;
  const montoInvalido = monto.trim().length > 0 && (parsedMonto === null || parsedMonto < 0);

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    if (!contacto || !stageId || montoInvalido || guardando) return;
    setGuardando(true);
    setError(null);
    const res = await fetch("/api/pipeline/leads", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ contactId: contacto.id, stageId, amountCents: parsedMonto }),
    }).catch(() => null);
    setGuardando(false);
    if (!res) {
      setError("No se pudo crear el trato. Revisa tu conexión e intenta de nuevo.");
      return;
    }
    const data = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    if (!res.ok) {
      setError(data?.error?.message ?? "No se pudo crear el trato.");
      return;
    }
    onCreado();
  }

  return (
    <DialogoModal
      etiquetadoPor={idTitulo}
      onCerrar={onCerrar}
      focoInicial="#nuevo-trato-buscar"
      className="w-full max-w-md"
    >
      <form onSubmit={crear} className="flex flex-col">
        <header className="flex items-center justify-between gap-2 border-b px-4 py-3">
          <h3 id={idTitulo} className="text-base font-semibold">Nuevo trato</h3>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={onCerrar}
            className="grid h-9 w-9 place-items-center rounded-full text-text-3 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </header>

        <div className="space-y-4 px-4 py-4">
          <div>
            <label htmlFor="nuevo-trato-buscar" className="block text-xs font-semibold text-text-2">
              Contacto
            </label>
            <div className="relative mt-1">
              <Search
                className="pointer-events-none absolute left-2.5 top-3 h-4 w-4 text-muted-foreground"
                aria-hidden
              />
              <Input
                id="nuevo-trato-buscar"
                role="searchbox"
                aria-label="Buscar contacto"
                placeholder="Buscar por nombre o teléfono…"
                value={texto}
                autoComplete="off"
                onChange={(e) => setTexto(e.target.value)}
                className="pl-8"
              />
            </div>

            {contacto ? (
              <div className="mt-2 flex items-center gap-2 rounded-md border bg-subtle px-2 py-1.5">
                <ContactAvatar name={contacto.name} seed={contacto.id} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm">{contacto.name}</span>
                <button
                  type="button"
                  aria-label="Quitar contacto"
                  onClick={() => setContacto(null)}
                  className="rounded p-1 text-text-3 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </div>
            ) : (
              <div className="mt-2 max-h-48 overflow-y-auto overscroll-contain rounded-md border">
                {errorBusqueda && (
                  <p role="alert" className="px-3 py-3 text-sm text-danger-text">
                    No se pudo buscar. Revisa tu conexión e intenta de nuevo.
                  </p>
                )}
                {!errorBusqueda && resultados === null && (
                  <p className="px-3 py-3 text-sm text-text-3">Escribe para buscar contactos.</p>
                )}
                {resultados !== null && resultados.length === 0 && (
                  <p className="px-3 py-3 text-sm text-text-2">
                    {texto.trim() ? `Nadie coincide con «${texto.trim()}».` : "Aún no hay contactos."}
                  </p>
                )}
                {resultados !== null && resultados.length > 0 && (
                  <ul aria-label="Contactos" className="p-1">
                    {resultados.map((c) => {
                      const conTrato = c.stageName !== null;
                      return (
                        <li key={c.id}>
                          <button
                            type="button"
                            disabled={conTrato}
                            onClick={() => setContacto(c)}
                            className={cn(
                              "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
                            )}
                          >
                            <ContactAvatar name={c.name} seed={c.id} size="sm" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm">{c.name}</span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {conTrato
                                  ? `Ya en ${c.stageName}`
                                  : c.phone
                                    ? formatPhone(c.phone)
                                    : "Sin teléfono"}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="nuevo-trato-etapa" className="block text-xs font-semibold text-text-2">
              Etapa inicial
            </label>
            {etapasAbiertas.length === 0 ? (
              <p className="mt-1 text-xs text-warning-text">
                No hay etapas abiertas donde colocar el trato.
              </p>
            ) : (
              <Select
                id="nuevo-trato-etapa"
                className="mt-1"
                value={stageId}
                onChange={(e) => setStageId(e.target.value)}
              >
                {etapasAbiertas.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            )}
          </div>

          <div>
            <label htmlFor="nuevo-trato-monto" className="block text-xs font-semibold text-text-2">
              Monto (opcional, {currency})
            </label>
            <Input
              id="nuevo-trato-monto"
              inputMode="decimal"
              className="mt-1"
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              placeholder="12,500.00"
            />
            {montoInvalido ? (
              <p role="alert" className="mt-1 text-xs text-danger-text">
                Escribe un monto válido, como 12500 o 12,500.00.
              </p>
            ) : (
              parsedMonto !== null && (
                <p className="mt-1 text-xs text-text-3">
                  Se guardará como {formatMoneyCents(parsedMonto, currency)}
                </p>
              )
            )}
          </div>

          {error && (
            <p role="alert" className="text-sm text-danger-text">
              {error}
            </p>
          )}
        </div>

        <footer className="flex justify-end gap-2 border-t px-4 py-3">
          <Button type="button" variant="ghost" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button
            type="submit"
            disabled={
              !contacto || !stageId || montoInvalido || guardando || etapasAbiertas.length === 0
            }
          >
            {guardando ? "Creando…" : "Crear trato"}
          </Button>
        </footer>
      </form>
    </DialogoModal>
  );
}
