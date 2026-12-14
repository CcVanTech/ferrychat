# E2E — Pedidos locales desde Pedidos y Contactos (issue 2)

Este guion cubre el recorrido manual/local de pedidos; no sustituye al arnés
`scripts/e2e-pedidos.mjs`, que cubre el dominio y otras vistas. Se mantiene
separado para no alterar ese arnés ni su fixture mientras cambia la Bandeja.

## Precondiciones y seguridad

- App migrada en una base **desechable y aislada**, `PEDIDOS=on`.
- Sin conectar WhatsApp, sin `WA_MOCK_ENABLED`, sin `BOT_API_KEY`, sin
  `BRAIN_DISPATCH_URL` y sin credencial/configuración de IA. No se necesita
  canal, cerebro ni envío de mensajes.
- Iniciar sesión con un usuario de prueba perteneciente únicamente a esa base.
- No ejecutar contra la base de trabajo habitual ni contra una instancia con
  datos reales. Ningún paso de este guion envía mensajes.

Ejemplo de receta aislada (puertos distintos a los de desarrollo habituales):

```bash
# Fallar si el puerto/contendor ya está ocupado: nunca reutilizar un Postgres existente.
docker ps --format '{{.Names}}' | grep -qx 'ferrychat-issue2-pg' && {
  echo "Ya existe ferrychat-issue2-pg; detenerse y verificar que sea desechable." >&2
  exit 1
}
docker run -d --rm --name ferrychat-issue2-pg \
  -e POSTGRES_PASSWORD=issue2 -p 127.0.0.1:55439:5432 postgres:16-alpine

# Asegurar que pnpm/db:migrate no tome DATABASE_URL ni banderas de un .env local.
# Drizzle lee DATABASE_URL; pasar la URL aislada explícitamente. Confirmar primero
# en `drizzle.config.*` que no hay carga explícita de .env que la sobreescriba.
env -u NODE_OPTIONS \
  DATABASE_URL='postgresql://postgres:issue2@127.0.0.1:55439/postgres?options=-c%20timezone%3DUTC' \
  PEDIDOS=on pnpm db:migrate

env -u NODE_OPTIONS \
  APP_BASE_URL=http://127.0.0.1:3409 \
  DATABASE_URL='postgresql://postgres:issue2@127.0.0.1:55439/postgres?options=-c%20timezone%3DUTC' \
  BETTER_AUTH_SECRET='issue2-test-secret-123456' \
  ENCRYPTION_KEY="$(openssl rand -base64 32)" \
  META_WEBHOOK_VERIFY_TOKEN='issue2-test' META_GRAPH_API_VERSION=v25.0 \
  PEDIDOS=on \
  WA_MOCK_ENABLED= META_GRAPH_BASE_URL= OPENROUTER_API_TOKEN= OPENROUTER_MODEL= \
  BOT_API_KEY= BRAIN_DISPATCH_URL= BRAIN_HEALTH_URL= \
  pnpm dev -p 3409
```

Crear o sembrar en esta instalación un artículo de prueba con existencia 10 y
un contacto conocido, ambos exclusivos de la corrida. Si se usa seed, verificar
primero qué organización y datos crea; no asumir que el seed es inocuo para una
base compartida. Al terminar, detener la app y ejecutar
`docker rm -f ferrychat-issue2-pg`.

## Escenario A — Nuevo pedido desde Pedidos

1. Abrir **Pedidos**. La acción global **Nuevo pedido** está disponible aun sin
   WhatsApp ni IA.
2. Abrirla y elegir un contacto existente, o registrar uno inline. Añadir el
   artículo con existencia 10, cantidad 2, y guardar como borrador.
3. El borrador muestra miniatura del artículo (o icono de reemplazo cuando no
   hay imagen), cantidad y total estimado. Su acción principal y el total
   permanecen fijos al desplazarse por el cajón, con el mismo patrón de cajón
   editable que la Bandeja. No debe requerir conversación.
