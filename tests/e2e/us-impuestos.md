# 099 — Impuestos por artículo

En una instancia sintética con `PEDIDOS=on`, inventario USD, un contacto y un dueño:

Arnés para una instancia efímera recién migrada y vacía:
`FISCAL_E2E_BASE=http://127.0.0.1:<puerto-dedicado> node scripts/e2e-impuestos.mjs`.
El arnés crea el dueño/miembro, contacto, artículos, pedidos y promoción sintéticos; no usar contra una instancia existente.
Para el caso real de aislamiento entre dos organizaciones requiere
`FISCAL_E2E_DATABASE_URL` de esa misma base efímera, con usuario `fiscal099` y nombre `e2e_fiscal_<número>`.

1. Crear dos artículos con precio base 100,00 y 50,00, IVA comercial 15 % y 0 %. En Inventario → artículo → Impuestos, guardar zona `America/Guayaquil` y periodos vigentes con tratamientos gravados de 15 % y 0 %. Recargar y comprobar persistencia. Intentar solapar fechas y comprobar rechazo sin perder lo guardado.
2. Crear pedido con ambos artículos, aplicar código de 10 %. Ver base neta 90,00 y 45,00, IVA 13,50 y total 148,50 en la estimación. Confirmar desde la revisión y comprobar la fotografía guardada.
3. Programar tarifa vigente 18 % para el primero sin cambiar IVA comercial. Un borrador equivalente muestra 151,20 estimados pero no puede confirmar (incluido POST directo). No se consume stock ni canje, ni cambia el histórico de 148,50. Si la tasa comercial se cambia explícitamente a 18 %, revisar de nuevo y confirmar el borrador en 151,20.
4. Intentar una edición con una revisión vencida o como miembro, acceder a un artículo de otro tenant y confirmar con un token viejo. Verificar 409, 403 y 404 según el caso. Con todo sin configurar, un pedido anterior sigue confirmándose sin token fiscal.
