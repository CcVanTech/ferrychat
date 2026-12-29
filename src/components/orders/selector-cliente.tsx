"use client";

import { buscarContactos } from "@/lib/datos-contacto";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Search, UserPlus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ContactDto } from "@/lib/types";
import { formatPhone } from "@/lib/utils";
import { altaManualLista } from "@/lib/contacto-manual";
import { ContactAvatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type ClienteElegido = { id: string; name: string };

/**
 * 080 — Paso previo de «Nuevo pedido» en Pedidos: elegir a quién se le vende.
 * Busca entre los contactos existentes (misma búsqueda que Contactos) o, si no
 * está, lo registra en línea con las reglas del alta manual (nombre y teléfono
 * con código de país). No crea conversación: el pedido nace sin chat.
 */
export function SelectorCliente({
  onElegir, onCancelar,
}: {
  onElegir: (c: ClienteElegido) => void;
  onCancelar: () => void;
}) {
  const [texto, setTexto] = useState("");
  const [resultados, setResultados] = useState<ContactDto[] | null>(null);
  const [errorBusqueda, setErrorBusqueda] = useState(false);
  const [registrando, setRegistrando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  useEffect(() => { entrada.current?.focus(); }, []);

  // Búsqueda con espera corta; una respuesta vieja nunca pisa a una más nueva.
  useEffect(() => {
    let vigente = true;
    setErrorBusqueda(false);
    const t = setTimeout(async () => {
      const q = texto.trim();
      const res = await buscarContactos(new URLSearchParams(q ? { q } : {})).catch(() => null);
      if (!vigente) return;
      if (!res?.ok) { setErrorBusqueda(true); setResultados(null); return; }
      const data = await res.json() as { contacts: ContactDto[] };
      setResultados(data.contacts.slice(0, 30));
    }, texto ? 250 : 0);
    return () => { vigente = false; clearTimeout(t); };
  }, [texto]);

  if (registrando) {
    return (
      <RegistroEnLinea
        nombreInicial={/\d/.test(texto) ? "" : texto.trim()}
        onElegir={onElegir}
        onVolver={() => setRegistrando(false)}
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b px-2 py-2">
        <button
          type="button" onClick={onCancelar} aria-label="Cerrar nuevo pedido"
          className="grid h-9 w-9 place-items-center rounded-full hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
        <h3 className="text-sm font-bold tracking-tight">Nuevo pedido</h3>
      </div>
      <div className="shrink-0 space-y-2 px-4 pt-4">
        <label htmlFor="cliente-buscar" className="block text-xs font-semibold text-text-2">¿Para quién es el pedido?</label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-3 h-4 w-4 text-muted-foreground" aria-hidden />
          <Input
            id="cliente-buscar" ref={entrada} role="searchbox" aria-label="Buscar cliente"
            placeholder="Buscar por nombre o teléfono…" value={texto}
            onChange={(e) => setTexto(e.target.value)} className="h-11 pl-8 pr-10"
          />
          {texto && (
            <button
              type="button" aria-label="Limpiar búsqueda de cliente"
              onClick={() => { setTexto(""); entrada.current?.focus(); }}
              className="absolute right-1 top-1 grid h-9 w-9 place-items-center rounded-full text-text-3 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {errorBusqueda && <p role="alert" className="px-2 py-3 text-sm text-danger-text">No se pudo buscar. Revisa tu conexión e intenta de nuevo.</p>}
        {!errorBusqueda && resultados === null && <p role="status" className="px-2 py-3 text-sm text-text-3">Buscando…</p>}
        {resultados !== null && resultados.length === 0 && (
          <p role="status" className="px-2 py-3 text-sm text-text-2">
            {texto.trim() ? `Nadie coincide con «${texto.trim()}».` : "Aún no hay contactos."}
          </p>
        )}
        {resultados !== null && resultados.length > 0 && (
          <ul aria-label="Contactos" className="space-y-0.5">
            {resultados.map((c) => (
              <li key={c.id}>
                <button
                  type="button" onClick={() => onElegir({ id: c.id, name: c.name })}
                  className={cn("flex min-h-12 w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
                >
                  <ContactAvatar name={c.name} seed={c.id} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{c.name}</span>
                    {c.phone && <span className="block truncate text-xs text-muted-foreground">{formatPhone(c.phone)}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="shrink-0 border-t px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        <Button type="button" variant="outline" className="h-11 w-full" onClick={() => setRegistrando(true)}>
          <UserPlus className="h-4 w-4" aria-hidden /> Registrar cliente nuevo
        </Button>
      </div>
    </div>
  );
}

/** Alta manual mínima: nombre y teléfono con código de país (las reglas de «Nuevo contacto»). */
function RegistroEnLinea({
  nombreInicial, onElegir, onVolver,
}: {
  nombreInicial: string;
  onElegir: (c: ClienteElegido) => void;
  onVolver: () => void;
}) {
  const [name, setName] = useState(nombreInicial);
  const [phone, setPhone] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicado, setDuplicado] = useState<ClienteElegido | null>(null);
  const primero = useRef<HTMLInputElement>(null);
  useEffect(() => { primero.current?.focus(); }, []);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!altaManualLista(name, phone) || guardando) return;
    setGuardando(true); setError(null); setDuplicado(null);
    const res = await fetch("/api/contacts", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: name.trim(), phone: phone.replace(/\D/g, ""), source: "otro" }),
    }).catch(() => null);
    setGuardando(false);
    if (!res) { setError("No se pudo guardar. Revisa tu conexión."); return; }
    const data = await res.json().catch(() => null) as { error?: { message?: string }; contact?: ClienteElegido } | null;
    if (res.status === 409 && data?.contact) { setDuplicado({ id: data.contact.id, name: data.contact.name }); return; }
    if (!res.ok || !data?.contact) { setError(data?.error?.message ?? "No se pudo guardar el contacto."); return; }
    onElegir({ id: data.contact.id, name: data.contact.name });
  }

  return (
    <form onSubmit={guardar} className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b px-2 py-2">
        <button
          type="button" onClick={onVolver} aria-label="Volver a buscar cliente"
          className="grid h-9 w-9 place-items-center rounded-full hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
        </button>
        <h3 className="text-sm font-bold tracking-tight">Registrar cliente</h3>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        <label className="block text-xs font-semibold text-text-2">
          Nombre
          <Input ref={primero} className="mt-1 h-11" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ferretería La Central" />
        </label>
        <label className="block text-xs font-semibold text-text-2">
          Teléfono con código de país
          <Input className="mt-1 h-11" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="52 555 000 1234" />
        </label>
        <p className="text-[11px] text-text-3">
          Incluye el código de país (593 para Ecuador; un número local como 0991234567 se completa solo): sin él, WhatsApp no lo reconoce como la misma persona que te escriba después.
        </p>
        {duplicado && (
          <div role="alert" className="rounded-md border border-warning-soft bg-warning-tint px-3 py-2.5 text-[13px] text-warning-text">
            Ese teléfono ya es de <strong>{duplicado.name}</strong>. No se creó un duplicado.
            <Button type="button" size="sm" variant="secondary" className="mt-2 block" onClick={() => onElegir(duplicado)}>
              Usar a {duplicado.name}
            </Button>
          </div>
        )}
        {error && <p role="alert" className="text-xs text-danger-text">{error}</p>}
      </div>
      <div className="shrink-0 border-t px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        <Button type="submit" className="h-11 w-full" disabled={!altaManualLista(name, phone) || guardando}>
          {guardando ? "Guardando…" : "Registrar y continuar"}
        </Button>
      </div>
    </form>
  );
}
