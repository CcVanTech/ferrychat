# E2E — Devoluciones manuales en Cobro (109 / C05)

Guion de aceptación de la sección reutilizable de Devoluciones y de su futura integración. **Estado:** guion escrito antes del backend; el arnés ejecutable (`scripts/e2e-devoluciones.mjs`, pendiente de etapa 2) y las rutas `/api/orders/:id/refunds*` aún no existen. Mientras tanto la sección se prueba con `tests/unit/devoluciones-ui.test.ts`; este guion se corre cuando 109 etapa 2 esté integrada.

Spec: [109 — Devoluciones manuales](../../specs/109-devoluciones-manuales/spec.md) · Contrato: [contrato-v1](../../docs/contratos/devoluciones/contrato-v1.md) · Contrato técnico: [contracts/devoluciones.md](../../specs/109-devoluciones-manuales/contracts/devoluciones.md).

## Precondición

- Instancia de prueba desechable con `PEDIDOS=on`, `WA_MOCK_ENABLED=true`, `META_GRAPH_BASE_URL` → wa-mock de la propia app y base recién migrada. Sin datos reales: contactos, folios, motivos y referencias sintéticos con sufijo por corrida.
- Playwright con Chromium para la UI; `fetch`/API para las verificaciones de contrato y concurrencia. Ejecutar en puerto de prueba (no 3100).
- Crear un pedido confirmado de un artículo con stock inicial 5, total `100.00`; registrar abono de `50.00` (método Efectivo) y cancelar el pedido. Comprobar antes de la UI:
  - el pedido queda `cancelado`, el abono de 50 sigue activo y el stock se repone a 5 con **un** movimiento `cancelacion` (`+` cantidad);
  - no existe aún ninguna devolución ni evento de devolución;
  - `order_payment` conserva el abono (no se borra ni anula).

## D1 — Resumen y permisos (D4 provisional)

1. Como **owner/admin**, en la pestaña **Cobro** del pedido cancelado aparece la sección **«Devoluciones»** con chip **«Devolución pendiente»**, **Devuelto `$0.00`** y **Por devolver `$50.00`**. El texto aclara que es registro manual y que **no anula abonos, no modifica el cobro, el stock ni los totales**.
2. Como **member** (sesión real o vista con rol member), la sección muestra el mismo resumen (`Devolución pendiente`, Devuelto, Por devolver) y el aviso de que solo dueño o administrador registra y ve el detalle. **No** se ven botones «Registrar devolución»/«Anular devolución», ni motivos, referencias, actores ni la lista de devoluciones.
3. Un pedido en `borrador`, `confirmado`, `preparando` o `entregado` **no** muestra la sección aunque tenga abonos. Un cancelado sin abonos ni devoluciones tampoco la pinta.
4. En la sección nunca aparece la promesa de transferir, devolver automáticamente ni reembolsar; el texto dice que el CRM no mueve dinero. Las acciones se llaman **«Registrar devolución»** y **«Anular devolución»**, nunca «Anular abono».

## D2 — Alta parcial: 50 − 20 = 30

5. Owner/admin pulsa **Registrar devolución**: se abre un diálogo modal titulado «Registrar devolución» con el folio, el máximo por devolver (`$50.00`) y los campos Importe, Método, Motivo y Referencia (opcional). El foco entra en Importe; Tab recorre los campos y los botones sin escapar del diálogo; Escape/Volver cierran y devuelven el foco al botón que abrió.
6. Errores de validación sin llamar al callback ni crear nada:
   - Importe vacío/0/negativo/`1.234`: error junto al campo Importe, `aria-invalid=true`, foco en Importe, `role="alert"`.
   - Motivo vacío: error en Motivo con foco allí.
   - Método inválido (si se fuerza) o texto extra: rechazo de validación, sin envío.
7. Con Importe `20`, Método Efectivo, Motivo `Producto dañado` y Referencia `NC-1`, pulsar **Confirmar devolución**. El callback recibe `{ amountMinor: 2000, method: "efectivo", reason: "Producto dañado", reference: "NC-1", idempotencyKey }` (clave no vacía); no hay llamada `fetch` desde la sección: la hace el contenedor.
8. Tras el éxito, sin recargar la página (actualización de datos del contenedor): chip **«Devolución parcial»**, **Devuelto `$20.00`**, **Por devolver `$30.00`**; aviso `role="status"`; en la lista aparece `$20.00 · Efectivo`, fecha/hora, actor, «Motivo: Producto dañado», «Referencia: NC-1» y botón **Anular devolución**.
9. El abono de 50 sigue activo; `order_payment` y el estado de cobro (Pagado/Abonado/Saldo) no cambian; el stock sigue en 5 y no hay movimiento nuevo de inventario. En el hilo aparece `devolucion_registrada` con folio y acción, **sin** importe, método, motivo ni referencia. Auditoría `devolucion.registrar` sin importes, motivos, referencias ni PII.

## D3 — Exceso 31 rechazado y total exacto

10. Con 30 por devolver, intentar registrar `31`: error «El importe supera lo que queda por devolver.» en Importe, con foco; no se crea fila, no hay evento nuevo y el resumen sigue en 20/30. Por API, `POST /api/orders/:id/refunds` con `amountMinor: 3100` → `409 supera_por_devolver` sin cambios.
11. Registrar `30` restantes: resumen **«Devuelto»**, Devuelto `$50.00`, Por devolver `$0.00`; el botón **Registrar devolución** desaparece; la lista conserva las dos devoluciones y **Anular devolución** sigue disponible en cada activa. Por API, otra alta → `409 devuelto`.

