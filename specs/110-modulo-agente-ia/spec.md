# 110 — Módulo de agente de IA: habilitación comercial local, activación y Bandeja manual (2.2, C04/P4)

**Feature Branch**: `feat/issue-14-tanda-1` (trabajo local de la rama de la tanda).
**Status**: Implementado en local; pendiente verificación independiente de la integración.
**Carril**: ciclo completo (Principio VI): toca el modelo de datos (tabla `agent_module`, migración `0047`) y el comportamiento de superficies públicas (`/api/bot/*`, `/api/v1/*`, MCP) al deshabilitarse.

## Problema

Hoy el módulo de agente de IA no tiene una política de disponibilidad: cualquier instalación muestra Agente, Laboratorio, conocimiento y ajustes de IA aunque nunca se haya habilitado comercialmente, y la Bandeja mezcla controles de IA con la atención manual. Hace falta separar tres cosas que hoy se confunden: el despliegue, la habilitación comercial local del negocio y la activación del responsable; y dejar `agent_profile.enabled` como el interruptor exclusivo de respuestas automáticas.

## Comportamiento observable

1. **Despliegue `AGENTE_IA`**: `off` veta el módulo incluso si la base lo tiene habilitado/activado; `on` habilita el flujo comercial local; ausente conserva únicamente lo que ya estaba activo al actualizar (nunca abre una activación nueva).
2. **Habilitación comercial local** por organización: solo la escribe el operador desde su servidor (`pnpm agente:ia habilitar|revocar`). Sin ella, el módulo no existe para esa organización.
3. **Activación del negocio** en Ajustes: con la habilitación comercial puesta y `AGENTE_IA=on`, solo el propietario (`owner`) ve `/settings/agent` y puede activar. Un admin o miembro recibe 403/404. Activar el módulo no enciende respuestas automáticas: `agent_profile.enabled` sigue aparte, y la pausa por conversación (`ai_enabled`/`handoff_at`) es independiente.
4. **Deshabilitado** (`off`, sin habilitación comercial o sin activación): las páginas `/agent`, `/lab`, `/settings/ai`, `/settings/agent` y `/onboarding` responden 404; Ajustes oculta todo enlace de Agente/IA; la navegación no muestra el grupo «Inteligencia artificial» ni la guía; Resultados no pide ni pinta el bloque del agente; la Bandeja es manual: sin las dos tarjetas de `contact-panel.tsx` (Atención humana/Reactivar IA e IA en esta conversación/Ver en Agente), sin la etiqueta residual de traspaso por `handoffAt` («Atención humana») en la lista ni en el panel, sin marca «IA» en el hilo, sin pausa/reapertura de IA en Contactos ni texto de agente en el borrado; se conservan «Espera · …», la pestaña «Esperando», la ventana y todos los mensajes históricos (los indicadores reales del cliente y del historial no dependen de la IA). Los eventos históricos del hilo se muestran con texto neutro.
5. **Cortes de IA**: con el módulo sin activar no se encola ningún despacho, no se entrega ni reintenta ninguno pendiente, la red de seguridad no relanza ni traspasa, y no se llaman proveedor ni cerebro (`/api/bot/llm`, juez, simulación, aviso de IA, olvido). Un barrido al arrancar y el CLI `revocar` descartan pendientes/en vuelo y marcan los entregados como revisados, sin borrar mensajes: al reactivar no se reenvían turnos obsoletos. La recepción de webhooks y la atención manual siguen funcionando.
6. **Con el módulo activado y respuestas pausadas** los controles de gestión (Agente, Laboratorio, conocimiento, Ajustes → IA) siguen disponibles; el envío automático sigue apagado.
7. **Superficies y contratos**: `/api/bot/*` (incluido openapi) responde 404 si el módulo no está activado y conserva exactamente formas y códigos cuando está activado. Las rutas v1 del módulo (`/api/v1/agent/*`, `/api/v1/ai`, `/api/v1/brain`, `/api/v1/knowledge*`) responden 404 antes de autenticar; el MCP oculta y bloquea las herramientas/prompts de IA y mantiene las operativas del CRM. La API de conversaciones rechaza (404) acciones de IA (`aiEnabled`, `reactivate`, `pauseFor`), y la de contactos `aiPaused`; `markRead`, envío manual y notas siguen.

## No se hace

- No hay servidor central, licencia ni proveedor de facturación (P4).
- No se cambia la forma del despacho ni el contrato de `/api/bot/*` cuando el módulo está activo; no se versiona nada nuevo.
- No se borran mensajes, conversaciones, historicos ni el conocimiento al deshabilitar.
- No se aplica la matriz de permisos 098 ni se tocan inventario, movimientos o devoluciones.

## Criterios de aceptación

| Criterio | Verificación prevista |
|---|---|
| C04-01 `off` veta, `on` exige comercial+activación, ausencia preserva lo activo y no activa a nadie más | `tests/unit/agente-modulo.test.ts` (pura) y prueba con Postgres desechable de migración/actualización |
| C04-02 solo propietario activa; admin/miembro no; activar no toca `agent_profile.enabled` | `tests/unit/agente-modulo.test.ts` + ruta `/api/settings/agent/activar` |
| C04-03 deshabilitado oculta navegación/Ajustes/guía/Resultados/panel y devuelve 404 | `tests/unit/nav.test.ts`, `onboarding-*.test.ts`, pruebas de rutas y smoke de app |
| C04-04 despachar/pendientes/red de seguridad/proveedor cortados; mensajes conservados; no se reenvían obsoletos | `tests/unit/agente-modulo-despacho.test.ts`, `red-de-seguridad.test.ts`, prueba de worker/outbox |
| C04-05 `/api/bot/*` y v1/MCP con formas y códigos intactos cuando activo | suite existente de bot, openapi, v1 y MCP; pruebas nuevas de 404 |

## Supuestos visibles

- «Responsable» se interpreta como el rol `owner` (propietario) del negocio; el `admin` no activa el módulo. Es reversible en `esResponsableDelNegocio` (`src/server/agent/modulo.ts`).
- `AGENTE_IA` ausente en una instalación que ya tenía `agent_profile.enabled=true` se considera activa por compatibilidad; el resto queda deshabilitado. `on` es obligatorio para activar nuevas organizaciones.
- El CLI es la única vía de habilitación comercial local; no hay ruta HTTP para que un miembro del negocio la cambie.
