# Plan 137

| Pieza | Dónde |
|---|---|
| Alcances y permisos que los admiten | `src/lib/permisos/{catalogo,superficies}.ts` |
| Puerta v1 (alcances vigentes también sin política) | `src/server/api-v1/{handler,acceso,llaves}.ts` |
| Lecturas comerciales | `src/server/api-v1/comercial.ts` sobre `src/server/orders/*` y `src/server/promos.ts` |
| Herramientas y protocolo | `src/server/mcp/{comercial,herramientas,servidor}.ts` |
| Confirmación | `src/server/mcp/{confirmacion,vigencia}.ts`, `scripts/lib/e2e-preflight.mjs` con `src/server/dev/destinos.ts` (preflight del arnés), `src/server/peticion-interna.ts` (precondición y cuota, sin contrato externo), `src/components/settings/decidir-confirmacion.tsx`, `src/app/(auth)/oauth/confirmar/[id]`, `src/app/api/oauth/confirmar` |

| Canal de la credencial | columna `api_key.channel`, puerta `src/server/api-v1/handler.ts`, marca interna en `src/server/peticion-interna.ts`, Ajustes → API |
| Confirmaciones persistentes | tabla `mcp_confirmation`, `src/server/mcp/confirmacion.ts`, HMAC en `src/lib/crypto` |
| Solo comerciales | `normalizar`/`normalizarScopes`, consentimiento OAuth, `GET /me` |
| Destino de la llave de IA | `src/server/ai/{destino,credentials,settings}.ts`, Ajustes → IA |

Decisiones: [ADR-0012](../../docs/adr/0012-confirmacion-humana-mcp.md) y [ADR-0014](../../docs/adr/0014-credenciales-por-canal.md).

## Datos

Dos migraciones aditivas: `0060` (`api_key.channel`, nulo = heredada) y `0061` (tabla `mcp_confirmation`). La rama multiempresa ya usa otra `0059`; al integrar las dos habrá que regenerar la numeración y los snapshots de Drizzle de la que entre segunda.

Reversión = desplegar la imagen anterior: ignora la columna y la tabla (las llaves de canal vuelven a abrir las dos puertas) y los alcances que no conoce.
