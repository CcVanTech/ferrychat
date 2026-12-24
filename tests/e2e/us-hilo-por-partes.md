# Guion E2E — 113: el hilo por partes (fase B)

> Automatizado en `scripts/e2e-hilo-por-partes.mjs` (spec
> [113](../../specs/113-bandeja-por-cursor/spec.md)). Requiere la app viva con
> `WA_MOCK_ENABLED=true` y `META_GRAPH_BASE_URL` al wa-mock.

```bash
node --env-file=.env.e2e scripts/run-e2e.mjs hilo-por-partes --aislado
CAPTURAS_DIR=docs/evidencia/hilo node --env-file=.env.e2e scripts/run-e2e.mjs hilo-por-partes --aislado
```

## Preparación

- Un chat de **180 mensajes** con tercios de mensajes al mismo instante,
  imágenes (95, 105, 115, 125, 145, 160), una nota interna y un evento de etapa
  anteriores a todos ellos, y el mensaje 180 citando al 10. Otro chat corto de
  2 mensajes para cambiar de conversación.

## Criterios

1. **Apertura y anteriores.** Abre con los últimos 50 (`limit=50`), al final;
   el primero cargado es el 131. Arriba hay aviso de carga y botón accesible
   «Cargar mensajes anteriores»; al principio, «Inicio de la conversación».
   Si el primer `antes` falla, avisa con «Reintentar» sin perder lo cargado; al
   reintentar, carga los 50 anteriores sin duplicar y conserva el ancla del
   mensaje visible, también cuando las imágenes perezosas cargan después.
2. **Notas y eventos viejos.** Mientras hay historia arriba no se amontonan
   arriba; al llegar al inicio aparecen intercalados antes del primer mensaje.
3. **Salto y ventana antigua.** Tocar la cita del mensaje 180 pide
   `alrededor` del 10: queda a la vista y resaltado, sin mezclar el 180 en la
   misma ventana; aparece «Ir a lo último». Un mensaje nuevo mientras se ve esa
   ventana muestra «Hay mensajes nuevos», no mueve la vista y no se mezcla.
   «Ir a lo último» vuelve al presente, al fondo, y quita el aviso. Desde
   `alrededor` se baja con `despues` hasta el presente sin huecos ni repetidos
   (181 mensajes únicos).
4. **Cambio de chat.** Con un `antes` en vuelo se cambia al chat corto: la
   respuesta vieja se descarta, la URL y los leídos acompañan, el borrador se
   conserva al volver.
5. **Móvil.** A 390 px no hay desplazamiento horizontal y el salto deja el
   mensaje a la vista.