4. Comprobar que la existencia sigue en 10 mientras el pedido sea borrador.
5. Confirmar **ese mismo pedido**: existencia queda en 8 y el total confirmado
   se conserva. Antes de marcarlo entregado, cancelar ese mismo pedido.
   Comprobar que su estado es cancelado y la existencia vuelve a 10 (10 → 8 →
   10), con una sola reversa ligada al pedido.
6. (Opcional, distinto pedido) Crear un borrador por 2 unidades y cancelarlo
   antes de confirmar: la existencia permanece en 10.
7. Para comprobar falta de stock sin asumir que la UI acepta cantidad superior
   a existencia: crear un SKU de prueba separado con existencia 10; guardar un
   borrador válido por 2 unidades; desde Inventario ajustar ese SKU a 1; volver
   al borrador e intentar confirmar. Se informa falta de stock, el pedido sigue
   en borrador, la existencia permanece en 1 y no hay movimiento parcial.
8. Verificar que el pedido guardado aparece en la lista global Pedidos y en el
   panel **Pedidos** del contacto correspondiente.
9. Consultar Contactos y conversaciones: el alta/edición local del contacto y
   los pedidos no crean una conversación ni un chat vacío.

## Escenario B — Nuevo pedido desde Contactos

1. Abrir **Contactos**, seleccionar el contacto de prueba y abrir su panel
   lateral.
2. La sección **Pedidos** está junto a **Detalles**. Al abrir **Nuevo pedido**,
   el contacto actual ya está seleccionado.
3. Guardar un borrador con el artículo; comprobar que se ve en el panel del
   contacto y en la lista global, con el mismo identificador y estado.
4. Abrir el pedido desde cualquiera de las dos superficies. Debe aparecer el
   mismo cajón editable, con miniatura/icono, total y acción principal fija.
5. Confirmar y comprobar que ambas superficies reflejan el estado actualizado.
   No aparece una conversación por el solo hecho de crear el pedido.
6. Desde Contactos y desde Pedidos, abrir por separado el mismo pedido borrador
   en el cajón; en cada superficie editar cantidad/dirección y guardar. Verificar
   que ambas reflejan el mismo borrador actualizado, sin duplicar el pedido.
7. Probar este flujo en escritorio y móvil (viewport estrecho): el panel de
   contacto y el cajón siguen utilizables; el contenido puede desplazarse, pero
   total y acción principal permanecen visibles/fijos. Repetir la edición del
   borrador en ambas superficies también en móvil.

## Escenario C — Bandera apagada

En una **segunda base de prueba separada** (o después de reiniciar de forma
controlada una base desechable), arrancar con `PEDIDOS` apagada:

- No aparecen navegación, botones ni controles nuevos de Pedidos en Pedidos,
  Contactos o Bandeja; las rutas opcionales responden 404.

## Escenario D — Regresión de Bandeja con pedidos habilitados

Con `PEDIDOS=on` en una **base y fixture de mock separados** de los anteriores,
ejecutar el recorrido habitual de Bandeja (selección de conversación, panel y
acciones previas) con `WA_MOCK_ENABLED=true` apuntando exclusivamente al mock
de esa misma instancia. No configurar credenciales reales, IA ni despacho.
Comprobar que la Bandeja sigue operativa, sin errores de JavaScript ni cambios
inesperados en las acciones existentes. No reutilizar ni modificar el fixture
vivo del arnés `e2e-pedidos`.

## Resultado esperado

Cancelar el mismo pedido confirmado antes de entrega repone stock 10 → 8 → 10;
cancelar un borrador opcional deja stock intacto; la falta de stock tras reducir
el SKU deja el pedido en borrador y el saldo intacto. Pedidos y Contactos
muestran y editan el mismo pedido, en escritorio y móvil, sin crear chat. La
bandera apagada elimina las superficies nuevas; con bandera activa, la Bandeja
con fixture aislado sigue operativa.
