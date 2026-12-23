# Rama: `feat/14-campanas` · Campañas simuladas (prototipo visible)

- Estado, fecha, responsable, SHA base y rama destino: integrado localmente en `feat/issue-14-tanda-1` sobre `08b9088` (commits `ee54d95`, `63ef39e` y `3014524`), sin push ni PR; 2026-12-23; equipo `coder`; destino `feat/issue-14-tanda-1`. Integración transversal de navegación: [spec 101](../../../../specs/101-navegacion-por-areas/spec.md).
- Issue, contrato y versión, IDs de criterios, spec y ADR: #14; [Campañas v1](../../campanas/contrato-v1.md); C01, C02, C12, C13, C14; [spec 100](../../../../specs/100-campanas-simuladas/spec.md); sin ADR.
- Antes → después; motivo y alternativa descartada: sin módulo → prototipo navegable en `/demo/campanas` (público independiente) y la misma simulación autenticada en `/campaigns` dentro de `AppShell`, con **Campañas** en Gestión comercial solo si `isMockEnabled()`. Descartado montar el prototipo con base de datos o duplicar el cascarón/tema.
- Desviación del plan: el plan pone `feat/14-campanas` tras 4.1 y 2.2; aquí se adelantó solo la simulación, sin esquema ni permisos. 4.1 y 4.2 siguen pendientes como producto. `plan.md` no se tocó.
- Adaptación 2026-12-23 (aprobada): casilla a la derecha solo en Campañas, marcas transitorias con aplicación explícita, «⋮» con acciones, teléfono ficticio, edición de segmentos desde el contacto y mensaje en la columna derecha. Antes la casilla era la propia inclusión; se cambió porque Cancelar habría alterado destinatarios.
- Referencias de solo lectura: `../14-seleccion-esquina` (sin commit; nada copiado ni importado), maqueta `seleccion-esquina-derecha.html` y `origin/ada/ferrychat-unificado` (`1eab246`, `clientes.tsx` y `laboratorio.tsx`). De Ada se toma nombre, teléfono, ciudad, búsqueda y acciones sobre filtrados; no el segmento único.
- Alcance excluido y decisiones pendientes: ver spec. Pendiente: tope y política de frecuencia definitivos, textos de plantilla, quién puede lanzar campañas.
- Datos y migración: ninguna. Solo `localStorage`; «Reiniciar demo» lo revierte. El historial de `/campaigns` y `/demo/campanas` comparte la misma clave ficticia del navegador, separada de los datos reales de la app.
- Entradas, salidas, errores, permisos, eventos y consumidores afectados: rutas `/demo/campanas` (pública) y `/campaigns` (sesión + `AppShell`), ambas 404 sin `isMockEnabled()` fuera de producción; sin API, evento ni permiso nuevo. Reutiliza el prototipo con `enShell` (sin `app-marco`, `app-escala`, `<main>` anidado ni botón de tema propio) y la señal clara de simulación. Menú: `appNavGroups` incorpora `campanas`/`agente` con el orden de [spec 101](../../../../specs/101-navegacion-por-areas/spec.md); Ajustes conserva el camino a Agente/IA para owner/admin; `AgentClient` refresca el layout al alternar el interruptor.

| Criterio | Dado / cuando / entonces | Prueba y evidencia | Resultado y fecha |
|---|---|---|---|
| C01/C14 | Contacto en dos audiencias / se eligen ambas / aparece una vez | `campanas-simulacion.test.ts` | Pasa 2026-12-23 |
| C02 | Destinatario elegido / se confirma / historial = vista previa | smoke 1440, 390 y 320 px | Pasa 2026-12-23 |
| C12 | Baja, sin consentimiento o frecuencia / se evalúa / excluido con motivo | unitarias | Pasa 2026-12-23 |
| C13 | Fuera de 24 h / plantilla u omitir / lo declarado | unitarias | Pasa 2026-12-23 |
| Sin envío | Recorrido completo / — / 0 peticiones a `/api` y 0 externas | smoke | Pasa 2026-12-23 |
| 404 | Sin mocks o producción / GET `/demo/campanas` y `/campaigns` / 404 | `campanas-simulacion.test.ts`, `campanas-ruta-app.test.ts` y HTTP en copia aislada (`next start` con `WA_MOCK_ENABLED=true`: `/campaigns` 404, `/demo/campanas` 404, `/login` 200) | Pasa 2026-12-23 |
| Esquina derecha | Marcar y salir / Cancelar o Escape / nada persistido cambia | `campanas-seleccion-esquina.test.ts` y smoke | Pasa 2026-12-23 |
| 44 px y sin mover | 1440, 390 y 320 px / marcar / misma geometría | smoke | Pasa 2026-12-23 |
| Ruta en app | Con sesión y mocks / `/campaigns` / dentro de `AppShell`, sin shell duplicado, con aviso de simulación | `campanas-ruta-app.test.ts` y verificación en vivo (26/26 checks, 1440/390, lateral/superior/móvil; incluye editor y Escape) | Pasa 2026-12-23 |
| Menú | Combinaciones de flags, IA y rol / orden y visibilidad / sin duplicar ni vaciar grupos | `nav.test.ts` | Pasa 2026-12-23 |

## Cierre

Gates, límites y capturas: [guion](../../../../tests/e2e/us-campanas-simuladas.md). Sin PR ni push. En copia aislada sin `.env` real: `typecheck`, `lint`, `test` (258 archivos, 2888 pasan, 6 omitidas) y `build` en verde; verificación en vivo final 26/26 checks (`/tmp/ferrychat-issue14-evidence`) con Postgres 16 Docker efímero. El commit `3014524` movió `/campaigns` a segmento propio con layout que comprueba `isMockEnabled()` antes de pedir sesión, corrigiendo el 307 que el layout `(app)` producía en producción sin sesión.
