# Plan 114 — Consentimiento promocional

[Spec](spec.md) · [Modelo](data-model.md) · [Tareas](tasks.md) · [Matriz](../../docs/contratos/permisos/matriz-permisos.md)

**Puerta constitucional (antes del diseño):** acotar datos y permisos, trabajar en Postgres sin dependencias externas, y verificar en una instancia desechable.

**Diseño:** regla pura compartida por lectura y evaluación; servicio de solo inserción; GET/POST de sesión en `/api/contacts/:id/consentimiento` con permisos `contactos.ver`/`contactos.editar`. El historial muestra ambos tiempos y el autor registrado. La ficha reutiliza controles del CRM. No se amplían las API públicas.

Esta ruta nueva aplica permisos efectivos incluso si el operador aún no aplicó la política general; la compatibilidad de las rutas anteriores no cambia.

**Puerta constitucional (tras el diseño):** consultas acotadas con `scoped()` y vínculo organizacional verificado en la transacción de alta; idempotencia atómica con índice único; historial sin difusión por SSE, sin documentos ni dependencias; D-5 queda abierta. No se modifica la importación, el flujo de borrado existente ni ningún canal.
