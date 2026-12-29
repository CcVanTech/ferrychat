# 096 — Íconos opcionales en familias

Solo en un PostgreSQL 16 descartable con migraciones y una app local aislada,
`PEDIDOS=on`, con datos sintéticos y sin credenciales reales. El arnés registra
el primer dueño si no existe; para reusar una cuenta local usa `E2E_EMAIL` y
`E2E_PASSWORD`.

```sh
APP_BASE_URL=http://127.0.0.1:3097 E2E_FAMILIAS_ICONOS_SOLO_PRUEBA=1 \
  CAPTURAS_DIR=docs/evidencia/096 node scripts/e2e-familias-iconos.mjs
```

1. Abrir `/inventory?vista=organizacion`: Organización → Familias.
2. Crear cinco niveles con nombres únicos. En la raíz, «Ícono de lista», elegir
   «Martillo» y comprobar que las flechas del radiogroup cambian la selección.
   En las demás, «Sin ícono».
3. Editar la familia profunda, elegir «Taladro», guardar y recargar: el ícono
   de lista aparece junto al nombre en el árbol y en el selector de familia del
   alta de artículo (opción y control).
4. Editar la familia profunda, cambiar a «Emoji», buscar «pulgar», elegir
   «Pulgar arriba», guardar y recargar: el emoji persiste en el árbol, la API y
   la opción del selector del alta de artículo.
5. Editar la familia profunda, elegir «Sin ícono», guardar y recargar:
   `icon: null`, fallback de carpeta neutra en árbol y selector, sin reemplazar
   el nombre accesible de la acción.
6. En móvil (390 px) no hay desborde horizontal ni errores JS.

Las pruebas unitarias cubren la validación de claves/emojis y el render
accesible; `tests/postgres/inventario-familias-http.test.ts` cubre la API y la
persistencia sobre PostgreSQL 16.
