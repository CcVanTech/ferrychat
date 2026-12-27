# E2E — Configuración agrupada y Equipo (spec 123)

Preparación: app con mocks, sesión de propietario y una segunda cuenta de miembro.

1. Ajustes › Equipo a 1440 px: el menú muestra los grupos; un grupo sin enlaces no aparece.
2. A 375 px el menú es el selector «Sección de Configuración»; elegir «Marca» navega.
3. Se lee «N personas · N sin perfil» y cada persona una vez.
4. «Añadir persona» abre un diálogo centrado con «Cancelar» y «Crear»; crear muestra la contraseña en el mismo diálogo. Ni Escape ni tocar fuera lo cierran; «Entendido» sí, y la contraseña no vuelve a aparecer.
5. Infeliz: correo repetido muestra el error y conserva lo escrito.
6. Abrir una persona: cabecera con nombre y correo, sin «Guardar». Elegir otro perfil muestra el resumen, «En el menú», «Ver cambios», «Guardar» y «Cancelar», y actualiza Permisos y Menú; «Cancelar» lo deshace. En Permisos, buscar, filtrar y «Limpiar». En Excepciones, «Quitar»; con un perfil que no la admite se lee «No se aplica con este perfil». En Menú, desplegar «Ajustes» («N de M»). Escape cierra y el foco vuelve a la fila. A 1440 px, pulsar otra persona cambia el detalle sin cerrarlo y su fila queda marcada; cambiar de pestaña lo cierra. A 800 px hay velo y Tab queda dentro.
7. La fila del propietario abre el cajón sin selector y con solo Permisos y Menú. Infeliz: si fallan los permisos de una persona, se ve el error con «Reintentar».
8. Perfiles: la lista muestra permisos y personas («1 persona»). Un fijo abre Permisos, Personas y Menú; «Duplicar para personalizar» propone nombre, dice lo que no se copia y «Crear» lo guarda. En un personalizado, «Editar perfil»: apagar «Ver pedidos» marca los dependientes «Se apaga con «Ver pedidos»» y encenderlo los recupera; el pie resume y avisa lo delicado; «Guardar perfil» y «Deshacer». Personas abre el panel de cada quien (preguntando si hay cambios). «Eliminar perfil» explica si está en uso y confirma si no. Infeliz: cambiado desde otra ventana, guardar muestra el 409.
9. Actividad: los cambios anteriores aparecen como «quién, qué, a quién»; varias excepciones guardadas a la vez, en una línea; «Ver más» añade. Infeliz: sin red, «Reintentar».
9b. `/campaigns` (con mocks): propietario y Admin la ven en el menú y entran; los demás, 404 y sin entrada, igual que en la pestaña «Menú».
10. Con la política sin aplicar: aviso de una línea; «Ver detalle» › «Aplicar permisos revisados»; cancelar no aplica.
11. Como perfil Admin: solo la lista, sin pestañas ni panel. «Añadir persona» ofrece solo Vendedor y Bodega; crear una funciona y aparece en Actividad. Infeliz: con «Alta operativa de cuentas» retirada por excepción desaparece el botón y la API responde 403; Supervisor, Vendedor y Bodega, 403. Correo repetido o inválido: mensaje sin prefijo y sin cuenta a medias.
12. Repetir 3, 6 y 8 en tema oscuro y a 375 px (cajón a pantalla completa).
13. Vendedor: «Añadir excepciones», apagar «Ver pedidos»: los dependientes quedan bloqueados con «Necesita «Ver pedidos»» y el pie dice cuántos quedan sin efecto. Encenderlo los devuelve. Guardar; revisar Permisos y Menú; «Deshacer».
14. Editar y pulsar Escape, otra pestaña u otra persona: pregunta antes de descartar.
15. Infeliz: con la persona cambiada en otra ventana, guardar muestra el aviso (409) y no escribe nada. Con «Ver» denegado, responder, editar contacto, registrar abono y ajustar existencias responden 403.
16. Nuevo perfil: marcar «Operar pedidos» marca «Ver pedidos»; desmarcar este desmarca el otro, y ambos se dicen.
17. Primer acceso sin perfil: «Tu cuenta no tiene acceso al negocio» (`/sin-acceso`) y 403 en la API.
18. Por perfil (Admin, Supervisor, Vendedor, Bodega, personalizado): menú y Ajustes reales coinciden con la pestaña Menú; las páginas no permitidas por URL directa dan 404 (Bandeja lleva a Envíos a Bodega).
19. Cambiar de perfil a quien está conectado: la API niega en la petición siguiente y cada página prohibida da 404 al navegar; el menú lateral se actualiza al recargar.
20. Aislado: llave de API de una persona; al recortarle «Ver», `/api/v1` responde 403, y al restaurarlo vuelve a 200.

## Última ejecución · 26/12/2026

Demo local (pasos 1, 3–9, 11–19; 12 en claro y oscuro a 1440, 1024, 800 y 375) y base temporal (15, 20 y módulos apagados). Sin ejecutar: 2 (selector de teléfono), 10 (la demo ya tenía los permisos aplicados).
