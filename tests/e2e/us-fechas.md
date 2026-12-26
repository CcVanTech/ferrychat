# E2E — Fechas: entrada única y formato único (097)

Recorrido de UI sobre una instancia local de pruebas con `PEDIDOS=on` y
`WA_MOCK_ENABLED=true`, con la sesión del dueño en `E2E_EMAIL` / `E2E_PASSWORD`.
Arnés: `scripts/e2e-fechas.mjs` (`pnpm e2e fechas`).

## Guion

1. **Pedidos → filtro Personalizado.** El campo es texto numérico
   (`AAAA-MM-DD`), no un `input[type=date]`: teclear dígitos inserta los
   guiones, pegar una fecha ISO la enmascara, Retroceso sobre un guion borra el
   dígito anterior y `2026-02-30` marca `aria-invalid` con mensaje junto al
   campo sin emitir valor. El botón «Elegir fecha en el calendario» mide
   ≥ 44 px, abre el selector nativo desde el `date` oculto (`aria-hidden`,
   `tabindex="-1"`) y copia el ISO al texto. Tab pasa del texto al botón. El
   resumen aplicado usa «21 dic – 22 dic». A 390 px no hay scroll horizontal y
   el rango cabe en el viewport.
2. **Pedido → Entrega → Otra fecha.** Teclear `20261225` deja `2026-12-25`, la
   vista previa dice «25 dic» y al guardar el pedido conserva la fecha ISO.
3. **Inventario → Reponer.** Pegar `20261225` deja `2026-12-25`; `2026-02-30`
   queda inválida y no guarda (el servidor tampoco recibe fecha); la fecha
   válida se ve como «Reposición: 25 dic».
4. **Pipeline → Promociones.** Desde/hasta se teclean en `AAAA-MM-DD`; al crear
   el código, la vigencia se ve «25 dic → 5 ene, 2027» (el año solo se escribe
   si no es el actual).
5. **Cobro → Seguimiento.** Teclear `20261225` deja `2026-12-25`; `2026-02-30`
   invalida el campo y bloquea «Guardar fecha»; la fecha guardada se muestra
   «25 dic» con `datetime` ISO.
6. Sin errores de JavaScript en todo el recorrido.
