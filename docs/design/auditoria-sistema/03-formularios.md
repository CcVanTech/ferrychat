# 03 — Formularios y campos

> Auditoría estática de `ae5a32f9`. Sin pruebas ni recorrido visual en este capítulo. Referencias: [reglas de diseño](../reglas.md), [fundamentos](./02-fundamentos.md), [README](./README.md).

## 1. Componentes compartidos

| Pieza | Archivo | Comportamiento y aspecto | Notas |
|---|---|---|---|
| `Input` | [input.tsx](../../../src/components/ui/input.tsx#L3-L16) | `<input>` nativo; `h-9`, `rounded-md`, borde `input`, `bg-background`, `text-sm`, foco con `border-brand` + `ring-[3px] ring-brand-soft`, `disabled:opacity-50` | Sin `aria-invalid` ni `aria-describedby` propios: los pone quien lo usa |
| `Textarea` | [textarea.tsx](../../../src/components/ui/textarea.tsx#L3-L14) | `min-h-[60px]`, mismo foco y borde que `Input` | Sin alto táctil `max-sm:h-11` |
| `Label` | [label.tsx](../../../src/components/ui/label.tsx#L3-L14) | `<label>` con `text-sm font-medium leading-none` | No asocia ni marca requerido; eso es del consumidor |
| `Select` | [select.tsx](../../../src/components/ui/select.tsx#L18-L82) | `<select>` real con `appearance-none` y `ChevronDown`; variantes `campo` (foco `brand-soft` + borde) y `chip` (foco `ring-ring` con offset); tamaños `default`, `sm`, `xs`, `chip`; default `h-9 max-sm:h-11` | `className` va al contenedor, no al campo (L13-L16) |
| `CampoFecha` | [campo-fecha.tsx](../../../src/components/ui/campo-fecha.tsx#L15-L41) | Único lugar con `type="date"` oculto + `showPicker()`; texto `AAAA-MM-DD` con máscara, valida fechas reales, respeta `min`/`max`; botón calendario `h-11 w-11`; input `h-11`; error propio `role="alert"` y `aria-invalid`/`aria-describedby` | Hecho en cliente; requiere `Label` externo con `htmlFor` |
| `Switch` | [switch.tsx](../../../src/components/ui/switch.tsx#L19-L75) | `<button role="switch" aria-checked>`, `label` obligatorio; tamaños `md` (44×24) y `sm` (36×20); pseudo-área de 44×44 en móvil; foco `ring-ring` + offset; `checked` = `bg-brand`, apagado `bg-border-strong` | Prueba unitaria impide una copia nueva (`tests/unit/switch.test.ts`) |
| `CasillaSeleccion` | [casilla.tsx](../../../src/components/ui/casilla.tsx#L34-L51) | `<input type="checkbox">` real oculto con casilla dibujada; 18 px en filas y 22 px en tarjetas; foco `ring-ring` con offset; área de tarjeta de 44 px (`CLASE_AREA_SELECCION`, L53) | En tablas/filas la casilla visible es 18 px y el área táctil se compensa; `SeleccionEnEsquina` la usa en tarjetas (L79-L87) |
| `PasswordInput` | [password-input.tsx](../../../src/components/ui/password-input.tsx#L15-L50) | Envuelve `Input`, alterna `text/password` con ojo; botón `h-9 w-9 md:h-8 md:w-8`, `aria-pressed` | En móvil el botón mide 36 px; el login lo compensa con un campo de 48 px |
| `AvisoDeshacer` | [aviso-deshacer.tsx](../../../src/components/ui/aviso-deshacer.tsx#L8-L80) | Aviso 10 s, `role="status"`, sin modal; opción `pausable` (pausa con puntero/foco y botones 44 px) | No es campo, pero es parte de la respuesta de formularios/acciones |

**Foco y borde**: los campos compartidos usan la familia `ring-brand-soft` (3 px) con borde que pasa a `border-brand`; los botones/switch/pestañas usan `ring-ring` con offset. Ver el análisis de contraste en [02-fundamentos.md](./02-fundamentos.md).

**Tamaños**: `Input` `h-9` (36 px), `Select` default `h-9` (44 px en móvil por `max-sm:h-11`), `CampoFecha` `h-11` (44 px), `Textarea` sin alto mínimo táctil, `PasswordInput` ojo 36 px en móvil, `Switch` pista 24/20 px con pseudo-área 44 px. El login sobrescribe `Input` a `h-12 rounded-xl pl-11 text-base` ([page.tsx](<../../../src/app/(auth)/login/page.tsx#L23-L29>)), y los diálogos de Inventario lo suben a `h-11` (por ejemplo [crear-articulo-dialog.tsx](../../../src/components/inventory/crear-articulo-dialog.tsx#L166-L203)). No hay un campo único con un juego de tamaños cerrado.

## 2. Campos locales: `Campo` en tres pantallas

Hay tres implementaciones locales de «campo» (etiqueta + control + ayuda/error) que no comparten componente:

### 2.1 Inventario — alta (`crear-articulo-dialog.tsx`)

- `Campo` local ([crear-articulo-dialog.tsx](../../../src/components/inventory/crear-articulo-dialog.tsx#L42-L56)): `data-campo={id}`, `Label htmlFor`, `AyudaCampo` opcional; **no recibe error por campo**. Los errores se muestran al pie del formulario en un único `role="alert"` (L262-L263).
- `TituloSeccion` propio (L33-L40). Los controles usan `Input/Textarea/Select` con `className="h-11 text-sm"`; el `Select` se fuerza por `[&_select]:h-11 [&_select]:text-sm` (L240, L251-L254).
- Validación: `onSubmit` con `parseMoneyToCents`, `Number`, chequeos de IVA; si falla, un mensaje general «Revisa el precio y el porcentaje de IVA.» o «Revisa el costo de adquisición.» (L92-L104). Los errores del servidor se traducen por código (`familia_invalida`, 409 SKU duplicado, categoría) (L118-L125). El formulario no usa `noValidate`: los `required`, `min`, `max`, `step` nativos actúan antes del submit.
- Botón deshabilitado mientras guarda y texto «Guardando…» (L265-L266). Se cierra con Esc si no está guardando (L84-L90) y por clic en el fondo si no está guardando (L150).
- Foto: si el artículo se crea pero la foto falla, se devuelve un aviso tras crear (L127-L135), no revierte.

### 2.2 Inventario — edición inline (`editar-articulo-inline.tsx`)

- `Campo` local ([editar-articulo-inline.tsx](../../../src/components/inventory/editar-articulo-inline.tsx#L133-L146)): añade `error?: string`, pinta `<p id="${id}-error" role="alert">`; no fija `aria-describedby` automáticamente: cada llamador pasa `aria-invalid` y `aria-describedby` cuando hay error (por ejemplo SKU L292-L294, nombre L297-L299).
- `EncabezadoSeccion` propio (L124-L131); `TituloSeccion` de la versión de alta no se reutiliza.
- Validación: el formulario tiene `noValidate` (L255); `cuerpoDeCambios` valida en cliente y devuelve campo + mensaje; se enfoca el primer campo con error con `querySelector('[name="..."]')` (L210-L219). En error del servidor, `errorDeServidor(codigo)` puede traer `campo`; si es `sku` enfoca `skuRef` (L228-L238). El guardado es único (todos los cambios o ninguno, L223-L225). El pie fijo muestra el estado (`Hay cambios sin guardar.` / error) y los botones se deshabilitan sin cambios u ocupado (L407-L413).
- Valores: `aria-invalid`, `aria-describedby`, `role=status`, `role=alert`; los errores se limpian al editar el campo (`limpiar`).

### 2.3 Contactos — direcciones (`direcciones-contacto.tsx`)

- `Campo` local ([direcciones-contacto.tsx](../../../src/components/contacts/direcciones-contacto.tsx#L324-L331)): `<label>` envolvente con el texto y el control; no usa `htmlFor`, `id`, `data-campo`, `AyudaCampo` ni error por campo. El error se muestra al pie del formulario con `role="alert"` (L314) y el botón Guardar se deshabilita si la calle está vacía (L282, L316-L317).
- `FormularioDireccion` valida en cliente solo la calle requerida y deja el resto al servidor; los errores del servidor se traducen con `mensajeErrorDireccion` (L28-L38, L286-L291). El diálogo usa `DialogoModal` (L293-L295), el error queda dentro y no cierra el diálogo (comentario L84).
- La pantalla de direcciones muestra estados propios: carga con texto «Cargando direcciones…» (L136-L138), vacío con borde punteado local (L161-L172, no `EmptyState`), error de carga con `role="alert"` (L153), y advertencia `warning` si ninguna dirección es principal (L155-L159). El borrado usa `DialogoModal role="alertdialog"` local, no `ConfirmDialog` (L230-L269).

### Diferencia justificada vs deuda

- **Justificado**: la edición inline de Inventario necesita error por campo, foco en el primer error y un pie fijo de cambios; el alta usa un error general al pie porque su validación es compacta y nativa. Direcciones es un formulario breve con un solo obligatorio.
- **Deuda / a decidir**: tres `Campo` distintos con contratos de etiqueta/ayuda/error distintos; la etiqueta envolvente de Direcciones no usa `id`/`htmlFor` como las otras; el error de alta de Inventario no apunta al campo culpable con `aria-describedby`; los tamaños de campo varían entre pantallas (`h-9`, `h-11`, `h-12`).

## 3. Validación: login frente a Ajustes

### 3.1 Login (`src/app/(auth)/login/page.tsx`)

- `validarLogin` puro ([validar-login.ts](../../../src/lib/auth/validar-login.ts#L1-L27)): correo y contraseña no vacíos, correo laxo `algo@algo.algo`; devuelve errores por campo. Es solo cliente; el servidor decide si la contraseña es buena (comentario L3-L5).
- El formulario usa `noValidate` ([page.tsx](<../../../src/app/(auth)/login/page.tsx#L96>)); al enviar llama a `validarLogin`, pinta el error debajo de cada campo, pone `aria-invalid` y `aria-describedby` al campo correspondiente (L112-L153) y enfoca el primer campo inválido (`primerCampoInvalido`, L50-L58). El error de credenciales/429 va en un bloque `role="alert"` con icono (L157-L165). El botón se deshabilita y dice «Entrando…» (L167).
- Los campos usan `Input` y `PasswordInput` con icono a la izquierda, `h-12`, `rounded-xl`, `text-base`; el error de campo es `text-sm text-destructive` (no `text-danger-text`, aunque `destructive` y `danger` son tokens equivalentes en el remapeo: [tailwind.config.ts](../../../tailwind.config.ts#L43-L46)). El `required` nativo está pero `noValidate` lo desactiva.

### 3.2 Ajustes (muestra representativa, no universal)

- **Alta de persona** ([alta-persona.tsx](../../../src/components/settings/alta-persona.tsx#L40-L93)): sin `noValidate` ni validación de formato en cliente; el botón «Crear» se deshabilita hasta que nombre, correo, contraseña ≥ 8 y perfil están completos (L89-L92); el error del servidor se pinta como `role="alert"` al pie (L86). El campo contraseña es un `Input` normal (no `PasswordInput`), con placeholder «mínimo 8 caracteres» (L78-L83).
- **Marca** ([branding-client.tsx](../../../src/components/settings/branding-client.tsx#L60-L111)): el formulario llama a `/api/settings/branding` y muestra un único `error` al pie; no hay validación cliente de nombre/color visible; mientras carga pinta «Cargando…» (L111).
- **Ajustes → Pagos** ([ajustes-pagos.tsx](../../../src/components/settings/ajustes-pagos.tsx#L60-L80)): `parsed.success` de Zod antes de enviar, con mensaje general «Revisa las formas de pago…»; error del servidor general.
- **Equipo → perfil** ([perfil-edicion.tsx](../../../src/components/settings/perfil-edicion.tsx#L35-L140)): el botón Guardar se bloquea si no hay cambios o el nombre está vacío; el error se muestra en el pie compartido (`PieGuardado`) y la edición inline mantiene el patrón de un solo mensaje.
- **Otros formularios**: hay formularios con `role=alert`, mensajes por campo y `aria-invalid` aislados; los archivos con `noValidate` incluyen `src/components/pipeline/promocion-dialogo.tsx`, `src/components/inventory/ajuste-existencia.tsx`, `src/components/inventory/dialogos-categoria.tsx`, `src/components/inventory/editar-articulo-inline.tsx`, `src/components/inventory/reponer-dialog.tsx` y `src/app/(auth)/login/page.tsx` (búsqueda literal en el árbol), y en `src/components` hay 32 coincidencias literales de `aria-invalid`. No se afirma que todos los formularios de Ajustes compartan una sola regla.

### 3.3 Diferencia observada

El login es el formulario más «de producto»: validación pura cliente, error por campo, foco en el primer inválido y `aria-describedby`. En Ajustes predomina el patrón **validar en servidor + un mensaje al pie + deshabilitar el envío**; es razonable para formularios cortos o dependientes de reglas del servidor, pero implica que errores de formato no siempre señalan el campo culpable y que el foco no se mueve al error. No hay un contrato documentado de formularios; el patrón de error por campo aparece en inventario (edición), diálogos de ficha y login.

## 4. Fechas, interruptores y casillas

- **Fechas**: solo `CampoFecha` contiene `type="date"` en todo `src` (su comentario lo declara: L15-L23; la búsqueda literal devuelve únicamente ese archivo). Por tanto no debería aparecer otro campo `date` nativo; los calendarios propios de Citas y Resultados son componentes de rango/rejilla, no inputs. Riesgo: `CampoFecha` es cliente, `h-11` fijo, y su error es propio (`Fecha inválida.`, `La fecha mínima es…`, `Completa la fecha (AAAA-MM-DD).`, L90-L99); no todas las pantallas lo envuelven con `Label` y `aria-describedby` extra (ver consumidores como [block-dialog.tsx](../../../src/components/bookings/block-dialog.tsx#L100-L110)).
- **Interruptor**: `Switch` es el único componente del Agente e «IA en esta conversación» y una prueba prohíbe copias (`tests/unit/switch.test.ts`). Es booleano de acción inmediata (`onCheckedChange`), no un campo de formulario; por eso no tiene `name` ni valor de envío. A verificar si algún formulario necesita un switch con envío diferido (hoy se usa estado + guardar).
- **Casillas**: `CasillaSeleccion` es la única casilla de selección de filas/tarjetas de listas, pero el catálogo usa un `<button aria-pressed>` (`CasillaCatalogo`, [catalogo-tarjeta.tsx](../../../src/components/inbox/catalogo-tarjeta.tsx#L59-L85)) porque la acción es agregar/quitar, no seleccionar. La prueba de tarjetas distingue ambos usos. Fuera de `CasillaSeleccion` quedan `checkbox` crudos en 20 coincidencias literales en componentes (incluye filtros, resultados, consentimientos) y `radio` crudo en Direcciones ([direcciones-contacto.tsx](../../../src/components/contacts/direcciones-contacto.tsx#L241-L246)) y otros; es deuda declarada en [reglas.md](../reglas.md#L44-L46).

## 5. Matriz de campos por pantalla

| Pantalla / archivo | Etiqueta | Ayuda | Error | Foco en error | Tamaño campo | Fecha / casilla | Validación |
|---|---|---|---|---|---|---|---|
| Login [page.tsx](<../../../src/app/(auth)/login/page.tsx>) | `Label htmlFor` | — | Por campo (`aria-describedby`) + bloque servidor `role=alert` | Sí, primer inválido | `h-12 rounded-xl text-base` | — | Cliente pura (`validarLogin`) + servidor; `noValidate` |
| Alta de artículo [crear-articulo-dialog.tsx](../../../src/components/inventory/crear-articulo-dialog.tsx) | `Label htmlFor` en `Campo` local | `AyudaCampo` | General al pie `role=alert`; sin `aria-invalid` de campo | No | `h-11` forzado en inputs/selects | — | Nativa (`required`/min/max) + cliente al enviar + servidor; `noValidate` ausente |
| Edición de artículo [editar-articulo-inline.tsx](../../../src/components/inventory/editar-articulo-inline.tsx) | `Label htmlFor` en `Campo` local | `AyudaCampo` | Por campo `role=alert` y `aria-describedby` puesto por el llamador; mensaje de pie | Sí (`querySelector` por nombre) | `h-11` | — | Cliente (`cuerpoDeCambios`) + servidor; `noValidate` |
| Direcciones de contacto [direcciones-contacto.tsx](../../../src/components/contacts/direcciones-contacto.tsx) | `<label>` envolvente sin `htmlFor` | — | General al pie `role=alert` | No | `Input` `h-9` (sin override) | Radio crudo para nueva principal | Cliente mínima (calle) + servidor; `noValidate` ausente |
| Ajustes → Equipo/alta [alta-persona.tsx](../../../src/components/settings/alta-persona.tsx) | `Label htmlFor` | — | General al pie `role=alert` | No | `Input` `h-9` | `Select` | Servidor; botón deshabilitado por completitud |
| Ajustes → Marca [branding-client.tsx](../../../src/components/settings/branding-client.tsx) | `Label htmlFor` | — | General al pie | No | `Input` `h-9` | Color picker propio | Servidor |
| Bloquear horario [block-dialog.tsx](../../../src/components/bookings/block-dialog.tsx) | `Label htmlFor` | — | General `role=alert` | No | `Input` `h-9`; `CampoFecha` `h-11` | `CampoFecha` + `type=time` nativo | Cliente de hora (`blockStartUtc`) + servidor |

## 6. Contrato de campo propuesto (no aprobado)

Propuesta para discutir, sin implementar en esta auditoría:

```ts
type CampoProps = {
  id: string;                 // obligatorio; el consumidor lo controla o lo genera con useId
  etiqueta: ReactNode;
  ayuda?: ReactNode;          // se asocia con aria-describedby
  error?: string | null;      // se pinta debajo, role="alert" o descripción viva
  requerido?: boolean;
  disabled?: boolean;
  className?: string;         // layout del contenedor
  children: ReactNode;        // el control (Input/Select/CampoFecha/…)
};
```

Reglas que fijaría el contrato:

1. **Asociación**: `label htmlFor={id}` siempre; el control recibe `id`, `aria-invalid={Boolean(error)}` y `aria-describedby` con los ids de ayuda y error (concatenados si ambos existen). El padre no arma strings a mano.
2. **Error**: visible y programático; un solo mensaje por campo, sin duplicar en el pie salvo resumen general. En formularios con `noValidate`, enfocar el primer campo inválido.
3. **Ayuda**: texto breve persistente o `AyudaCampo` en el mismo bloque; no reemplaza al error.
4. **Aspecto**: el campo no redefine borde/foco/alto; usa las variantes de `Input/Select/CampoFecha` y un solo tamaño por contexto (compacto `h-9`, táctil ≥44 en `sm-`). El contenedor decide gap; no usa márgenes propios.
5. **Validación**: el cliente valida solo formato/obligatoriedad; el servidor decide reglas de negocio. Los mensajes del servidor se traducen por código y, si traen campo, se enrutan a ese campo.
6. **Estados**: normal, hover, foco, disabled, readOnly, loading (cuando el campo depende de datos), error; en ambos temas y con el foco definido (`ring-ring` con offset o borde+foco, a decidir).
7. **Accesibilidad**: área táctil ≥ 44 px en móvil; no depender solo del color para error; probar teclado y lector.

Preguntas a decidir: si `Campo` sustituye a los tres locales o convive con `CampoFecha` (que ya resuelve su error interno); si la etiqueta envolvente de Direcciones se unifica; si el alta de Inventario adopta error por campo; y si los formularios de Ajustes deben validar en cliente antes de enviar o mantener el patrón servidor-first.

## 7. Conservar, unificar, decidir

- **Conservar**: `CampoFecha` como único `type=date`; `Switch` único; `CasillaSeleccion`/`SeleccionEnTarjeta` con la semántica de checkbox real; `Campo` de edición de Inventario con sus `aria-*` y foco en error; el patrón de error dentro del diálogo sin cerrarlo; la validación pura del login y su foco en el primer inválido; el guardado todo-o-nada de Inventario.
- **Unificar (candidato)**: un `Campo` compartido con `id`/`label`/ayuda/error/`aria-describedby` como el de §6; una decisión de foco y tamaño de campo; un helper de «errores de servidor por código → campo»; el patrón de bloqueo del envío y texto «Guardando…»; reemplazar `text-destructive` por `text-danger-text` o unificar el alias de tokens.
- **Decidir**: qué formularios usan `noValidate` + validación cliente y cuáles confían en la validación nativa/servidor; si los errores generales de Ajustes deben moverse al campo; si el alta de Inventario necesita error por campo; cómo tratar `Input` con icono (login) sin romper el alto/foco común; si se generaliza el área táctil de 44 px a `Input`/`Textarea`/`PasswordInput` en móvil.

## 8. Riesgos a verificar

1. **Foco visible**: el campo con `ring-brand-soft` sin offset depende del cambio de borde a `border-brand`; verificar en los 8 temas y tema propio, especialmente con marcas claras (el anillo claro sobre fondo claro).
2. **Contraste de errores**: `text-danger-text` a 11–13 px sobre fondos tint; `text-destructive` en login; en oscuro y Alto contraste.
3. **Áreas táctiles**: `Input` sin `max-sm:h-11` en Direcciones/Ajustes (36 px de alto), ojo de contraseña 36 px en móvil, texto pequeño de enlaces; con zoom 0.93.
4. **Errores no anunciados/asociados**: en alta de Inventario y Direcciones el error general no tiene `aria-describedby` al campo ni mueve el foco; en Ajustes el `role=alert` al pie puede quedar lejos del campo.
5. **Formularios con `required` + `noValidate`**: en `noValidate` los atributos nativos no bloquean; verificar que toda regla tenga validación cliente/servidor y mensaje.
6. **Doble comportamiento de Enter/botón**: en `AltaPersona` el botón es `type=button` (no submit) y depende del `onClick`; en otros formularios es `type=submit`. Verificar teclado (Enter en un campo) y foco tras error/cierre.
7. **Diálogos y portal con zoom**: los campos/diálogos de Inventario se portan a `document.body`; al tamaño chico/grande el alto y los `h-11` efectivos pueden diferir de las pantallas no portadas (ver fundamentos).
8. **Casillas crudas**: `checkbox` y `radio` sin `CasillaSeleccion` en Contactos/filtros/otros; comprobar foco, área táctil y contraste en ambos temas.

## 9. Archivos revisados

`src/components/ui/{input,textarea,label,select,campo-fecha,switch,casilla,password-input,aviso-deshacer,button}.tsx`, `src/components/inventory/{crear-articulo-dialog,editar-articulo-inline}.tsx`, `src/components/contacts/direcciones-contacto.tsx`, [login/page.tsx](<../../../src/app/(auth)/login/page.tsx>), `src/lib/auth/validar-login.ts`, `src/components/settings/{alta-persona,branding-client,ajustes-pagos,perfil-edicion,deshacer}.tsx`, `src/components/bookings/block-dialog.tsx`, `src/components/inbox/catalogo-tarjeta.tsx`, `tests/unit/switch.test.ts`, `docs/design/reglas.md`.
