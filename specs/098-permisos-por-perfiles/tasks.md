# Tareas 098 — Permisos por perfiles

Cada fase termina con su criterio de salida comprobado. La coordinación en curso se marca solo en el [plan del #14](../../docs/contratos/issue-14/plan.md).

| Fase | Entrega | Criterio de salida | Estado |
|---|---|---|---|
| 2.1.1 | Contrato, matriz, auditoría, compatibilidad, ADR y spec | D-1 y D-2 resueltas | Hecha |
| 2.1.2 | Catálogo, perfiles, evaluador puro y puerto de identidad | C10-02, C10-12 y tabla de decisiones en unitarias | Hecha en la rama |
| 2.1.3 | Adaptador Better Auth; cierre de `/organization/*`; membresía sin elección arbitraria; esquema y migraciones `0045`–`0046` (adelantados de 2.1.4) | Conformidad del puerto sobre doble y Postgres desechable; rutas cerradas; migración y actualización desde `0044` | Hecha en la rama, sin publicar; negativas con sesión real y E2E pendientes |
| 2.1.4 | Asignación de usuarios existentes y escritura de auditoría (D-3–D-5, D-7) | C10-11; idempotencia y concurrencia en Postgres | Hecha en la rama (tanda 3A), sin publicar: preflight diagnóstico por defecto, aplicación transaccional/idempotente/concurrente, auditoría atómica y sin PII; `node scripts/test-permisos-postgres.mjs` 17/17 en la última corrida (incluye efectivos). D-3–D-5/D-7 siguen abiertas y documentadas; no se aplica a rutas |
| 2.1.5 | Guarda en rutas de sesión y filtrado de respuestas (D-6) | Matriz §3–§4 completa; prueba de cobertura de rutas | Preparatorio en tanda 3A: cargador `src/server/permisos/efectivos.ts` por petición sin caché, contexto Zod validado, `scoped()`, evaluador único, módulos actuales y recorte de credencial; vista previa owner-only (`/efectivos` + panel) marcada «prevista»; aviso persistente de que no controla operaciones. Probado en Postgres (cambio/revocación entre consultas, sin perfil, owner, límites, roles, aislamiento). **Pendiente:** guarda real en rutas, filtrado de respuestas y prueba de cobertura; no se activa seguridad parcial |
| 2.1.6 | API v1, MCP y OAuth | C10-04 y matriz §5; `openapi.json` revisado | Pendiente |
| 2.1.7 | SSE, páginas, menú y DTO de Bodega (D-8) | C10-08, C10-09 | Pendiente |
| 2.1.8 | UI de equipo: perfiles, excepciones, alta delegada | C10-05–07; accesibilidad y móvil | Parcial en tanda 3A: gestión owner-only de perfiles, asignaciones y excepciones en `/api/settings/team/permisos/**`, pantalla de equipo, aviso persistente de modo preparatorio y vista previa de efectivos; falta alta delegada Admin, pulido de accesibilidad/móvil y E2E |
| 2.1.9 | Consulta de auditoría y aviso de revisión | C10-10 | Parcial en tanda 3A: consulta paginada owner-only, confirmación de revisión auditada y aviso básico en la pantalla de equipo (persistente aun confirmada); faltan pruebas de UI/E2E y del resto de superficies |
| 2.1.10 | Verificación integral, actualización, reversión, documentación y versión | Gates, E2E y ensayo de reversión con evidencia; límites declarados | Pendiente |

2.1.3 a 2.1.9 no se publican por separado (ver [plan](plan.md#enfoque)). Las pruebas negativas se escriben antes o junto a cada guarda.
