/** Descarga lo que se ve como CSV (con BOM para que Excel respete los acentos). */
export function descargarCsv(nombre: string, filas: ReadonlyArray<ReadonlyArray<string | number | null>>): void {
  const celda = (v: string | number | null) => {
    let t = String(v ?? "");
    // Una celda que empieza por =, +, - o @ se ejecutaría como fórmula al abrirla.
    if (/^[=+\-@]/.test(t)) t = `'${t}`;
    return `"${t.replace(/"/g, '""')}"`;
  };
  const texto = "﻿" + filas.map((f) => f.map(celda).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([texto], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}
