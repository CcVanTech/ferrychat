# 0012 — Confirmación humana fuera de banda para lo sensible del MCP

- **Fecha:** 2026-12-29 (aceptado 2026-12-30)
- **Estado:** Aceptado
- **Decisores:** responsable del producto

## Contexto

Las acciones destructivas del MCP se ejecutaban en una llamada. `destructiveHint` lo interpreta el cliente, y un argumento o token de confirmación lo puede rellenar el propio modelo. El servidor MCP no tiene estado ni canal hacia el cliente.

## Decisión

La aprobación la da la persona dueña de la credencial en una pantalla del CRM, con su sesión. La solicitud queda atada a la credencial y a la petición exacta, es de un solo uso y dura 10 minutos. Se aprueba lo que se ve: la mutación lo vuelve a leer con las filas bloqueadas, dentro de su transacción, y si cambió no escribe.

Las solicitudes viven en Postgres (`mcp_confirmation`):

- llevan `organization_id` y toda consulta pasa por `scoped()`;
- la petición se identifica con una huella HMAC, con clave derivada de `ENCRYPTION_KEY`;
- lo que se guarda de la petición va cifrado y con la llave de IA tapada: el servidor nunca necesita repetirla;
- la aprobación se consume con un borrado que devuelve la fila, así que solo un proceso la gasta;
- los topes (20 por credencial, 200 en total) se cuentan bajo un bloqueo consultivo por organización.

## Alternativas consideradas

- **Token en dos pasos** — sin UI, pero el modelo lo devuelve solo: no prueba intervención humana.
- **Elicitation de MCP** — depende del cliente y exige flujo servidor → cliente.
- **Quitar esas acciones del MCP** — más simple, pierde la configuración asistida.
- **En memoria** — sin migración, pero un reinicio pierde las pendientes y supone un solo proceso.

## Consecuencias

- Cambia el comportamiento del MCP (1.1.0).
- Las solicitudes sobreviven a un reinicio y sirven con varios procesos.
- Migración aditiva; la imagen anterior ignora la tabla.
- Rotar `ENCRYPTION_KEY` invalida las pendientes (se piden de nuevo).
- La confirmación protege las herramientas del MCP. Que la misma credencial no la eluda por la API v1 es el [ADR 0014](0014-credenciales-por-canal.md); las llaves heredadas sí pueden.
- Cada mutación sensible nueva debe llamar a la precondición dentro de su transacción.
- Borrar una etapa pasa a ser una sola transacción (mover y borrar).
