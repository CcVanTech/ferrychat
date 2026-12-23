# Rama: `feat/14-campanas` · Campañas simuladas (prototipo visible)

- Estado, fecha, responsable, SHA base y rama destino: implementado sin commit ni integración; 2026-12-23; equipo C; base `350dd72`; destino `feat/issue-14-tanda-1`. Worktree `../14-campanas`.
- Issue, contrato y versión, IDs de criterios, spec y ADR: #14; [Campañas v1](../../campanas/contrato-v1.md); C01, C02, C12, C13, C14; [spec 100](../../../../specs/100-campanas-simuladas/spec.md); sin ADR.
- Antes → después; motivo y alternativa descartada: sin módulo → prototipo navegable en `/demo/campanas`, priorizado para mostrarlo a Christian. Descartado integrarlo en `(app)` con base de datos.
- Desviación del plan: el plan pone `feat/14-campanas` tras 4.1 y 2.2; aquí se adelantó solo el prototipo, sin esquema ni permisos. 4.1 y 4.2 siguen pendientes como producto. `plan.md` no se tocó.
- Adaptación 2026-12-23 (aprobada): casilla a la derecha solo en Campañas, marcas transitorias con aplicación explícita, «⋮» con acciones, teléfono ficticio, edición de segmentos desde el contacto y mensaje en la columna derecha. Antes la casilla era la propia inclusión; se cambió porque Cancelar habría alterado destinatarios.
- Referencias de solo lectura: `../14-seleccion-esquina` (sin commit; nada copiado ni importado), maqueta `seleccion-esquina-derecha.html` y `origin/ada/ferrychat-unificado` (`1eab246`, `clientes.tsx` y `laboratorio.tsx`). De Ada se toma nombre, teléfono, ciudad, búsqueda y acciones sobre filtrados; no el segmento único.
- Alcance excluido y decisiones pendientes: ver spec. Pendiente: tope y política de frecuencia definitivos, textos de plantilla, quién puede lanzar campañas.
- Datos y migración: ninguna. Solo `localStorage`; «Reiniciar demo» lo revierte.
- Entradas, salidas, errores, permisos, eventos y consumidores afectados: ruta nueva bajo mocks; ninguna API, evento ni permiso. Reutiliza sin modificar `SeleccionDeTarjeta`, `CasillaSeleccion`, `DialogoModal` y `MenuFlotante` (este último con un reintento de foco local). Único archivo existente modificado: `tests/unit/tarjeta-lista.test.ts` (una línea: la tarjeta de contacto, seleccionable, usa `.tarjeta-lista`).

| Criterio | Dado / cuando / entonces | Prueba y evidencia | Resultado y fecha |
|---|---|---|---|
| C01/C14 | Contacto en dos audiencias / se eligen ambas / aparece una vez | `campanas-simulacion.test.ts` | Pasa 2026-12-23 |
| C02 | Destinatario elegido / se confirma / historial = vista previa | smoke 1440, 390 y 320 px | Pasa 2026-12-23 |
| C12 | Baja, sin consentimiento o frecuencia / se evalúa / excluido con motivo | unitarias | Pasa 2026-12-23 |
| C13 | Fuera de 24 h / plantilla u omitir / lo declarado | unitarias | Pasa 2026-12-23 |
| Sin envío | Recorrido completo / — / 0 peticiones a `/api` y 0 externas | smoke | Pasa 2026-12-23 |
| 404 | Sin mocks o producción / GET / 404 | unitarias y HTTP | Pasa 2026-12-23 |
| Esquina derecha | Marcar y salir / Cancelar o Escape / nada persistido cambia | `campanas-seleccion-esquina.test.ts` y smoke | Pasa 2026-12-23 |
| 44 px y sin mover | 1440, 390 y 320 px / marcar / misma geometría | smoke | Pasa 2026-12-23 |

## Cierre

Gates, límites y capturas: [guion](../../../../tests/e2e/us-campanas-simuladas.md). Sin PR ni SHA integrado. Verificación independiente pendiente.
