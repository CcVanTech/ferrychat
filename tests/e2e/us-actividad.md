# Actividad del negocio (spec 124)

Precondición: app con mocks, `PEDIDOS=on`, `API_V1=on`, base recién creada, datos ficticios. Arnés: `pnpm e2e actividad` (`--capturas=<carpeta>`).

1. Como Propietario, Ajustes muestra «Actividad» en «Mi negocio».
2. Cambiar el precio de un artículo → aparece «… cambió el precio o IVA de …» con antes y después; el detalle abre el artículo.
3. Filtrar por persona, área, periodo y «Solo importantes»; la URL lo refleja y al recargar se conserva. «Limpiar» vuelve a todo.
4. Buscar algo inexistente → «Sin resultados».
5. Con la red cortada → error con «Reintentar».
6. Equipo → Actividad muestra solo permisos, sin selector de área.
7. Como Admin: sin enlace, `/settings/activity` da 404 y la API 403.
9. Los intentos seguidos de una persona salen en una fila («4 intentos rechazados de …») y se despliegan por permiso.
10. Lo hecho con una llave o por MCP sale como «API».
8. 1440, 800 y 375 px, claro y oscuro, sin desplazamiento horizontal; con teclado se llega a una fila, Enter abre el detalle y Escape lo cierra.
