/** Una respuesta `text/csv` UTF-8 descargable, sin caché. */
export function respuestaCsv(csv: string, nombre: string, extra: Record<string, string> = {}): Response {
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${nombre}"`,
      "cache-control": "no-store",
      ...extra,
    },
  });
}
