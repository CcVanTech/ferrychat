# 0016 — Delegar por operación, con permiso propio de delegación

- **Fecha:** 2026-12-30
- **Estado:** Propuesto
- **Decisores:** responsable del producto (pendiente de aceptar)

## Contexto

Los alcances de llaves y apps eran paquetes anchos. Se pide conceder operación por operación y que la propietaria decida qué puede delegar cada perfil, **aparte** de lo que puede hacer en el CRM, sin ampliar ni recortar credenciales ya emitidas.

## Decisión

- Un catálogo único de operaciones; el alcance consentido, la ruta v1 y la herramienta MCP se declaran ahí.
- Cada operación tiene un permiso `delegar.<operación>` en el catálogo de 098: reutiliza perfiles, excepciones y auditoría.
- Efectivo = concedido ∩ permisos vigentes ∩ delegación ∩ módulos, calculado en cada petición.
- Los alcances anteriores quedan como paquetes que se expanden a lo que ya permitían.
- Predefinidos delegan lo heredado; una migración de datos hace lo mismo con los personalizados. Lo nuevo nace apagado salvo dueña y Admin.

## Alternativas consideradas

- **Un solo permiso «conectar asistentes»** — no permite «puede verlo en el CRM pero no dárselo a un asistente».
- **Delegación por grupo** — menos casillas, pero obliga a entregar juntas lectura y escritura.
- **Mantener paquetes y sumar alcances sueltos** — dos modelos a la vez y lecturas generales forzosas.

## Consecuencias

- Equipo gana 29 permisos en ocho áreas «Asistentes · …».
- Cada operación nueva exige una entrada en el catálogo y decidir su delegación por defecto.
- Revertir la imagen deja sin efecto las credenciales de operaciones sueltas.
