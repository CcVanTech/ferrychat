# 0012 — Confirmación humana fuera de banda para lo sensible del MCP

- **Fecha:** 2026-12-29
- **Estado:** Propuesto
- **Decisores:** responsable del producto

## Contexto

Las acciones destructivas del MCP se ejecutaban en una llamada. `destructiveHint` lo interpreta el cliente, y un argumento o token de confirmación lo puede rellenar el propio modelo. El servidor MCP no tiene estado ni canal hacia el cliente.

## Decisión

La aprobación la da la persona dueña de la credencial en una pantalla del CRM, con su sesión. La solicitud queda atada a la credencial y a la petición exacta, es de un solo uso, dura 10 minutos y vive en memoria. Se aprueba lo que se ve: la mutación lo vuelve a leer con las filas bloqueadas, dentro de su transacción, y si cambió no escribe.

## Alternativas consideradas

- **Token en dos pasos** — sin UI, pero el modelo lo devuelve solo: no prueba intervención humana.
- **Elicitation de MCP** — depende del cliente y exige flujo servidor → cliente.
- **Quitar esas acciones del MCP** — más simple, pierde la configuración asistida.
- **Tabla en Postgres** — sobrevive reinicios y varios procesos, a cambio de una migración; innecesario con una instancia de un proceso.

## Consecuencias

- Cambia el comportamiento del MCP (1.1.0); la API v1 no.
- Un reinicio pierde las pendientes (se piden de nuevo).
- Con varios procesos habría que pasar a la base.
- No protege la API v1: con la misma llave **o token OAuth** se ejecuta sin confirmación.
- Cada mutación sensible nueva debe llamar a la precondición dentro de su transacción.
- Borrar una etapa pasa a ser una sola transacción (mover y borrar).
