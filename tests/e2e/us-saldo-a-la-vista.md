# 134 — Saldo pendiente a la vista

Arnés: `scripts/e2e-saldo-a-la-vista.mjs` (`pnpm e2e saldo-a-la-vista`), app con
mocks y `PEDIDOS=on`. Capturas con datos ficticios en `E2E_CAPTURAS_SALDOS`.

1. Cliente con un pedido confirmado de $75.00 y otro cliente sin pedidos: solo
   el primero lleva «Debe $75.00»; su conversación muestra la franja con folio.
2. «Registrar abono» en la franja abre ese pedido en Cobro. Abonar $25 deja
   $50.00 en la lista y la franja; anular el abono vuelve a $75.00.
3. Con dos pedidos la franja dice «2 pedidos» y deja elegir cuál.
4. Un pedido cancelado deja de contar.
5. La tarjeta del Pipeline lleva la misma etiqueta.
6. **Infeliz:** si la lectura falla se avisa, desaparecen los importes (no se
   muestra «sin deuda» ni un dato viejo) y «Reintentar» los recupera.
7. A 375 px, claro y oscuro: sin desplazamiento horizontal, franja de 64 px o
   menos, botón de 44 px y abre Cobro.
8. Pagado del todo: ni etiqueta ni franja.
