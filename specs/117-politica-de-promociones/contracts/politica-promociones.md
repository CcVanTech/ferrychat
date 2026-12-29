# Contrato interno — Política de promociones 117

- **Entrada HTTP vigente de pedidos sin cambio de forma:** `/api/orders/[id]/promo` sigue aceptando `{code}`; `/api/orders/[id]/confirm` sigue aceptando `{promoToken, fiscalToken}`. Un resultado 117 que requiera revisión responde 409 `promo_requiere_revision` con `promo`; bajo costo responde 409 `promo_requiere_autorizacion` sin revelar costo.
- **Vista previa:** `PromoPreviewDto` conserva campos existentes; `previewToken` es la huella material de la política (incluye ganadores, descuentos y señal booleana de costo, nunca el importe del costo).
- **Confirmación:** valida token contra la cotización vigente, stock, configuración fiscal, cupos globales y por cliente con bloqueos; escribe un `promo_award` por promoción ganadora y conserva `promo_redemption` para legados. Cancelar/volver a borrador libera una sola vez.
- **Pendiente contrato UI:** exponer configuración de automáticas/manuales (origen, fijo global/por línea, mínimo, límite por cliente, categorías/exclusiones, fechas obligatorias para nuevas), presentar múltiples ganadores/descartes y aprobar ventas bajo costo con auditoría.
