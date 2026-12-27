# 123 — Configuración agrupada y Equipo por pestañas (spec ligero, #14)

Interfaz, más dependencias entre permisos (spec 098) y el guardado de excepciones en lote. Sin cambios en el modelo de datos.

## Comportamiento

- Ajustes se agrupa en Canales, Agente, Mi negocio, Mensajes, Pedidos, Integraciones y Mi cuenta, con las mismas condiciones de visibilidad; un grupo vacío no aparece. Sin el módulo de agente, el grupo que solo tiene Agenda se titula «Agenda». En teléfono es un selector.
- Equipo muestra «N personas · N sin perfil» y cada persona una sola vez.
- Quien gestiona permisos ve las pestañas Personas, Perfiles y Actividad, y abre el cajón de detalle por persona. La cabecera reúne avatar, nombre y correo.
- «Guardar» y «Cancelar» solo aparecen si el perfil elegido difiere del guardado, con el resumen «Gana N permisos y pierde M» (o «Sus permisos no cambian»), la línea «En el menú: …» y «Ver cambios». Permisos, menú y contadores reflejan el perfil sin guardar.
- El cajón tiene las pestañas Permisos (buscador, filtro Todos/Permitidos/Restringidos, áreas plegables con n/m, check o cruz, «Excepción», «Módulo apagado»), Excepciones N (las que se aplican) y Menú N.
- El menú sale de las mismas funciones que la navegación real, con los módulos activos y el rol de la persona mirada. «Ajustes» es desplegable con «N de M»; los módulos apagados no cuentan. Sin perfil no se ve nada (no puede entrar).
- Cambiar de perfil **conserva** las excepciones. Una «permitir» que el perfil nuevo no admite queda guardada, no concede y se marca «No se aplica con este perfil».
- El propietario tiene acceso completo no editable: consulta Permisos y Menú, sin pestaña Excepciones.
- Quien no gestiona permisos ve solo la lista, sin panel, perfiles ni actividad.
- «Añadir persona» y «Nuevo perfil» abren un diálogo centrado (pantalla completa en teléfono) con «Cancelar» y «Crear»; no se cierra al tocar fuera ni mientras guarda, y los errores se ven dentro.
- La contraseña se muestra una vez en el mismo diálogo, que entonces solo cierra «Entendido».
- El detalle de persona, el de un perfil predefinido y la edición de uno personalizado usan `CajonDetalle`, como Pedidos. Solo hay uno a la vez; en escritorio la lista sigue activa, la fila abierta queda marcada y cambiar de pestaña lo cierra.
- El aviso de permisos ocupa una línea; «Ver detalle» conserva «Aplicar permisos revisados» y su confirmación.
- La actividad se lee en frases; una acción desconocida muestra su clave.

## Verificación

Unitarias: `tests/unit/nav.test.ts`, `tests/unit/equipo-vista.test.ts`; excepciones al cambiar de perfil en `tests/unit/permisos-gestion-postgres.test.ts`. Guion: `tests/e2e/us-configuracion-equipo.md`.

## Excepciones y dependencias

- La pestaña Excepciones lista con «Quitar» y «Añadir/Editar excepciones». La edición usa interruptores por área, buscador (lo no admisible solo aparece al buscar, con motivo), marca «Excepción» al diferir del perfil, y un pie con resumen, avisos de permisos delicados, «Cancelar» y «Guardar excepciones».
- Un dependiente sin requisito se ve apagado y bloqueado con «Necesita «…»»; no cuenta como excepción y vuelve al encender el requisito.
- Salir con cambios sin guardar pregunta, también con un perfil elegido sin guardar. Guardar y Quitar ofrecen «Deshacer» cuando el servidor aceptaría volver atrás.
- El editor de perfiles marca los requisitos y desmarca los dependientes, diciéndolo; a un perfil incoherente ofrece «Marcar requisitos».
- Reglas y compatibilidad: spec 098, «Dependencias entre permisos».

Verificación: `tests/unit/permisos-dependencias.test.ts` y `node scripts/test-permisos-postgres.mjs`.

## Panel de perfil

- Cabecera con nombre y «Perfil fijo|personalizado · N personas»; pestañas Permisos, Personas N y Menú N.
- Un perfil fijo se consulta y se puede «Duplicar para personalizar» (con `clonarPerfil`; dice lo que no se copia). Un personalizado se edita en la pestaña con interruptores: encender arrastra requisitos, apagar arrastra dependientes y reactivar sin guardar los recupera. Pie con resumen, personas afectadas, menú, avisos delicados y «Guardar perfil»; «Deshacer» mientras nadie lo cambie después.
- Personas lista quién lo tiene y abre su panel. Eliminar explica por qué no se puede si está en uso.
- `PATCH /api/settings/team/permisos/perfiles/:id` admite `base: { nombre, permisos }` (opcional): si el perfil ya no es ese, 409 `perfil_cambiado`. Sin `base` se comporta como antes.
- Atrás y Adelante del navegador no preguntan por cambios sin guardar: el App Router no permite cancelarlos sin alterar el historial.

## Alta, actividad y teléfono (26/12/2026)

- «Añadir persona» aparece a quien puede crear (propietario, o Admin con `equipo.alta`) y pide perfil; el Admin solo ve Vendedor y Bodega, sin controles de gestión.
- Actividad: frases con quién, qué y a quién; un guardado en lote se lee en una línea; «Ver más» añade la página siguiente; carga, vacío y error con «Reintentar».
- Por debajo de 640 px los componentes compartidos (botón, pestañas, interruptor, selector, buscador, filtros, conmutador, cerrar del cajón) miden al menos 44 px de área pulsable.
