# Rama: `feat/14-devoluciones` · Devoluciones manuales parciales y totales (2.4, C05)

- Estado, fecha, responsable, SHA base y rama destino: **propuesta, sin rama ni código**; 2026-12-23; responsable pendiente de asignar; base `0390a0eff21ba28aaf82c42731514b761337d384`; destino `feat/issue-14-tanda-1` (paso 2.4 del [plan](../plan.md)).
- Issue, contrato y versión, IDs de criterios, spec y ADR: #14; [contrato funcional v1](../contrato-v1.md) C05 y [decisiones](../decisiones.md) P5; [contrato de devoluciones](../../devoluciones/contrato-v1.md); criterios C05-01…C05-11; spec pendiente de crear (toca modelo de datos y API interna; sin contrato público); ADR de fotografía financiera pendiente.
- Antes → después; motivo y alternativa descartada: hoy cancelar solo avisa «la devolución se hace por fuera» y no registra nada (solo `abonadoAlCancelarMinor`); después cada devolución manual parcial o total queda registrada con importe, fecha, responsable y motivo, con estado derivado, sin borrar abonos ni tocar stock. Descartado: borrar/anular abonos para «cuadrar» saldos o prometer devolución automática.
- Alcance excluido y decisiones pendientes: devoluciones de pedidos entregados y reingreso de mercancía/stock (D-1, D-2), corrección de devoluciones (D-3), presentación por perfil (D-4), permisos iniciales (D-5), método/referencia (D-6). Depende de 2.1 (hoy parcial; D-4/D-5/D-10 abiertas) y del cierre de T3.
- Datos y migración: nueva tabla de devoluciones con FK del pedido y unicidad parcial `(order_id, idempotency_key)`; valor aditivo en `order_change_event.kind` (`devolucion_registrada`, y `devolucion_anulada` solo si D-3 lo aprueba); migración aditiva generada con Drizzle, sin tocar `order_payment`, `order_status_event` ni `inventory_movement`. Instalaciones existentes: sin datos previos que migrar; reversión = borrar la rama (la tabla nueva queda vacía).
- Entradas, salidas, errores, permisos, eventos y consumidores afectados: `POST /api/orders/:id/refunds` (propuesta) y campos `order.devolucion`/`refunds` en detalle y lista; errores 401/403/404/409/422 tipados; permiso propuesto `devoluciones.registrar` (catálogo 098 aún sin la clave; provisional `canConfigure` como `abonos.anular`); evento de hilo sin importe ni motivo; auditoría de 2.1; `/api/bot/*` sin cambio de forma mientras no se decida (D-4); UI en pestaña Cobro y resumen en Pedidos.

| Criterio | Dado / cuando / entonces | Prueba y evidencia | Resultado y fecha |
|---|---|---|---|
| C05-01, C05-04, C05-11 | Cancelado con 50 abonados / devolución de 20 deja 30 pendientes y estado «Devolución parcial»; devolver 30 completa «Devuelto»; devolver 31 se rechaza | Unitarias/Postgres aislado (por escribir) | Sin ejecutar |
| C05-02, C05-03 | Mismo reintento con igual clave y datos / devuelve el original sin duplicar; misma clave con otros datos / 409 `clave_reutilizada` | Postgres aislado (por escribir) | Sin ejecutar |
| C05-05 | Dos devoluciones simultáneas de 20 con por devolver 30 / solo una se registra; la otra 409 | Postgres aislado con concurrencia (por escribir) | Sin ejecutar |
| C05-06 | Devolución registrada / pedido, totales, impuestos, abonos, stock y movimientos no cambian | Unitarias/Postgres aislado (por escribir) | Sin ejecutar |
| C05-07 | Borrador, confirmado, preparando o entregado / POST refunds / 409; sin sesión 401; con sesión y `PEDIDOS` apagado / 404 | E2E/HTTP con app viva y mocks (por escribir) | Sin ejecutar |
| C05-08 | Anular abono que dejaría activos < devueltos / 409 `devolucion_activa`; anulación válida sigue como hoy | Postgres aislado (por escribir) | Sin ejecutar |
| C05-09, C05-10 | Devolución / evento de hilo sin importe ni motivo y auditoría sin PII; sin permiso 403 sin efectos; otra organización 404 | Unitarias/HTTP (por escribir) | Sin ejecutar |

## Cierre

Sin implementación: rama no creada, cero cambios de código, esquema, migraciones, rutas, pruebas o BD. Requiere aprobar el [contrato](../../devoluciones/contrato-v1.md) y resolver D-1…D-7 (al menos permisos y alcance) antes de programar; luego completar `spec.md → plan.md → tasks.md → implementación` por tocar el modelo de datos. No se modificó `plan.md`, `specs/README.md` ni archivos de otras ramas.
