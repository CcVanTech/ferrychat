"use client";

import { useRef, useState } from "react";
import { AjusteExistencia } from "./ajuste-existencia";
import { MovimientosGlobal } from "./movimientos";
import { ReponerDialog } from "./reponer-dialog";
import { useListaPaginadaInventario } from "./use-lista-paginada-inventario";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type ArticuloStock = { id: string; name: string; sku: string; stock: number; unit: string; restockDate: string | null };

export function StockSinPrecios({ puedeAjustar }: { puedeAjustar: boolean }) {
  const [buscar, setBuscar] = useState("");
  const [ajuste, setAjuste] = useState<string | null>(null);
  const [reposicion, setReposicion] = useState<ArticuloStock | null>(null);
  const [historial, setHistorial] = useState(false);
  const cantidad = useRef<HTMLInputElement>(null);
  const consulta = buscar.trim() ? new URLSearchParams({ q: buscar.trim() }).toString() : "";
  const { datos, cargando, error, irA, reiniciar } = useListaPaginadaInventario<ArticuloStock>({
    url: "/api/inventory", consulta, limite: 20,
  });
  return (
    <section className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-4">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Inventario</h1>
        {puedeAjustar && <Button variant="outline" onClick={() => setHistorial(!historial)}>
          {historial ? "Ver existencias" : "Ver movimientos"}
        </Button>}
      </header>
      {historial && puedeAjustar ? <MovimientosGlobal sinReferencias /> : (
        <>
          <Input aria-label="Buscar artículo" placeholder="Buscar por SKU o nombre"
            maxLength={120} value={buscar} onChange={(e) => setBuscar(e.target.value)} />
          {cargando && <p role="status">Cargando existencias…</p>}
          {error ? <p role="alert">No se pudo cargar el inventario. Revisa tu acceso o vuelve a intentar.</p> : (
            <ul className="divide-y rounded-lg border">
              {datos?.items.map((item) => (
                <li key={item.id} className="space-y-2 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div><strong>{item.name}</strong> <span className="text-sm text-muted-foreground">{item.sku}</span>
                      <p className="text-sm">{item.stock} {item.unit}</p></div>
                    {puedeAjustar && <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => setAjuste(ajuste === item.id ? null : item.id)}>Ajustar</Button>
                      <Button size="sm" variant="outline" onClick={() => setReposicion(item)}>Reponer</Button>
                    </div>}
                  </div>
                  {puedeAjustar && ajuste === item.id && <AjusteExistencia item={item} cantidadRef={cantidad} onAplicado={reiniciar} />}
                </li>
              ))}
            </ul>
          )}
          {!cargando && !error && datos?.items.length === 0 && <p>No hay artículos que coincidan.</p>}
          {datos && datos.paginas > 1 && <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={datos.pagina <= 1} onClick={() => irA(datos.pagina - 1)}>Anterior</Button>
            <span>Página {datos.pagina} de {datos.paginas}</span>
            <Button size="sm" variant="outline" disabled={datos.pagina >= datos.paginas} onClick={() => irA(datos.pagina + 1)}>Siguiente</Button>
          </div>}
        </>
      )}
      {puedeAjustar && reposicion && <ReponerDialog item={reposicion} onCerrar={() => setReposicion(null)}
        onGuardado={() => { setReposicion(null); reiniciar(); }} />}
    </section>
  );
}
