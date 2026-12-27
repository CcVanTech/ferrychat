# E2E: elegir dónde guarda sus archivos FerryChat

Usar Docker Compose local, una carpeta temporal y un proyecto Compose que no
exista. No usar un disco de producción ni iniciar sesión en WhatsApp.

1. Con `FERRYCHAT_DATA_DIR` ausente y vacía, `docker compose config` da un volumen
   `ferrychat_data` para `/data`. Con una ruta absoluta, da un bind para `/data`;
   compara que el montaje de PostgreSQL no cambia.
2. Con el bind, arranca el contenedor de la imagen de FerryChat. Escribe un archivo
   como `ferrychat` en `/data/media` y comprueba que aparece en la carpeta del host.
   Recrea el contenedor y lee el mismo archivo.
3. Camino infeliz: elige una ruta temporal inexistente y comprueba que el montaje
   corto la crea. Elimina ese contenedor y prueba con otra ruta inexistente y el
   montaje largo documentado: debe rechazar el arranque y no crear la carpeta.
4. Para probar el traslado, detén el contenedor, exporta `/data` con `docker cp`
   como en la guía y extrae la copia en otra carpeta vacía. Recrea la app apuntando
   allí, comprueba que puede leer el archivo y que el origen sigue intacto.
5. Retira solo los contenedores, volúmenes y archivos del proyecto desechable.
