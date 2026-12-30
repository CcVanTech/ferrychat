# Plan 142

| Pieza | Dónde |
|---|---|
| Qué es una redirección | `src/lib/ai/fetch.ts` |
| Proxy y ruta (incluye 204/205/304 sin cuerpo) | `src/server/bot/llm-proxy.ts`, `src/app/api/bot/llm/[...ruta]/route.ts` |
| Errores propios | `src/lib/ai/{probe,index}.ts` |
| Motivo de pausa | `motivoDePausa` en `src/lib/ai/presets.ts`; lo usan `server/ai/{credentials,settings}.ts` |
| Contrato | `docs/openapi.json` 3.0.0, `docs/agents/contratos.md`, `CHANGELOG.md` |

## Datos

Sin migración. `ai_credentials.status_reason` se sigue escribiendo, ahora con texto propio; lo anterior queda en la fila hasta la siguiente pausa o guardado y no se enseña.

## Compatibilidad

Incompatible solo para quien tuviera de proveedor una dirección que redirige (antes `fetch` la seguía) o con usuario y contraseña (antes `504 proveedor_sin_respuesta`). Se arregla escribiendo la dirección final en Ajustes → IA. Un cerebro con el SDK de OpenAI recibe el 502 como error del servidor.

Reversión = desplegar la imagen anterior.
