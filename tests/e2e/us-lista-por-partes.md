# Guion E2E — 113: la lista de chats por partes (fase B)

> Automatizado en `scripts/e2e-lista-por-partes.mjs` (spec
> [113](../../specs/113-bandeja-por-cursor/spec.md)). Necesita base propia.

```bash
CAPTURAS_DIR=$PWD/docs/evidencia/lista node --env-file=.env.e2e scripts/run-e2e.mjs lista-por-partes --aislado
```

95 chats (tríos con el mismo instante), 2 fijados, no leídos y dos
coincidencias de búsqueda fuera de la primera página.

1. Abre con 30 y llega a 95 en el **orden exacto**; si falla una página, ofrece
   «Reintentar»; al final, «No hay más chats». Nunca pide la lista completa.
2. Un entrante sube su chat tras los fijados sin mover el scroll; una ráfaga no
   dispara una petición por mensaje.
3. «No leídas» y la búsqueda encuentran chats no cargados.
4. Alt+J al final carga más.
5. `?conversation=` y `?contact=` abren un chat no cargado.
6. Reenviar a un chat no cargado.
7. Capturas a 1440 y 390, claro y oscuro.
