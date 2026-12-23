# Rama: feat/14-url-bandeja · La dirección refleja conversación y pedido

- Estado, fecha, responsable, SHA base y rama destino: implementada, sin commit · 2026-12-23 · agente `coder` · base 350dd72 · `feat/issue-14-tanda-1` (avanzó a 3014524; sin integrar).
- Issue, contrato y versión, IDs de criterios, spec y ADR: issue 14 · `specs/103-url-bandeja/spec.md` · sin ADR.
- Antes → después; motivo y alternativa descartada: la dirección solo se leía → se escribe y restaura. Descartado: `pushState` (llenaría el historial).
- Alcance excluido y decisiones pendientes: sin historial atrás/adelante. La apertura automática del único pedido sí se refleja.
- Datos y migración: ninguna.
- Entradas, salidas, errores, permisos, eventos y consumidores afectados: entrada `?conversation=`, `?contact=`, `#pedido=`; lectura de `GET /api/orders/{id}` para validar el enlace; sin cambios de API ni permisos.

| Criterio | Dado / cuando / entonces | Prueba y evidencia | Resultado y fecha |
|---|---|---|---|
| 1–4 | Ver `tests/e2e/us-url-bandeja.md`, a 1440 y 390 px | `pnpm e2e url-bandeja` | 80/80, 2026-12-23 |
| 4 (sin `PEDIDOS`) | El hash se ignora | `E2E_PEDIDOS_APAGADO=1 pnpm e2e url-bandeja` | 6/6, 2026-12-23 |
| 5 | Pedidos y Contactos sin cambios | `pnpm e2e pedidos` | 171/171, 2026-12-23 |
| Lógica pura | Leer y armar la dirección | `tests/unit/url-bandeja.test.ts` | Pasa, 2026-12-23 |

## Cierre

Cambios reales frente al plan, límites conocidos, comandos ejecutados, PR, SHA integrado y versión que sustituye a esta si aplica: sin PR ni commit. Al integrar 3014524 no hay archivos en común con `panel-pedidos-{nuevo,detalle}.tsx`, `renglones-pedido.tsx` ni `cajon-detalle.tsx`.
