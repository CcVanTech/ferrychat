import { Download } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { SeccionPlegable } from "@/components/ui/seccion-plegable";
import { hrefPlantilla } from "@/lib/csv-archivo";

export type ColumnaPlantilla = { columna: string; obligatoria: boolean; ejemplos: readonly string[]; nota: string };

/** 131 — Paso 1 de un importador: bajar la plantilla y saber qué va en cada columna. */
export function PasoPlantilla({ csv, nombre, columnas, pie }: {
  csv: string; nombre: string; columnas: readonly ColumnaPlantilla[]; pie?: string;
}) {
  return (
    <section className="mb-4 space-y-2">
      <h4 className="text-sm font-semibold">1. Descarga la plantilla y llénala</h4>
      <a href={hrefPlantilla(csv)} download={nombre} className={buttonVariants({ variant: "outline", size: "sm" })}>
        <Download className="h-4 w-4" aria-hidden />
        Descargar plantilla
      </a>
      <p className="text-xs text-muted-foreground">Las filas de ejemplo no se importan.</p>
      <SeccionPlegable titulo="¿Qué va en cada columna?" secundaria>
        <table className="w-full text-left text-xs">
          <thead className="text-muted-foreground">
            <tr><th className="py-1 pr-2">Columna</th><th className="py-1 pr-2">Obligatoria</th><th className="py-1">Ejemplo</th></tr>
          </thead>
          <tbody className="divide-y border-t">
            {columnas.map((c) => (
              <tr key={c.columna} className="align-top">
                <td className="py-1.5 pr-2">
                  <span className="font-semibold">{c.columna}</span>
                  <span className="block text-muted-foreground">{c.nota}</span>
                </td>
                <td className="py-1.5 pr-2">{c.obligatoria ? "Sí" : "No"}</td>
                <td className="py-1.5">{c.ejemplos[0] || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {pie && <p className="mt-2 text-xs text-muted-foreground">{pie}</p>}
      </SeccionPlegable>
    </section>
  );
}
