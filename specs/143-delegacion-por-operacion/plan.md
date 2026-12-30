# Plan 143

| Pieza | Dónde |
|---|---|
| Catálogo de operaciones y paquetes anteriores | `src/lib/permisos/operaciones.ts` |
| Permisos `delegar.<op>` y perfiles | `src/lib/permisos/{catalogo,perfiles,etiquetas}.ts`, `src/lib/equipo-vista.ts` |
| Intersección por petición | `src/server/permisos/politica.ts` (`operacionesVigentes`, `recortarPorCredencial`), `ofrecibles.ts` |
| Puerta v1 y rutas | `src/server/api-v1/{handler,llaves}.ts`, `src/app/api/v1/**` |
| MCP y confirmación | `src/server/mcp/{herramientas,servidor,vigencia}.ts` |
| OAuth | `src/server/oauth/{nucleo,servidor}.ts`, `src/app/api/oauth/authorize`, `(auth)/oauth/authorize` |
| Selector | `src/components/ui/selector-operaciones.tsx` (sobre `CasillaSeleccion` y `SeccionPlegable`) |
| Escrituras v1 | `src/server/api-v1/{comercial-escritura,idempotencia}.ts` sobre `orders/service`, `orders/promo` y `promos` |
| Herramientas de escritura y confirmación | `src/server/mcp/{escrituras,confirmacion}.ts` |
| Ganchos transaccionales | `Escritura` en `src/server/actividad/constancia.ts` |
| Datos | `drizzle/0063_delegacion_por_operacion.sql`, `0064_idempotencia_api.sql` |

## Datos y reversión

`0063` añade a cada perfil personalizado existente las concesiones `delegar.*` de lo que ya se podía delegar; es re-ejecutable. `0064` crea `api_idempotency`, que la imagen anterior ignora. Volver a la imagen anterior: las concesiones `delegar.*` se ignoran (clave desconocida no concede), pero las credenciales creadas con operaciones sueltas dejan de conceder nada hasta volver a actualizar.

## Comprobación constitucional

Aislamiento (`scoped()`), secretos sin cambios, sin dependencias nuevas, módulos apagados en 404, contrato de la API aditivo.
