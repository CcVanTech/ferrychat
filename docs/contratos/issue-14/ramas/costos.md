# Rama `costos` (3.2 / C06b)

- **Base:** `a41d6ca` (merge de `feat/14-consentimiento`; migración previa `0051`).
- **Spec:** [115](../../../../specs/115-costos-por-articulo/spec.md) (`spec`, `plan`, `tasks`, `data-model`).
- **Diferencia respecto de v1:** implementa C06b con costo unitario opcional, margen estimado y congelado en la línea al confirmar; deja fuera margen en Resultados y costo en CSV de import/export. La autorización por venta a pérdida queda pendiente (PROV-02/098).
- **Permisos:** clave nueva `inventario.costos` (Admin por defecto y delegable; propietario siempre). Sin política aplicada: solo `owner` y `admin`.
- **Migración:** aditiva `0052` generada con `pnpm db:generate`.
