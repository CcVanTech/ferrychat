# US — Datos del cliente, CSV de contactos y nota de cobro (133)

Arnés: `scripts/e2e-datos-cliente.mjs` (app con `PEDIDOS=on` y mocks; `CAPTURAS_133` opcional).
Los permisos por perfil y por llave están en `tests/postgres/datos-cliente.test.ts`.

1. Contactos → «Nuevo contacto» con cédula, correo y ciudad; repetir la cédula en otro: avisa, con
   enlace, y lo crea igual.
2. Buscar por cédula: aparece, y el número no queda en la dirección ni en ninguna URL pedida.
3. Ficha → «Editar» con un correo inválido: error visible, no guarda.
4. «Exportar» con la búsqueda puesta: salen solo esas filas, con cédula y teléfono en texto.
5. «Importar» ese archivo con «Actualizar»: cero cambios. Con una celda vacía y otra mala: no borra
   y avisa.
6. Bandeja → «Datos del cliente»: guardar.
7. Pedido con saldo → Cobro: fecha y nota; editar la nota; «Quitar fecha» borra ambas.

Pendiente de una persona: abrir, editar y guardar el CSV en Excel en español y reimportarlo.
