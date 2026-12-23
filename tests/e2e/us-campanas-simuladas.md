# Campañas simuladas (spec 100)

## Abrir

- Si el 3147 está ocupado: `node scripts/demo-campanas.mjs <puerto>`.
- Sin `.env` ni base de datos: `pnpm install && node scripts/demo-campanas.mjs` → <http://127.0.0.1:3147/demo/campanas>. Los avisos `[boot]`/`[webhooks] … falló` de la consola son esperables (no hay base).
- Con un entorno de desarrollo ya configurado: `WA_MOCK_ENABLED=true pnpm dev` → `/demo/campanas`.

Para empezar limpio: «Reiniciar demo».

## Guion

1. Ver el aviso «Simulación» y la campaña «Reposición de fin de año»: 8 destinatarios, 2 texto libre, 3 plantilla, 3 excluidos.
2. «Editar». Ana está en tres segmentos y aparece una sola vez. En escritorio se ven juntos destinatarios y mensaje.
3. Excluidos: Carla (frecuencia), Diego (consentimiento), Elena (baja).
4. Vista previa de Ana (texto libre) y de Bruno (plantilla). Con «Omitir contacto», Bruno pasa a excluido.
5. Selección en tarjetas:
   - Reposo: «⋮» arriba a la derecha. Tocar el cuerpo marca; aparecen todas las casillas en esa esquina y nada se mueve.
   - Quitar la última marca sale. Escape y «Cancelar selección» salen sin cambiar destinatarios, filtros ni nombre sin guardar.
   - Buscar «cuenca», «Marcar filtrados» y «Desmarcar filtrados»: las marcas ocultas se conservan y se cuentan.
   - «Incluir en / Quitar de la campaña» es lo único que cambia los destinatarios.
   - Buscar «000 0012»: solo Luis. «⋮» → «Editar segmentos», marcar dos y aplicar; el borrador se conserva.
   - Teclado: Tab revela la casilla y luego «⋮»; Espacio marca una vez; Escape en el buscador o en un diálogo no sale de la selección.
6. Insertar las cuatro variables. `{{apellido}}` bloquea «Simular envío».
7. «Simular envío» → «Volver» no registra nada; repetir y «Registrar simulación».
8. Historial: el texto coincide con la vista previa; los excluidos tienen motivo. Recargar: sigue ahí.
9. Volver a editar y simular: el tope cuenta las simulaciones y aumenta las exclusiones.
10. Audiencias: crear una, marcar y «Añadir a la audiencia» (guardar con marcas sin aplicar avisa); un nombre repetido no se admite. Usarla en una campaña.
11. Tema claro/oscuro; 320, 390 y 1440 px; recorrido solo con teclado (casilla arriba a la derecha, Espacio).
12. Sin `WA_MOCK_ENABLED` o con `next start`: 404.

## Criterios

Cero peticiones a `/api/*` o a terceros durante el recorrido (pestaña Red).

## Límites

La barra de selección ocupa hasta cuatro filas a 320 px. La columna derecha tiene desplazamiento propio: «Simular envío» puede quedar bajo el borde visible. No se probó en dispositivo táctil real.

Sin auditoría automática de accesibilidad, lector de pantalla, temas distintos de Menta y Noche, ni navegadores distintos de Chromium. El botón de tema de la demo no se conserva al recargar. Dos pestañas abiertas se pisan el guardado.
