# Plan 137

| Pieza | Dónde |
|---|---|
| Alcances y permisos que los admiten | `src/lib/permisos/{catalogo,superficies}.ts` |
| Puerta v1 (alcances vigentes también sin política) | `src/server/api-v1/{handler,acceso,llaves}.ts` |
| Lecturas comerciales | `src/server/api-v1/comercial.ts` sobre `src/server/orders/*` y `src/server/promos.ts` |
| Herramientas y protocolo | `src/server/mcp/{comercial,herramientas,servidor}.ts` |
| Confirmación | `src/server/mcp/{confirmacion,vigencia}.ts`, `scripts/lib/e2e-preflight.mjs` con `src/server/dev/destinos.ts` (preflight del arnés), `src/server/peticion-interna.ts` (precondición y cuota, sin contrato externo), `src/components/settings/decidir-confirmacion.tsx`, `src/app/(auth)/oauth/confirmar/[id]`, `src/app/api/oauth/confirmar` |

Decisiones: [ADR-0012](../../docs/adr/0012-confirmacion-humana-mcp.md). Sin migración; reversión = desplegar la imagen anterior (las llaves con alcances nuevos los conservan en la base y la versión anterior los ignora).
