"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { CampoFecha } from "@/components/ui/campo-fecha";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { ConfiguracionFiscalArticulo, VigenciaArticulo } from "@/lib/fiscal-pedido";
import { esFechaCivilValida } from "@/lib/fechas";

type BorradorVigencia = { id: number; desde: string; hasta: string; tipo: "gravado" | "exento"; tasa: string };

function desdeGuardados(config: ConfiguracionFiscalArticulo): BorradorVigencia[] {
  return config.periodos.map((v, id) => ({
    id, desde: v.desde, hasta: v.hasta ?? "", tipo: v.tratamiento.tipo,
    tasa: v.tratamiento.tipo === "gravado" ? String(v.tratamiento.tarifaBps / 100) : "",
  }));
}

export function ImpuestosArticulo({
  itemId, tasaComercial, puedeAdministrar, onSucio,
}: {
  itemId: string; tasaComercial: number | null; puedeAdministrar: boolean; onSucio: (sucio: boolean) => void;
}) {
  const id = useId();
  const url = `/api/inventory/${encodeURIComponent(itemId)}/impuestos`;
  const [reinicio, setReinicio] = useState(0);
  const [config, setConfig] = useState<ConfiguracionFiscalArticulo | null>(null);
  const [zona, setZona] = useState("");
  const [periodos, setPeriodos] = useState<BorradorVigencia[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");

  useEffect(() => {
    const abort = new AbortController();
    async function cargar() {
      try {
        const r = await fetch(url, { signal: abort.signal, cache: "no-store" });
        if (!r.ok) throw new Error("No se pudo leer la configuración tributaria.");
        const datos = await r.json() as ConfiguracionFiscalArticulo;
        if (abort.signal.aborted) return;
        setConfig(datos); setZona(datos.zona ?? ""); setPeriodos(desdeGuardados(datos));
      } catch {
        if (!abort.signal.aborted) setError("No se pudo leer la configuración tributaria.");
      }
    }
    void cargar();
    return () => abort.abort();
  }, [url, reinicio]);

  function recargar() {
    setConfig(null); setError(""); setAviso(""); setReinicio((n) => n + 1); onSucio(false);
  }

  function editarPeriodo(pos: number, cambio: Partial<BorradorVigencia>) {
    setPeriodos((lista) => lista.map((p) => p.id === pos ? { ...p, ...cambio } : p));
    onSucio(true); setAviso("");
  }

  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!config || ocupado) return;
    const campos = new FormData(e.currentTarget);
    if (campos.getAll("vigencia").some((fecha) => fecha !== "" && !esFechaCivilValida(fecha))) {
      setError("Completa las fechas de vigencia o deja el fin vacío.");
      return;
    }
    setOcupado(true); setError(""); setAviso("");
    try {
      const vigencias: VigenciaArticulo[] = periodos.map((p) => ({
        desde: p.desde,
        hasta: p.hasta || null,
        tratamiento: p.tipo === "exento"
          ? { tipo: "exento" }
          : { tipo: "gravado", tarifaBps: Math.round(Number(p.tasa) * 100) },
      }));
      const r = await fetch(url, {
        method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({ revision: config.revision, zona: zona.trim() || null, periodos: vigencias }),
      });
      if (!r.ok) {
        const fallo = await r.json().catch(() => null) as { error?: { message?: string } } | null;
        setError(fallo?.error?.message ?? "No se pudo guardar la configuración tributaria.");
        return;
      }
      const datos = await r.json() as ConfiguracionFiscalArticulo;
      setConfig(datos); setZona(datos.zona ?? ""); setPeriodos(desdeGuardados(datos));
      onSucio(false);
      setAviso("Configuración tributaria guardada.");
    } catch {
      setError("No se pudo guardar la configuración tributaria.");
    } finally { setOcupado(false); }
  }

  if (!config) return error
    ? <div className="space-y-2"><p role="alert" className="text-sm text-danger-text">{error}</p><Button variant="outline" onClick={recargar}>Reintentar</Button></div>
    : <p role="status" className="text-sm text-text-3">Cargando impuestos…</p>;

  return (
    <form onSubmit={guardar} className="space-y-4" aria-label="Configuración tributaria">
      <div className="space-y-1 border-l-2 border-primary pl-3">
        <p className="kicker">Estimación tributaria · no sustituye el IVA comercial</p>
        <p className="text-sm text-text-2">IVA comercial actual: <strong>{tasaComercial === null ? "No se calcula" : `${tasaComercial / 100} %`}</strong>.</p>
        <p className="text-xs text-text-3">Cambiar las vigencias no cambia el precio ni el IVA comercial. Si no coinciden, el pedido configurado no se confirma.</p>
      </div>
      <fieldset disabled={!puedeAdministrar || ocupado} className="space-y-3">
        <label className="block space-y-1 text-sm font-medium" htmlFor={`${id}-zona`}>
          <span>Zona tributaria del negocio</span>
          <Input id={`${id}-zona`} maxLength={64} autoComplete="off" placeholder="Ej. America/Guayaquil"
            aria-describedby={`${id}-zona-nota`} value={zona} required={periodos.length > 0 || config.zona !== null}
            onChange={(e) => { setZona(e.target.value); onSucio(true); setAviso(""); }} />
        </label>
        <p id={`${id}-zona-nota`} className="text-xs text-text-3">Identificador IANA. Afecta las vigencias de todos los artículos, no los pedidos confirmados.</p>
        {!periodos.length && <p className="rounded-md border border-dashed p-3 text-sm text-text-2">Sin configurar. Esto no significa exento.</p>}
        {periodos.map((p, i) => (
          <fieldset key={p.id} className="rounded-lg border border-border p-3">
            <legend className="px-1 text-sm font-semibold">Vigencia {i + 1}</legend>
            <div className="grid grid-cols-2 gap-2">
              <label className="min-w-0 space-y-1 text-xs"><span>Desde (incluido)</span>
                <CampoFecha aria-label="Desde (incluido)" name="vigencia" required value={p.desde}
                  onChange={(desde) => editarPeriodo(p.id, { desde })} />
              </label>
              <label className="min-w-0 space-y-1 text-xs"><span>Hasta (excluido)</span>
                <CampoFecha aria-label="Hasta (excluido)" name="vigencia" value={p.hasta}
                  onChange={(hasta) => editarPeriodo(p.id, { hasta })} />
              </label>
              <label className="space-y-1 text-xs"><span>Tratamiento</span>
                <Select value={p.tipo} onChange={(e) => editarPeriodo(p.id, { tipo: e.target.value === "exento" ? "exento" : "gravado" })}>
                  <option value="gravado">Gravado</option><option value="exento">Exento</option>
                </Select>
              </label>
              {p.tipo === "gravado" && (
                <label className="space-y-1 text-xs"><span>Tarifa (%)</span>
                  <Input required type="number" min="0" max="100" step="0.01" value={p.tasa} onChange={(e) => editarPeriodo(p.id, { tasa: e.target.value })} />
                </label>
              )}
            </div>
            {puedeAdministrar && <Button type="button" size="sm" variant="ghost" className="mt-2" aria-label={`Quitar vigencia ${i + 1}`}
              onClick={() => { setPeriodos((lista) => lista.filter((v) => v.id !== p.id)); onSucio(true); setAviso(""); }}>
              Quitar vigencia
            </Button>}
          </fieldset>
        ))}
        {puedeAdministrar && <Button type="button" variant="outline" disabled={periodos.length >= 60}
          onClick={() => {
            setPeriodos((lista) => [...lista, { id: Math.max(-1, ...lista.map((p) => p.id)) + 1, desde: "", hasta: "", tipo: "gravado", tasa: "" }]);
            onSucio(true); setAviso("");
          }}>Añadir vigencia</Button>}
      </fieldset>
      <p className="text-xs text-text-3">Sin fecha de fin, la vigencia continúa hasta que la limites. Una tarifa de 0 % no es exención.</p>
      {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
      {aviso && <p role="status" className="text-sm text-success-text">{aviso}</p>}
      {puedeAdministrar && <div className="flex flex-wrap justify-end gap-2">
        {error && <Button type="button" variant="ghost" disabled={ocupado} onClick={recargar}>Descartar y recargar</Button>}
        <Button type="submit" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar impuestos"}</Button>
      </div>}
    </form>
  );
}
