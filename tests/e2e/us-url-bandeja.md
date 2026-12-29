# 103 — La dirección de la Bandeja

Guion de `scripts/e2e-url-bandeja.mjs` (spec `specs/103-url-bandeja/`). Recorre
1440 y 390 px contra la app en desarrollo (los mocks no existen en producción)
con `PEDIDOS=on`, `WA_MOCK_ENABLED=true` y `META_GRAPH_BASE_URL` al wa-mock.

```bash
APP_BASE_URL=http://localhost:3000 pnpm e2e url-bandeja
E2E_PEDIDOS_APAGADO=1 pnpm e2e url-bandeja   # con la app arrancada sin PEDIDOS, sobre la misma base
```

## Criterios

- Elegir escribe `?conversation=`; volver (móvil) y eliminar lo quitan; se
  conservan otros parámetros.
- Abrir un detalle escribe `#pedido=`; lista, Detalles, cerrar panel, «Nuevo
  pedido» y cambiar de conversación lo quitan; reabrir lo repone.
- El único pedido en curso se refleja cuando se ve.
- Recargar y abrir el enlace restauran todo sin reescribir la preferencia; solo
  `conversation` no abre nada; editar y vaciar el hash responden.
- Pedido inexistente, ajeno o malformado; conversación inexistente; comprobación
  lenta que no salta; refresco por SSE sin saltos.
- `?contact=` y el evento de los avisos del sistema siguen abriendo el chat.
- Sin `PEDIDOS`, el hash se ignora y no se piden pedidos.
