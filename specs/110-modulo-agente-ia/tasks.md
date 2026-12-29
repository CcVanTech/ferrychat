# 110 — Tareas

- [x] T001 Definir tabla `agent_module` en `src/lib/db/schema.ts` y generar `drizzle/0047_agente_ia_modulo.sql` con `pnpm db:generate`; añadir backfill idempotente de `agent_profile.enabled=true`.
- [x] T002 Implementar política pura/servidor en `src/server/agent/estado.ts` (`parseNivelAgenteIa`, `evaluarModuloAgente`, `politicaModuloAgente`, `moduloAgenteActivado`) y conservar `agenteEncendido` solo como interruptor de respuestas.
- [x] T003 Implementar activación owner y habilitación comercial en `src/server/agent/modulo.ts`; corte de despachos en `src/server/agent/corte.ts`; 404 uniforme en `src/server/agent/http.ts`.
- [x] T004 CLI del operador `scripts/agente-ia.ts` (`estado`, `habilitar`, `revocar`) y script `pnpm agente:ia`; sin ruta HTTP para habilitación comercial.
- [x] T005 Rutas `/api/settings/agent` y `/api/settings/agent/activar`, página `/settings/agent` y cliente; solo owner pendiente; no tocar `agent_profile.enabled`.
- [x] T006 `AppLayout`/`AppShell`/`AppNav`/`settingsSections` usan el módulo activado; ocultar IA de Ajustes, navegación, atajos y guía cuando no está activado.
- [x] T007 404 en `/agent`, `/lab`, `/settings/ai`, `/settings/agent` deshabilitado y `/onboarding`; gate de `/api/agent/*`, `/api/kb/*`, `/api/lab/*`, `/api/settings/ai/*`, `/api/analytics/bot`, `/api/onboarding/status`, `/api/settings/agent` según política.
- [x] T008 Bandeja manual en `contact-panel.tsx`, `message-thread.tsx`, `inbox-client.tsx`, `composer.tsx`, `delete-conversation-dialog.tsx`, Contactos y Resultados; conservar indicadores humanos, ventana, historial y eventos neutros.
- [x] T009 Cortar despacho y acciones IA: `despacharAlCerebro`, worker (entrega/reintentos), red de seguridad, `devolverALaIaSiToca`, pausa manual, lab (`startRun`/turnos/juez/simulación), proxy LLM, aviso IA, olvido; boot sweep; CLI revocar corta pendientes y marca entregados.
- [x] T010 `/api/bot/*` y openapi 404 con módulo inactivo antes de llave; `/api/v1` IA 404 antes de autenticar; MCP oculta y bloquea herramientas/prompts de IA conservando operativas; PATCH conversaciones/contactos e importación rechazan acciones IA.
- [x] T011 Pruebas nuevas: `agente-modulo.test.ts`, `agente-modulo-eventos.test.ts`, `agente-modulo-despacho.test.ts`; actualizar pruebas de nav/onboarding/bot/red/MCP/juez/pausa.
- [x] T012 Documentación: esta spec, ficha `docs/contratos/issue-14/ramas/agente.md`, ADR 0006 propuesto y `.env.example`.
- [ ] T013 Verificación independiente con app viva, Postgres desechable, navegador (claro/oscuro, 1440/390) y banderas encendidas/apagadas; pendiente de integración.
