# Informe de brechas — Issue #14, tanda 1 (2026-12-22)

> **Actualización posterior (2026-12-23):** ver el [cierre documental parcial de Fase 1](issue-14-fase-1.md) sobre la base `6ac14f3`. Este informe se conserva como histórico del 2026-12-22.

Verificado contra el código de `feat/issue-14-tanda-1`. `pnpm typecheck` y `vitest` (2686 pruebas) pasan; lint, build y e2e no se corrieron.

## Implementado en la rama
Códigos de descuento y columna Promo (094) · familias recursivas, íconos y Organización (093, 096) · seguimiento interno de cobro (095) · abonos (090) · envíos y etiquetas (092) · filtros de Pipeline por prioridad y origen (089) · directorio de contactos (091).

## Falta frente al issue #14 original
| Falta | Pregunta |
|---|---|
| Cédula/RUC y exportar contactos | 3, 10, 11 |
| Permisos del Miembro configurables (hoy solo owner/admin) | 10 |
| Laboratorio de segmentos y mensajes masivos | 1, 2, 12, 13, 14 |
| Resultados: canjes por código | 6, 7 |
| Pipeline: filtros por pago y «con saldo» | — |
| Contadores «Por enviar» / «Entregados hoy» | 15 |
| Avisos del recordatorio de cobro | 9 |

## Pendientes de proceso
- Casillas de #14 sin marcar; no hay PR.
- T3: el issue habla de 3 correcciones de la revisión independiente; no están escritas en el repo. Solo se verificó que la etiqueta no imprime nota ni saldo; falta una prueba que lo fije.
- Hay cambios sin commitear (UI de Pedidos/Envíos, e2e, `cambios-html`).
- Sin probar: impresión física, guardar Pagos y Etiquetas, anular abono con permiso, exportar Resultados.
- Existe `AGENTE` (PROV-05) sin marcador en código, por diseño.
