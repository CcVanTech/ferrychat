import { PLANTILLAS } from "@/lib/campanas/datos-ficticios";
import { resumen } from "@/lib/campanas/motor";
import type { Campana, Contacto, Resultado } from "@/lib/campanas/tipos";
import { textoMotivo } from "./estado-destinatario";

/** Lo que pasaría al simular. Sustituye al diálogo de confirmación: no se envía nada. */
export function PasoRevisar({ campana, contactos, resultados, problemas }: {
  campana: Campana;
  contactos: readonly Contacto[];
  resultados: readonly Resultado[];
  problemas: readonly string[];
}) {
  const cuentas = resumen(resultados);
  const motivos = new Map<string, number>();
  for (const r of resultados) {
    if (r.estado !== "excluido") continue;
    const texto = textoMotivo(r, contactos.find((c) => c.id === r.contactoId));
    motivos.set(texto, (motivos.get(texto) ?? 0) + 1);
  }
  const filas: [number, string, string][] = [
    [cuentas.textoLibre, "Reciben tu mensaje", "Te escribieron en las últimas 24 horas."],
    [cuentas.plantilla, "Reciben la plantilla", `«${PLANTILLAS.find((p) => p.id === campana.plantillaId)?.nombre ?? ""}».`],
    [cuentas.excluidos, "No reciben nada", [...motivos].map(([m, n]) => `${m}: ${n}`).join(" · ") || "Nadie queda fuera."],
  ];
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[13px] text-text-2"><strong>No se envía ningún mensaje.</strong> Al simular se anota en el historial lo que habría pasado.</p>
      <ul aria-label="Resumen" className="flex flex-col gap-2.5">
        {filas.map(([n, titulo, detalle]) => (
          <li key={titulo} className="flex items-center gap-3 rounded-2xl border px-3.5 py-3">
            <span className="min-w-9 text-center text-2xl font-bold tabular-nums">{n}</span>
            <div className="min-w-0">
              <p className="text-sm font-semibold">{titulo}</p>
              <p className="text-[13px] text-text-3">{detalle}</p>
            </div>
          </li>
        ))}
      </ul>
      {problemas.length > 0 && (
        <ul id="problemas-campana" aria-label="Falta para simular" className="list-disc rounded-lg border border-danger-soft bg-danger-tint py-2 pl-7 pr-3 text-[13px] text-danger-text">
          {problemas.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}
    </div>
  );
}
