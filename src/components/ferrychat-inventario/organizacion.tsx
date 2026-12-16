"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Pencil, Trash2 } from "lucide-react";
import { Categorias } from "@/components/inventory/categorias";
import { Button } from "@/components/ui/button";
import { DialogoModal } from "@/components/ui/dialogo-modal";
import { Input } from "@/components/ui/input";
import { arbolDeFamilias, contarEnFamilia, type Familia } from "@/lib/familias";
import { enviar, SELECT } from "./comunes";
import type { Datos } from "./inventario";

type Accion =
  | { tipo: "nueva"; madre: Familia | null }
  | { tipo: "editar"; familia: Familia }
  | { tipo: "eliminar"; familia: Familia };

const ETIQUETA = "block text-xs font-semibold text-text-2";
const ICONO = "grid h-8 w-8 place-items-center rounded-md text-text-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function Organizacion({
  datos, puedeAdministrar, onCambio,
}: { datos: Datos; puedeAdministrar: boolean; onCambio: (aviso: string) => Promise<void> }) {
  const [cerradas, setCerradas] = useState<ReadonlySet<string>>(new Set());
  const [accion, setAccion] = useState<Accion | null>(null);
  const arbol = arbolDeFamilias(datos.familias);
  const cuenta = (id: string) => `${contarEnFamilia(datos.familias, datos.items, id)} prod.`;

  const fila = (f: Familia, hija: boolean, hijas: number) => (
    <div className={`flex items-center gap-2 border-b border-dashed py-1.5 text-[13px] ${hija ? "pl-8" : ""}`}>
      {!hija && (
        <button
          type="button" className={ICONO} aria-expanded={!cerradas.has(f.id)} aria-label={`${cerradas.has(f.id) ? "Abrir" : "Cerrar"} ${f.name}`}
          onClick={() => setCerradas((c) => { const s = new Set(c); if (s.has(f.id)) s.delete(f.id); else s.add(f.id); return s; })}
        >
          {cerradas.has(f.id) || hijas === 0 ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      )}
      <span className="min-w-0 flex-1 truncate">{hija && "└ "}<strong>{f.name}</strong> <span className="text-text-3">{cuenta(f.id)}</span></span>
      {puedeAdministrar && (
        <>
          {!hija && <Button variant="outline" className="h-8 px-3" onClick={() => setAccion({ tipo: "nueva", madre: f })}>+ Sub</Button>}
          <button type="button" className={ICONO} aria-label={`Editar ${f.name}`} onClick={() => setAccion({ tipo: "editar", familia: f })}><Pencil className="h-4 w-4" /></button>
          <button type="button" className={ICONO} aria-label={`Eliminar ${f.name}`} onClick={() => setAccion({ tipo: "eliminar", familia: f })}><Trash2 className="h-4 w-4" /></button>
        </>
      )}
    </div>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[4fr_3fr]">
      <section aria-label="Familias y subfamilias" className="rounded-lg border p-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold">Familias y subfamilias</h3>
          {puedeAdministrar && <Button variant="outline" className="h-8 px-3" onClick={() => setAccion({ tipo: "nueva", madre: null })}>+ Nueva familia</Button>}
        </div>
        {arbol.length === 0 && <p className="py-4 text-sm text-text-3">Todavía no hay familias.</p>}
        {arbol.map((f) => (
          <div key={f.id}>
            {fila(f, false, f.hijas.length)}
            {!cerradas.has(f.id) && f.hijas.map((h) => <div key={h.id}>{fila(h, true, 0)}</div>)}
          </div>
        ))}
      </section>
      <section aria-label="Categorías" className="rounded-lg border p-3">
        <Categorias
          categorias={datos.categorias} sinCategoria={datos.sinCategoria} estado="ok" puedeAdministrar={puedeAdministrar}
          onRecargar={() => void onCambio("")} onMensaje={(m) => void onCambio(m)}
        />
      </section>
      {accion && (
        <DialogoFamilia accion={accion} datos={datos} onCerrar={() => setAccion(null)}
          onHecho={(t) => { setAccion(null); void onCambio(t); }} />
      )}
    </div>
  );
}

function DialogoFamilia({ accion, datos, onCerrar, onHecho }: { accion: Accion; datos: Datos; onCerrar: () => void; onHecho: (t: string) => void }) {
  const actual = accion.tipo === "nueva" ? null : accion.familia;
  const madre = accion.tipo === "nueva" ? accion.madre : null;
  const esSub = accion.tipo === "nueva" ? Boolean(madre) : Boolean(actual?.parentId);
  const [nombre, setNombre] = useState(actual?.name ?? "");
  const [parentId, setParentId] = useState(actual?.parentId ?? madre?.id ?? "");
  const [destino, setDestino] = useState("");
  const [destinoSub, setDestinoSub] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const raices = datos.familias.filter((f) => !f.parentId);
  const hermanas = datos.familias.filter((f) => f.parentId === madre?.id).map((f) => f.name);
  const subs = actual ? datos.familias.filter((f) => f.parentId === actual.id).length : 0;
  const productos = actual ? contarEnFamilia(datos.familias, datos.items, actual.id) : 0;
  const palabra = esSub ? "subfamilia" : "familia";

  async function ejecutar(url: string, method: string, body: unknown, texto: string) {
    setOcupado(true); setError("");
    const fallo = await enviar(url, method, body);
    setOcupado(false);
    if (fallo) { setError(fallo); return; }
    onHecho(texto);
  }
  const guardar = () =>
    accion.tipo === "nueva"
      ? ejecutar("/api/inventory/families", "POST", { name: nombre, parentId: parentId || null },
          madre ? `«${nombre.trim()}» agregada en ${madre.name}` : `Familia «${nombre.trim()}» creada`)
      : ejecutar(`/api/inventory/families/${actual!.id}`, "PATCH", { name: nombre, parentId: parentId || null }, "Cambios guardados");

  const titulo = accion.tipo === "nueva" ? `Nueva ${palabra}` : accion.tipo === "editar" ? `Editar ${palabra}` : `Eliminar «${actual!.name}»`;

  return (
    <DialogoModal etiquetadoPor="familia-titulo" onCerrar={onCerrar} className="w-[min(420px,95vw)] space-y-3 rounded-xl border bg-background p-4 shadow-pop">
      <h2 id="familia-titulo" className="text-base font-bold">{titulo}</h2>
      {accion.tipo === "eliminar" ? (
        <>
          <p className="rounded-md border border-danger-soft bg-danger-tint px-3 py-2 text-[13px] font-semibold text-danger-text">
            {esSub ? `Tiene ${productos} productos` : `Tiene ${subs} subfamilias y ${productos} productos`}
          </p>
          {esSub ? (
            <p className="text-[13px] text-text-2">Los productos NO se borran: quedan en la familia, sin subfamilia.</p>
          ) : (
            <>
              <p className="text-[13px] text-text-2">Los productos NO se borran. Elige a dónde van:</p>
              <label className={ETIQUETA}>Mover productos a
                <select className={`${SELECT} mt-1 w-full`} value={destino} onChange={(e) => { setDestino(e.target.value); setDestinoSub(""); }}>
                  <option value="">Sin familia</option>
                  {raices.filter((f) => f.id !== actual!.id).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              </label>
              <label className={ETIQUETA}>Subfamilia (opcional)
                <select className={`${SELECT} mt-1 w-full`} value={destinoSub} disabled={!destino} onChange={(e) => setDestinoSub(e.target.value)}>
                  <option value="">Sin subfamilia</option>
                  {datos.familias.filter((f) => f.parentId === destino).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              </label>
            </>
          )}
          <p className="text-xs text-text-3">El stock, los precios y el historial no cambian.</p>
        </>
      ) : (
        <>
          {accion.tipo === "nueva" && madre && <p className="text-[13px] text-text-2">Familia: <strong>{madre.name}</strong></p>}
          <label className={ETIQUETA}>Nombre *
            <Input className="mt-1" maxLength={60} value={nombre} onChange={(e) => setNombre(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && nombre.trim()) void guardar(); }} />
          </label>
          {accion.tipo === "editar" && esSub && (
            <label className={ETIQUETA}>Mover a familia
              <select className={`${SELECT} mt-1 w-full`} value={parentId} onChange={(e) => setParentId(e.target.value)}>
                {raices.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
            </label>
          )}
          {madre && hermanas.length > 0 && <p className="text-xs text-text-3">Ya hay: {hermanas.join(", ")}</p>}
        </>
      )}
      {error && <p role="alert" className="text-[13px] text-danger-text">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" className="h-9" onClick={onCerrar}>Cancelar</Button>
        {accion.tipo === "eliminar" ? (
          <Button variant="destructive" className="h-9" disabled={ocupado}
            onClick={() => void ejecutar(`/api/inventory/families/${actual!.id}`, "DELETE", { moveTo: esSub ? null : destinoSub || destino || null }, `«${actual!.name}» eliminada`)}>
            {productos > 0 ? "Mover y eliminar" : "Eliminar"}
          </Button>
        ) : (
          <Button className="h-9" disabled={ocupado || !nombre.trim()} onClick={() => void guardar()}>
            {accion.tipo === "nueva" ? `Crear ${palabra}` : "Guardar"}
          </Button>
        )}
      </div>
    </DialogoModal>
  );
}