## D4 — Reintento idempotente y cambio de payload

12. Simular fallo de red tras enviar el alta de 20 (el servidor la aplicó pero la respuesta se perdió). Reintentar en el mismo diálogo con el mismo importe/método/motivo/referencia reutiliza **la misma `Idempotency-Key`** y el servidor devuelve `200 { created:false }`; total y evento no se duplican. Si se cambia cualquier dato (importe, método, motivo o referencia), la siguiente petición lleva **una clave nueva**; con la misma clave y otro payload la API responde `409 clave_reutilizada` sin cambios.
13. Cerrar y reabrir el diálogo tras un error mantiene la clave solo si el payload es el mismo; tras un éxito se limpia (una devolución nueva del mismo importe/motivo usa clave nueva). Misma comprobación por API: reintento con la misma clave y datos devuelve la fila original aunque después se anule; misma clave con distinto importe/método/motivo/referencia → `409 clave_reutilizada`.

## D5 — Concurrencia (Postgres aislado + API)

14. Partiendo de un cancelado con 50 abonados y 30 por devolver (20 ya devueltos), lanzar dos `POST /api/orders/:id/refunds` simultáneos de `20` con claves distintas: exactamente uno `201`, el otro `409 supera_por_devolver`; total devuelto 40, por devolver 10; un solo evento/auditoría de alta. Repetir con la misma clave y mismo payload simultáneos: ambos `2xx`, una sola fila y `created:false` en el perdedor (o 409 según contrato de carrera, nunca dos filas).

## D6 — Anulación auditada y recálculo

15. Sobre la devolución de 20 activa, pulsar **Anular devolución**: se abre el diálogo de confirmación con importe/método, el aviso de que **se conserva la fila anulada, no se borra, no se anula el abono y no cambia el cobro**, y el campo Motivo obligatorio. Escape/Volver cancelan sin cambios.
16. Motivo vacío → error con foco en Motivo. Con motivo `Error de captura` y **Anular devolución** (botón destructivo): callback `onAnular({ refundId, reason, idempotencyKey })`; la fila permanece en la lista con importe tachado, «Anulada», motivo/fecha/actor de anulación y sin botón «Anular devolución»; el resumen pasa a **«Devolución pendiente»**, Devuelto `$0.00`, Por devolver `$50.00` (recalculado); evento `devolucion_anulada` sin motivo/importe en el hilo; auditoría `devolucion.anular` sin PII ni importes.
17. Reintento idempotente de la anulación con la misma clave y motivo → `200 { created:false }`, sin segundo evento. Misma clave con otro motivo → `409 clave_reutilizada`. Anular la misma devolución sin la clave coincidente u otra clave → `409 devolucion_anulada`. La fila nunca se edita ni se borra; no hay endpoint DELETE.
18. Reutilizar una clave de anulación en otra devolución del pedido → `409 clave_reutilizada` (índice único parcial). Tras anular la devolución de 20, registrar de nuevo 20 debe crear una fila nueva con clave nueva y resumen parcial 20/30.

## D7 — Proteger anularAbono y demás estados

19. Con devolución activa de 20 sobre abono único de 50, intentar anular el abono en Cobro → `409 devolucion_activa`; el abono sigue activo y el pedido cancelado. Anular primero la devolución (devuelto 0) y luego el abono sí funciona como hoy (`abono_anulado` una sola vez; luego el pedido puede reabrirse a borrador).
20. Con dos abonos 30+20 y devolución activa de 20, anular el abono de 20 deja activos 30 ≥ 20: se permite; anular el de 30 con devolución activa de 20 deja 20 ≥ 20: se permite; con devolución de 21 se rechaza. Reintentar anular un abono ya anulado → `409 abono_anulado` como hoy.
21. Altas en estados no elegibles → `409 estado_sin_devolucion`; sin sesión `401`; member `403`; recurso de otra organización o `PEDIDOS` apagado → `404`. Nada de esto modifica stock, movimientos, totales ni abonos.

## D8 — Móvil, teclado, foco y temas

22. A 390 px de ancho, la sección y los diálogos no desbordan horizontalmente; los botones de registrar, anular, confirmar y volver miden al menos 44 px de alto; los campos son utilizables con teclado y el modal permite scroll interno si el teclado reduce el alto.
23. En claro y oscuro, textos y chips usan tokens del tema (sin colores cableados), el error es legible y no depende solo del color; `aria-describedby` enlaza el campo con el error y `role="alert"` se anuncia.
24. Recorrido completo solo con teclado: abrir alta → completar campos → confirmar → foco vuelve al botón de origen (o al resumen/acción vigente tras actualizar); abrir anulación → Escape cancela y devuelve foco; error de validación mueve el foco al campo/alerta; tras éxito el aviso `role="status"` se anuncia sin mover el foco fuera del flujo.

## Límites de este guion

- La sección de etapa 1 es presentacional: no guarda estado de negocio ni actualiza `devoluciones` por sí sola; el contenedor debe refrescar los datos tras el callback exitoso. Si el contenedor no actualiza, la UI seguirá mostrando los datos anteriores aunque el backend haya registrado la devolución.
- Sin backend de etapa 2, los pasos 10–21 se validan cuando existan `order_refund`, el servicio, las rutas y el arnés; hasta entonces solo el motor puro y la sección se verifican con `tests/unit/devoluciones.test.ts` y `tests/unit/devoluciones-ui.test.ts`.
- Fechas finales, textos de D-4 y visibilidad por perfil pueden ajustarse al integrar; los textos sensibles nunca se muestran a quien no tenga permiso.
