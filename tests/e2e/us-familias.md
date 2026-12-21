# 093 — Organización y familias de Inventario

Solo en un PostgreSQL 16 descartable con migraciones y una app local aislada, `PEDIDOS=on`,
sin conectar WhatsApp real. La prueba crea datos QA. En una instalación vacía el arnés
registra el primer dueño; para reusar una cuenta local usa `E2E_EMAIL` y `E2E_PASSWORD`.

```sh
APP_BASE_URL=http://127.0.0.1:3096 E2E_FAMILIAS_SOLO_PRUEBA=1 \
  CAPTURAS_DIR=docs/evidencia/093 node scripts/e2e-familias.mjs
```

1. Abrir `/inventory?vista=categorias`: está en Organización → Categorías. La flecha izquierda lleva a Familias.
2. Crear cinco niveles, plegar y desplegar la raíz con Enter. En móvil las rutas completas y acciones no desbordan.
3. Crear un artículo en el quinto nivel. Desde Organización elegir la raíz: muestra solo lo de su rama una vez, incluido el artículo profundo. Abrirlo y leer la ruta entera.
4. En Editar, elegir una rama intermedia. Intentar cerrar sin guardar: aparece la protección del borrador. Volver, guardar y confirmar la asignación.
5. Editar la raíz: ni ella ni sus descendientes son candidatos a familia superior. Al eliminar, revisar los conteos, intentar seguir sin destino (botón deshabilitado) y elegir una familia externa. Si se asigna otro artículo antes de confirmar, revisar el conteo nuevo y volver a elegir destino. El artículo aparece en el destino, con la misma existencia.
6. Las pruebas en `tests/postgres/inventario-familias-http.test.ts` cubren también cruces de tenant, carrera, permisos, bandera apagada, reasignación de inactivos y reimportación CSV.
