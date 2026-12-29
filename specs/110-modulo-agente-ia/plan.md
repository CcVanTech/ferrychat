# 110 — Plan de implementación

**Spec**: [spec.md](spec.md) · **Contrato relacionado**: [C04/C10](../../docs/contratos/issue-14/contrato-v1.md) · **Decisión**: P4 en [decisiones](../../docs/contratos/issue-14/decisiones.md).

## Constitución check

- **I Seguridad**: no se exponen secretos nuevos; el CLI imprime solo estado y la política no lee tokens.
- **II Soberanía**: sin dependencias nuevas; todo local (Postgres + CLI). `AGENTE_IA` es una variable de despliegue.
- **III Multi-tenancy**: `agent_module` lleva `organization_id` PK con FK y toda lectura/escritura usa `scoped()`.
- **IV Idempotencia**: migración con `ON CONFLICT DO NOTHING`; activación repetida es no-op; corte de despachos actualiza por estado sin duplicar.
- **V/IX Verificación**: pruebas unitarias puras, de rutas, de corte y smoke con app viva/BD desechable; ver ficha de rama.
- **VI Specs**: spec + plan + tasks + data-model por tocar modelo y contrato de disponibilidad.
- **VII Trazabilidad**: supuestos sobre `owner` y `AGENTE_IA` ausente documentados en spec y ADR 0006.
- **VIII Foco**: no amplía dominio; solo reordena visibilidad y disponibilidad del agente ya existente.

## Fases

1. **Modelo**: tabla `agent_module` (`organization_id`, `commercial_enabled`, `activated`, marcas de tiempo y autor); CHECK activada ⇒ comercial. Migración `0047_agente_ia_modulo` generada por `pnpm db:generate` y backfill de `agent_profile.enabled=true` existente.
2. **Política pura y servidor**: `src/server/agent/estado.ts` con `parseNivelAgenteIa`, `evaluarModuloAgente`, `politicaModuloAgente`, `moduloAgenteActivado`; `modulo.ts` con activación owner y habilitación comercial; `corte.ts` con corte de despachos; `http.ts` con 404 uniforme.
3. **Operador**: CLI `scripts/agente-ia.ts` (`estado`, `habilitar`, `revocar`) y script `pnpm agente:ia`; sin ruta HTTP de habilitación comercial.
4. **Ajustes y activación**: rutas `/api/settings/agent` (GET) y `/api/settings/agent/activar` (POST), página `/settings/agent` y cliente; solo owner en estado pendiente. `agent_profile.enabled` intacto.
5. **Deshabilitado**: 404 en páginas Agente/Laboratorio/Ajustes IA/Guía; ocultar nav/Ajustes/Resultados; Bandeja manual sin tarjetas/acciones/marcas de IA; eventos neutros; conservar indicadores humanos y mensajes.
6. **Cortes**: despacho (`encolar`, `worker`), red de seguridad (`decidir` + lectura de política), auto-reactivación y pausa manual, lab (`startRun`, turnos, juez, simulación), proxy LLM, aviso de IA, olvido; `/api/bot/*` 404 previo a llave; v1 IA 404 previo a autenticación; MCP filtra herramientas/prompts; acciones de conversación y contacto bloqueadas.
7. **Pruebas y evidencia**: tests unitarios nuevos + suite existente + BD desechable si está disponible + smoke mínimo de rutas.

## Alternativas descartadas

- Usar `agent_profile.enabled` como habilitación del módulo: mezclaría el interruptor de respuestas con el acceso comercial y rompería «activado con respuestas pausadas».
- Backfill con `agent_profile.enabled=false` como activo: activaría IA a instalaciones que nunca la tenían.
- Un solo booleano de organización sin separar comercial/activación: impediría la aprobación local del operador y la activación del cliente.
- Gatear solo la UI: dejaría despachos, proveedor y acciones IA vivos por API.
- Cancelar pendientes borrando filas de mensajes: violaría «no perder mensajes»; se marcan los despachos, no la bandeja.
