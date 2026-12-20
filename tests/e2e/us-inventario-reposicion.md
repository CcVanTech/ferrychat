# 088 — Ficha y reposición de Inventario

En una instancia **local de pruebas**, habilita `PEDIDOS=on`, aplica las
migraciones (incluida 0040) y usa una cuenta de esa instancia:

```bash
BASE_URL=http://localhost:3104 E2E_EMAIL=... E2E_PASSWORD=... pnpm e2e inventario-reposicion
```

El arnés usa Chromium de Playwright, crea un SKU único y no envía mensajes.
Recorrido y aceptación:

1. En Artículos → Lista, se crea un artículo agotado con mínimo 2, precio
   de 10, IVA del 15 % y descripción. «Columnas» permite mostrar 10,00 sin
   IVA y 11,50 con IVA. Ocultar el precio base en Tabla no lo oculta en
   Lista; Tarjetas lo etiqueta «Sin IVA». El cajón muestra «Agotado» y
   permite editar la descripción; el valor actualizado se conserva.
2. En «Agotados», menú de fila → Reponer. El foco entra en el diálogo;
   Escape lo cierra y devuelve el foco al botón «⋯». Vuelve a abrirlo y
   elige Solo planificar. Guardar sin
   fecha muestra el error. Enviar 30/02 por la API devuelve 422 y no cambia
   la ficha, el stock ni los movimientos.
3. Planificar el 29/02/2028 muestra «Reposición: 29/02». El filtro por
   01/03/2028 oculta el artículo; el 29/02/2028 lo encuentra. El stock
   sigue en cero y no hay movimiento.
4. Registrar una llegada del 02/03/2028 con cantidad cero falla y conserva
   la fecha anterior. Con cantidad 2, el artículo queda en «Bajo stock»,
   con fecha 02/03 en fila y cajón, existencia 2 y un único ajuste de +2.
