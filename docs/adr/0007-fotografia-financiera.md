# 0007 — Fotografía financiera por confirmación y precedencia del descuento

**Fecha:** 2026-12-23 · **Estado:** Propuesto · **Decisores:** responsable de producto; contador para F-01–F-07.

## Contexto

C03/C07 requieren vigencias y conservar importes. 094 ya reparte descuentos antes de IVA; un borrador puede cambiar antes de confirmar. El contador todavía no ha aprobado el método fiscal, ni hay autoridad para cambiar el monto a cobrar.

## Decisión

El reparto de 094 precede a la estimación 099. El estimador coteja, nunca sobreescribe, las tasas e importes comerciales. Con configuración explícita se exige revisión vigente y concordancia; sin ella la venta mantiene su camino anterior. La fotografía, versionada y autosuficiente, se escribe una vez por ciclo junto al evento de confirmación. Lectores históricos usan el JSON guardado, no precios ni vigencias actuales. La zona se elige a nivel negocio, la clave inicialmente es propia de cada artículo.

## Alternativas consideradas

- Recalcular al reimprimir: cambia documentos ante una corrección del catálogo.
- Una sola foto en el pedido: perdería ciclos al reabrir y volver a confirmar.
- Dar autoridad a 099 o inferir exento en históricos: escondería una decisión contable y podría cambiar cuánto se cobra.
- Catálogo compartido de claves y exclusión SQL: valioso para administración masiva. Pospuesto; la lista por artículo permite guardar programación y validación atómica sin DDL manual ni cambios colaterales.

## Consecuencias

La apertura de un nuevo ciclo no modifica el anterior. La programación que difiera de 080/094 puede revisarse pero bloquea confirmar un pedido configurado. Para convertir 099 en autoridad hace falta aprobar F-01–F-07 y versionar si cambia la matemática. Migración aditiva sin backfill; revertir el código conserva datos. Los consumidores de impresión/devolución conservan los importes actuales; futuras extensiones pueden leer la foto sin recalcular.
