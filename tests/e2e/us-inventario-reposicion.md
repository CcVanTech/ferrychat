# 088 — Ficha y reposición de Inventario

En una instancia **local de pruebas**, habilita `PEDIDOS=on`, aplica las
migraciones (incluida 0040) y usa una cuenta de esa instancia:

```bash
BASE_URL=http://localhost:3104 E2E_EMAIL=... E2E_PASSWORD=... pnpm e2e inventario-reposicion
```

El arnés usa Chromium de Playwright, crea un SKU único y no envía mensajes.
Recorrido y aceptación:

1. En Artículos → Lista, se crea un artículo agotado con mínimo 2 y precio
   de 10. El IVA nace «Sin definir»; «Personalizado» muestra su campo, rechaza
   `100,5` y calcula con `12,5`. Se guarda con 15 %: Lista y Tarjetas destacan
   USD 11.50 y debajo «Base USD 10.00 · IVA 15 %». El cajón muestra «Agotado» y
   permite editar la descripción; el valor actualizado se conserva. 12.5 %, 0 %
   y sin definir se reabren igual y el filtro los separa; a 375 px no hay
   desplazamiento horizontal (128).
2. En «Agotados», menú de fila → Reponer. El foco entra en el diálogo;
   Escape lo cierra y devuelve el foco al botón «⋯». Vuelve a abrirlo y
   elige Solo planificar. Guardar sin
   fecha muestra el error. Enviar `2026-02-30` por la API devuelve 422 y no cambia
   la ficha, el stock ni los movimientos.
3. Planificar el `2028-02-29` (se escribe en AAAA-MM-DD) muestra
   «Reposición: 29 feb, 2028». El filtro por `2028-03-01` oculta el artículo; el
   `2028-02-29` lo encuentra. El stock
   sigue en cero y no hay movimiento.
4. Registrar una llegada del `2028-03-02` con cantidad cero falla y conserva
   la fecha anterior. Con cantidad 2, el artículo queda en «Bajo stock»,
   con fecha 2 mar, 2028 en fila y cajón, existencia 2 y un único ajuste de +2.
