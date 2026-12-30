# 0014 — Una credencial, un canal: MCP o API v1

- **Fecha:** 2026-12-30
- **Estado:** Aceptado
- **Decisores:** responsable del producto

Los números 0011 y 0013 los usa la rama multiempresa, todavía sin integrar.

## Contexto

La confirmación humana del [ADR 0012](0012-confirmacion-humana-mcp.md) vive en el MCP. La misma llave `vk_` o token `vat_` operaba la API v1, que ejecuta sin preguntar: bastaba con que el asistente cambiara de puerta. La API v1 es un contrato publicado y hay integraciones con llaves ya emitidas.

## Decisión

- Un token OAuth (`vat_`) solo abre `/api/v1/mcp`.
- Una llave nueva se emite para un canal: `api` o `mcp` (`api_key.channel`).
- Las llaves anteriores quedan sin canal («heredadas») y siguen abriendo las dos puertas, para no romper integraciones. Ajustes las marca.
- El canal se comprueba en la puerta (`autenticarLlave`), no en cada handler. Rechazo: `403 wrong_channel`.
- El MCP llama a los handlers de la v1 marcando el objeto `Request` que él mismo construye. Nada que llegue por HTTP puede poner esa marca.

## Alternativas consideradas

- **Confirmar también en la API v1** — cambia el contrato de cada operación y no hay a quién preguntar en una integración desatendida.
- **Cortar las llaves existentes** — rompe integraciones en producción sin aviso.
- **Cabecera o ruta interna secreta** — un cliente externo podría imitarla si se filtra.

## Consecuencias

- Cambio incompatible: quien usara un token OAuth contra la API v1 necesita una llave de canal API.
- Las llaves heredadas siguen pudiendo eludir la confirmación por REST; se cierran revocándolas y creando otras.
- Volver a la imagen anterior ignora la columna: toda llave vuelve a abrir las dos puertas.
- Una llave de canal API con `configure` configura sin confirmación: es para integraciones, no para asistentes.
