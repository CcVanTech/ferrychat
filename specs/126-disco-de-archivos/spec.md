# Disco elegible para los archivos de FerryChat

**Carril ligero.** Un operador con más de un disco necesita elegir dónde guardar
los archivos de FerryChat sin mover Docker ni PostgreSQL.

## Aceptación

- Sin `FERRYCHAT_DATA_DIR` (o vacía), Compose conserva el volumen nombrado
  `ferrychat_data`. Con una ruta absoluta, monta esa carpeta del servidor en
  `/data`; la base y el resto de montajes no cambian.
- Los archivos escritos como el usuario de FerryChat aparecen en esa carpeta y
  se conservan al recrear la app.
- La guía explica cómo verificar el disco, copiar los datos antes de cambiar el
  montaje, comprobar el resultado y volver atrás. Explica que Compose corto
  puede crear la carpeta en el disco equivocado y cómo evitarlo al desplegar.

## Fuera de alcance

No se migra, monta ni formatea ningún disco automáticamente. No cambia el
contenedor ni el contrato de la app; el cambio ocurre en el despliegue.
