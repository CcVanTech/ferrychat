# Rama: `feat/14-privacidad` · Datos personales, consentimiento y estadísticas permitidas (2.3, C11)

- Estado, fecha, responsable, SHA base y rama destino: **propuesta, sin rama ni código**; 2026-12-23; responsable pendiente de asignar; base `0390a0eff21ba28aaf82c42731514b761337d384`; destino `feat/issue-14-tanda-1` (paso 2.3 del [plan](../plan.md)).
- Issue, contrato y versión, IDs de criterios, spec y ADR: #14; [contrato funcional v1](../contrato-v1.md) C11 y [decisiones](../decisiones.md) P11; [contrato de privacidad](../../privacidad/contrato-v1.md); criterios C11-01…C11-12; spec pendiente de crear; ADR propuesto «separación de identidad y estadísticas» (además del ADR 0005 de permisos, no relacionado).
- Antes → después; motivo y alternativa descartada: hoy solo existe eliminar conversación/contacto (026) con bloqueo si hay pedidos, PII en claro, sin consentimiento/baja, sin exportación de personas y métricas atadas a contactos. Después se propone inventario conciliado, cifrado selectivo, consentimiento/baja/supresión, exportación auditada, anonimización con pedidos y agregados anónimos. Descartado: borrar pedidos para poder borrar contactos o dejar accesos abiertos a cualquier miembro.
- Alcance excluido y decisiones pendientes: D-1 (retención legal y anonimización), D-2 (campos cifrados, clave, búsqueda), D-3 (permisos), D-4 (supresión con hash), D-5 (consentimiento válido), D-6 (exportación), D-7 (anonimización y Resultados), D-8 (retención Laboratorio/webhook), D-9 (estadísticas permitidas), D-10 (bandera). Depende de 2.1 (hoy parcial; D-4/D-5/D-10 abiertas).
- Datos y migración: propuesta aditiva (registros de consentimiento y baja/supresión, columnas cifradas `*_cipher/iv/tag`, hechos agregados sin identificadores); pendiente aprobar. Sin tocar la retención ya existente de `webhook_event` (7/30 días) ni pedidos/abonos; respaldos del operador quedan fuera de control del CRM.
- Entradas, salidas, errores, permisos, eventos y consumidores afectados: exportación de datos (permiso `datos.exportar` o `privacidad.exportar` según D-3), eliminación actual 026 más anonimización propuesta, eventos SSE sin PII tras borrar, `authorization_audit` para acciones sensibles, Resultados con cobertura explícita y agregados permitidos, y 4.1 Audiencias consumiendo consentimiento/baja/supresión. `/api/bot/*` sin cambio de contrato.

| Criterio | Dado / cuando / entonces | Prueba y evidencia | Resultado y fecha |
|---|---|---|---|
| C11-01, C11-02 | Inventario §1 conciliado con el esquema real; centinelas de secretos fuera de DTO, logs, SSE, exportación y auditoría | Prueba de inventario/escaneo (por escribir) | Sin ejecutar |
| C11-03, C11-06 | Exportación con permiso, alcance y auditoría; tras eliminar/anonimizar, agregados permitidos cuadran y no se venden métricas individuales incompletas | Unitarias/Postgres aislado (por escribir) | Sin ejecutar |
| C11-04, C11-05 | Eliminar hilo borra conversación, mensajes, adjuntos y ficha; contacto con pedidos se anonimiza o rechaza según D-1 sin identificadores enlazables | Postgres aislado + E2E (por escribir) | Sin ejecutar |
| C11-07, C11-09 | Consentimiento/baja registrados con finalidad, fecha, origen y actor; baja/supresión excluye en 4.1; importar no crea consentimiento por defecto | Unitarias/Postgres aislado (por escribir) | Sin ejecutar |
| C11-08 | Cifrado selectivo según D-2: sin claro en BD/log, lectura correcta, alteración falla GCM, búsquedas/joins intactos | Postgres aislado (por escribir) | Sin ejecutar |
| C11-10 | Purga de `webhook_event` 7/30 días con reloj controlado; límites de respaldos declarados | Unitarias (base existente) | Sin ejecutar |
| C11-11, C11-12 | Accesos por perfil con 2.1; actualización aditiva e idempotente con datos sin perder pedidos ni abonos | Postgres aislado/HTTP (por escribir) | Sin ejecutar |

## Cierre

Sin implementación: rama no creada, cero cambios de código, esquema, migraciones, rutas, pruebas o BD. Requiere aprobar el [contrato](../../privacidad/contrato-v1.md) y resolver D-1…D-10 (empezando por retención legal, cifrado y permisos); carril completo por tocar el modelo de datos y la exportación. No se modificó `plan.md`, `specs/README.md` ni archivos de otras ramas.


## Avance local 24/12/2026 (tramo acotado)

- Rama aislada `feat/14-privacidad-borrado`; base mergeada `8076e7b`. Se implementa lectura segura de pedidos cerrados sin identidad (sin migración ni ejecutor) y se amplía el ensayo sintético a 0054 con SQL real de servicios, métricas y rollback. Evaluador ajustado: borrador solo advierte; confirmado/preparando y saldo/devolución pendientes bloquean; permiso puro Propietario/Administrador con política respetando perfil comercial Admin, sin personalizados ni excepciones. ADR 0009 sigue propuesto; D-1/D-3/D-4/D-7/D-9 abiertas; sin UI, rutas, auditoría cableada, migración 0055 ni integración a rama común.
