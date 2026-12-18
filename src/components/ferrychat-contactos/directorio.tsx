"use client";

import Link from "next/link";
import { useState } from "react";
import { MessageSquare, Pencil } from "lucide-react";
import { ImportContactsDialog } from "@/components/contacts/import-contacts-dialog";
import { chip, SELECT, TD, TH } from "@/components/ferrychat-inventario/comunes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ETIQUETA_ORIGEN, ORIGENES, type Origen } from "@/lib/direccion";
import { formatTotales } from "@/lib/money";
import { saldoDeContacto, type SaldoPendiente } from "@/lib/saldos";
import { digitsOnly, normalizeText } from "@/lib/search";
import { descargarCsv } from "./csv";
import type { Cliente } from "./contactos";

export function Directorio({
  clientes, saldos, abierto, onAbrir, onCambio,
}: {
  clientes: Cliente[];
  saldos: SaldoPendiente[];
  abierto: string | null;
  onAbrir: (id: string) => void;
  onCambio: () => void;
}) {
  const [texto, setTexto] = useState("");
  const [origen, setOrigen] = useState("");
  const [etapa, setEtapa] = useState("");
  const [conSaldo, setConSaldo] = useState(false);
  const [archivados, setArchivados] = useState(false);
  const [importando, setImportando] = useState(false);

  const q = normalizeText(texto.trim());
  const digitos = digitsOnly(texto);
  const visibles = clientes.filter((c) =>
    Boolean(c.archivedAt) === archivados &&
    (!q || normalizeText(`${c.name} ${c.company ?? ""} ${c.city ?? ""}`).includes(q) ||
      (digitos.length >= 3 && `${digitsOnly(c.phone ?? "")} ${digitsOnly(c.taxId ?? "")}`.includes(digitos))) &&
    (!origen || c.origin === origen) &&
    (!etapa || c.stageName === etapa) &&
    (!conSaldo || saldoDeContacto(saldos, c.id) !== null)
  );
  const etapas = [...new Set(clientes.map((c) => c.stageName).filter(Boolean))] as string[];
  const nombreOrigen = (o: string | null) => (o ? ETIQUETA_ORIGEN[o as Origen] : null);

  const exportar = () =>
    descargarCsv("contactos.csv", [
      ["Nombre", "Empresa", "Cédula/RUC", "Teléfono", "Correo", "Ciudad", "Origen", "Pedidos"],
      ...visibles.map((c) => [c.name, c.company, c.taxId, c.phone, c.email, c.city, nombreOrigen(c.origin), c.orders]),
    ]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Cédula, nombre, teléfono o ciudad" placeholder="Cédula, nombre, teléfono o ciudad" className="h-9 w-64"
          value={texto} onChange={(e) => setTexto(e.target.value)}
        />
        <select aria-label="Origen" className={SELECT} value={origen} onChange={(e) => setOrigen(e.target.value)}>
          <option value="">Origen</option>
          {ORIGENES.map((o) => <option key={o} value={o}>{ETIQUETA_ORIGEN[o]}</option>)}
        </select>
        <select aria-label="Etapa" className={SELECT} value={etapa} onChange={(e) => setEtapa(e.target.value)}>
          <option value="">Etapa</option>
          {etapas.map((x) => <option key={x}>{x}</option>)}
        </select>
        <button type="button" aria-pressed={conSaldo} className={chip(conSaldo)} onClick={() => setConSaldo((v) => !v)}>Con saldo</button>
        <button type="button" aria-pressed={archivados} className={chip(archivados)} onClick={() => setArchivados((v) => !v)}>Archivados</button>
        <span className="ml-auto flex gap-2">
          <Button variant="outline" className="h-9" onClick={() => setImportando(true)}>Importar CSV</Button>
          <Button variant="outline" className="h-9" onClick={exportar}>Exportar</Button>
          <Button className="h-9" onClick={() => onAbrir("nuevo")}>+ Nuevo contacto</Button>
        </span>
      </div>
      {visibles.length === 0 ? (
        <p className="py-8 text-center text-sm text-text-3">No hay clientes con estos filtros.</p>
      ) : (
        <table className="w-full border-collapse">
          <thead>
            <tr>
              {["Cliente", "Cédula / RUC", "Teléfono", "Ciudad", "Origen", "Pedidos", "Saldo"].filter((h) => !abierto || (h !== "Ciudad" && h !== "Pedidos" && h !== "Cédula / RUC")).map((h) => <th key={h} className={TH}>{h}</th>)}
              <th className={TH}><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((c) => {
              const debe = saldoDeContacto(saldos, c.id);
              return (
                <tr key={c.id} className={abierto === c.id ? "bg-[var(--bg-active)]" : undefined}>
                  <td className={TD}>
                    <button type="button" onClick={() => onAbrir(c.id)} className="text-left font-bold hover:underline">{c.name}</button>
                    {c.company && <span className="block text-xs text-text-3">{c.company}</span>}
                  </td>
                  {!abierto && <td className={`${TD} tabular-nums`}>{c.taxId ?? "—"}</td>}
                  <td className={`${TD} tabular-nums`}>{c.phone ?? "—"}</td>
                  {!abierto && <td className={TD}>{c.city ?? "—"}</td>}
                  <td className={TD}>{c.origin ? <span className="rounded-full border px-2.5 py-0.5 text-xs font-semibold">{nombreOrigen(c.origin)}</span> : "—"}</td>
                  {!abierto && <td className={`${TD} tabular-nums`}>{c.orders}</td>}
                  <td className={TD}>
                    {debe ? (
                      <span className="whitespace-nowrap rounded-full border border-danger-soft bg-danger-tint px-2.5 py-0.5 text-xs font-semibold text-danger-text">Debe {formatTotales(debe.totales)}</span>
                    ) : c.orders > 0 ? (
                      <span className="whitespace-nowrap rounded-full border border-success-soft bg-success-tint px-2.5 py-0.5 text-xs font-semibold text-success-text">Al día</span>
                    ) : "—"}
                  </td>
                  <td className={TD}>
                    <span className="flex justify-end gap-1">
                      <Link href={`/inbox?contact=${c.id}`} aria-label={`Abrir chat de ${c.name}`} title="Abrir chat" className="grid h-8 w-8 place-items-center rounded-md border text-brand-ink hover:bg-accent">
                        <MessageSquare className="h-4 w-4" aria-hidden />
                      </Link>
                      <button type="button" aria-label={`Editar ${c.name}`} title="Editar" onClick={() => onAbrir(c.id)} className="grid h-8 w-8 place-items-center rounded-md border text-brand-ink hover:bg-accent">
                        <Pencil className="h-4 w-4" aria-hidden />
                      </button>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="text-xs text-text-2">{visibles.length} de {clientes.length} clientes · clic en el nombre abre la ficha</p>
      {importando && <ImportContactsDialog onClose={() => setImportando(false)} onImported={onCambio} />}
    </div>
  );
}
