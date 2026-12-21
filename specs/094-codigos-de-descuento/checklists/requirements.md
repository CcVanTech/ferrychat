# Checklist de calidad — 094 Códigos de descuento

**Fecha**: 2026-12-21 · **Artefactos**: [especificación](../spec.md) · [guion](../pruebas.md)

## Calidad y cobertura

- [x] Historias, requisitos, criterios medibles y entidades describen resultados de negocio; no prescriben esquema, algoritmo de concurrencia ni API.
- [x] Alcance aprobado separado de decisiones pendientes y exclusiones (#8, #18, métricas).
- [x] Criterios comprobables para selección recursiva, precio antes de IVA, canje/revisión, reversión y abonos, histórico, roles, aislamiento y bandera.
- [x] El guion incluye caminos feliz e infeliz, ramas profundas/altas posteriores, último cupo, reintentos, IVA mixto y centavos.
- [x] Dependencia de Familias declarada como contrato por acordar, no como capacidad ya entregada.
- [x] Referencia del PR #11 contrastada sin reutilizar código, SQL ni pruebas ejecutables.

## Preparación para la siguiente fase

- [x] Carril constitucional de ciclo completo declarado; esta entrega solo cubre `specify`.
- [ ] Producto y responsable fiscal han cerrado las políticas A-01–A-07 que afectan a la aceptación.
- [ ] Responsables de Familias y Promociones han acordado el contrato y bordes de archivo/baja.
- [ ] La futura fase `plan` ha pasado la puerta constitucional antes y después del diseño. Lint, tipos, build, pruebas y verificación en vivo corresponden a la futura implementación y no se realizaron en esta entrega documental.

**Siguiente paso**: revisar las decisiones abiertas y validar el contrato de Familias antes de cerrar el plan de implementación. Para herramientas de Spec Kit, apuntar explícitamente a `SPECIFY_FEATURE_DIRECTORY=specs/094-codigos-de-descuento`; esta entrega no cambia los metadatos compartidos ni el índice.
