# PLAN: FERRYCHAT unificado (borrador para aprobación de Christian)
2026-12-15 · Chat de diseño y revisión · NADA se programa hasta el OK de Christian.
Análisis de respaldo: `A-carlos-analisis.md`, `B-vocero-analisis.md`, `..\ux-comparacion-2026-12-15\informe.md`.

## 0. Decisiones de Christian (ya tomadas)
1. Base de código = la de Carlos (backend y funciones). 2. Diseño = el de Vocero (colores, letra, layout). 3. Entrega = rama `ada/ferrychat-unificado` + PR para Carlos, nunca a main; sin claves; cuentas demo sin vencimiento NO van.

## 1. Hallazgos que cambian el plan (importan)
- **La base correcta es `origin/main` de Carlos (2026-12-15), no la rama ada/ferrychat-previa.** Solo main trae Pedidos e Inventario (commit "pedidos e inventario", ~110 archivos). La rama previa (v2.12.2) NO los tiene. Se parte de main.
- **Carlos ya tiene un sistema de temas**: casi todo son variables CSS (globals.css → tailwind.config.ts), 8 temas (uno "vocero" claro), 4 fuentes elegibles, marca por empresa (Ajustes → Marca), solo ~12 líneas con color literal. Restilizar colores y letra es BARATO; lo caro es el layout.
- **El layout es lo caro**: riel lateral de iconos → barra superior toca `app-shell.tsx`, `app-nav.tsx` (542 líneas) y `lib/nav.ts`. Además Carlos tiene ~11 destinos (Bandeja, Pipeline, Contactos, Citas, Inventario, Pedidos, Guía, Agente, Laboratorio, Resultados, Ajustes) y Vocero solo 7 pestañas: no caben todos en una barra. Hay que decidir cuáles van arriba y cuáles en un menú "Más".
- **Tests que un cambio visual puede romper**: `contraste-temas.test.ts` (lee globals.css real), `temas.test.ts`, `marca-sin-vocero.test.ts` (prohíbe la palabra "Vocero" en la UI visible; el diseño Vocero se copia SIN esa palabra) y `architecture`/eslint de Carlos.
- **No se puede ver la app de Carlos en esta PC**: faltan pnpm, Docker, Postgres, node_modules y .env; el login es obligatorio. Solo correrían typecheck, lint, vitest y build.
- **Funciones de Vocero que Carlos NO tiene** (y dependen de datos de backend): etiquetas de envío A4/sobre, cobro y abono dentro de la bandeja, demo con límite de tiempo, límite de 2 cuentas por WhatsApp, panel admin, promociones. Son FUNCIONES nuevas, no diseño: cada una necesita tablas y API en el backend de Carlos.
- **Lo que de Vocero NO sirve con backend real**: `demo/sesion.ts`, `lib/storage.ts` (localStorage con parche de Storage), semillas, panel admin local. Se descartan.

## 2. Qué se integra / qué se descarta
| Se integra (diseño) | Dificultad |
|---|---|
| Paleta slate/teal clara por defecto (tema "vocero" claro ya existe: se afina a #F1F5F9 / #0F766E) | Baja |
| Public Sans (añadir fuente local, licencia OFL) | Baja |
| Letra mínima 12 px, contraste ≥4,5:1 (avatares y textos de Config) | Baja-media |
| Pedidos: número simple en vez de "ord_XXXX" | Baja |
| Configuración sin jerga: asistente "Conectar mi WhatsApp"; WABA/token/OpenRouter/App Secret en "Avanzado" | Media |
| Barra superior con pestañas + menú "Más" | **Alta** |
| Bandeja de 3 columnas con Pedido·Entrega·Cobro | **Alta** (Carlos ya tiene panel de pedido en bandeja; se adapta, no se reemplaza) |
| Etiquetas de envío imprimibles (A4) en Pedidos | Media-alta (datos de entrega del pedido) |
| Login con el estilo Vocero (solo piel; el login real es Better Auth) | Baja |

| Se descarta | Motivo |
|---|---|
| localStorage, semillas, cuentas demo, login local | Carlos tiene backend y cuentas reales; las demo sin vencimiento NO van al PR |
| Panel admin y bloqueo por demo de 10 min | Función nueva; se deja como propuesta a Carlos (fase 6) |
| Riel lateral y diseño de tarjetas "Menta" de Carlos | Orden de Christian: diseño Vocero |
| Modo oscuro de Vocero | Carlos ya tiene oscuro; se conserva el suyo con la paleta nueva |

## 3. Fases (cada una = commits pequeños, tests verdes, captura antes/después)
**Fase 0 · Preparación (sin código de producto).** Rama `ada/ferrychat-unificado` desde `origin/main`. Instalar pnpm; elegir cómo ver la app (ver §5). Reglas: sin `.env`, sin claves, sin palabra "Vocero" en la UI.
**Fase 1 · Tema y letra.** Tokens claros slate/teal como tema por defecto, Public Sans, mínimo 12 px, contraste. Pasa `contraste-temas`, `temas`. Riesgo bajo.
**Fase 2 · Navegación.** Barra superior (Bandeja, Pipeline, Contactos, Inventario, Pedidos, Ajustes) + menú "Más" (Citas, Guía, Agente, Laboratorio, Resultados según rol y banderas). Conservar badges (no leídos, esperando), estado de conexión, usuario y tema. Móvil: cajón actual. Actualizar `nav.ts` y su test. Riesgo alto: se hace sola y se revisa antes de seguir.
**Fase 3 · Bandeja.** Adaptar el panel de pedido de Carlos a Pedido·Entrega·Cobro y los botones "Ofrecer producto / Pedir datos / Respuestas rápidas" SOLO con datos que ya existen. "Cobro/abono" se difiere si no hay tabla de pagos.
**Fase 4 · Configuración y lenguaje.** Asistente de WhatsApp en 1-2 pasos, "Avanzado" plegado, textos de comerciante, número de pedido, estados vacíos y errores en español claro.
**Fase 5 · Pantallas restantes.** Pipeline, Contactos, Inventario, Pedidos al estilo Vocero (densidad, tarjetas, chips). Etiquetas A4 en Pedidos si Carlos confirma los campos de entrega.
**Fase 6 · Propuestas para Carlos (no se programan aquí).** Cobros/abonos, demo con tiempo y bloqueo, límite de cuentas por WhatsApp, panel admin, promociones. Se entregan como issues con la maqueta de Vocero como referencia.
**Fase 7 · Entrega.** `pnpm typecheck && lint && test && build` verdes; PR contra el repo de Carlos (base main, solo lectura para él hasta que revise); artefacto con maqueta estática del diseño unificado.

## 4. Roles y casos límite a cuidar
- Roles de Carlos: owner/admin (y agente externo). El menú y "Avanzado" dependen del rol: un usuario no-admin no ve Ajustes/Guía. Los roles superadmin/dueño/usuario de Vocero NO se trasplantan.
- Multi-empresa: cada tabla lleva `organization_id`; ninguna pantalla nueva puede saltarse `scoped()`.
- White-label: la marca por empresa sobrescribe `--accent*`; la paleta nueva debe seguir respetándola.
- Estados: sin agente conectado, sin WhatsApp, sin inventario, sin pedidos, lista larga, móvil 375 px, claro y oscuro.
- Banderas de instancia (AGENDA, CHANNELS, ATRIBUCION, pedidos): el menú no puede mostrar lo apagado.

## 5. Cómo se prueba (esta PC no corre la app de Carlos)
Opciones, de menor a mayor costo (elige Christian):
- **(a) Instalar pnpm + Postgres local (o Docker Desktop) y `seed:demo`**: la app real corre aquí y `revisor-vocero` prueba todo. Recomendado.
- (b) Probar contra el servidor de Carlos: no sirve para ver cambios nuevos (hay que desplegarlos; lo hace Carlos).
- (c) Solo typecheck/lint/vitest/build + maqueta estática: no demuestra que la interfaz funcione. Mínimo aceptable solo para Fase 1.
Siempre: antes/después con captura 1280×800 y 375 px, contraste.js (claro y oscuro), consola sin errores, `pnpm test` completo.

## 6. Qué le toca a Carlos
Aprobar el PR; confirmar cuáles destinos van en la barra y cuáles en "Más"; decidir si adopta las funciones de la Fase 6 (cobros, demo con tiempo, límite de cuentas, admin); desplegar y probar en su servidor; confirmar que quitar el riel no rompe su flujo.

## 7. Riesgos
| Riesgo | Mitigación |
|---|---|
| Barra superior no cabe con 11 destinos | Menú "Más"; probar con todas las banderas encendidas |
| Tests de contraste/temas fallan | Cambiar tokens, no los tests; ajustar valores hasta pasar |
| Palabra "Vocero" en UI rompe test | Copiar diseño, no textos; ya usamos FERRYCHAT |
| PR gigante imposible de revisar | Un PR con commits por fase; Fase 2 y 3 separables |
| Conflicto con main de Carlos (cambia a diario) | Rebase al empezar cada fase; PR chico y frecuente |
| Perder funciones de Carlos al adaptar la bandeja | Checklist de funciones (inventario, pedidos, búsqueda de artículos) probada antes y después |
| Fallas pendientes de Vocero (14-dic) | No aplican: son de la demo local, no de Carlos |

## 8. Pendiente de decidir (para Christian)
1. Forma de probar: (a) instalar pnpm+Postgres/Docker, (b) o (c). 2. ¿Empezar solo por las Fases 1-2 y ver el resultado antes de seguir? (recomendado). 3. ¿Cobro/abono en bandeja cuenta como "función nueva" a proponer a Carlos (Fase 6) o la quieres ya?

---
## 9. Cambios tras la revisión de `disenador-vocero` y `revisor-vocero` (versión final del plan)
Informes: `revision-disenador.md`, `revision-revisor.md`.

**Barra de navegación fijada (diseño).** Escritorio: 6 arriba (Bandeja, Pipeline, Contactos, Inventario, Pedidos, Citas solo si hay agenda); menú "Más": Agente, Laboratorio, Resultados, Guía; Ajustes = engranaje junto al usuario; a la derecha conexión, tema y usuario; badge en Bandeja y punto en "Más". Móvil: barra inferior con 4 (Bandeja, Pedidos, Inventario, Más) + hoja "Más". Lo apagado por banderas no se muestra.
**Adaptaciones sin rediseñar:** Pedidos = tabla Vocero con chips de Carlos; Inventario = tabla densa con filtros plegables; Citas = calendario de Carlos con marco Vocero; Agente/Laboratorio = solo tema y encabezado; Bandeja = lista | chat | panel Pedido/Entrega/Cobro (Cobro oculto o "próximamente" hasta que Carlos tenga pagos).
**Nueva Fase 1b:** tokens de forma de Vocero (radios, sombras, alturas); Public Sans como fuente por defecto.
**Aprobación por imagen ANTES de programar Fase 2 y 3 (3 maquetas):** (1) barra de escritorio con "Más" abierto y 11 destinos, (2) móvil 375 px con hoja "Más", (3) bandeja de 3 columnas con datos que Carlos ya tiene.

**Pruebas (revisor).**
- Criterio de salida por fase: tests verdes, capturas a 1280, 768 y 375 px en claro y oscuro, consola limpia y lista de "no probado". "Listo" = tests + revisión visual hecha; quien construye no verifica su trabajo.
- Opción (a) (pnpm + Postgres/Docker + seed:demo) es OBLIGATORIA desde la Fase 2; sin ella el informe dice "no probado en pantalla" (la opción (c) ni siquiera vale para Fase 1 visual).
- Antes de la Fase 3 se escribe el checklist de regresión de funciones de Carlos (pedidos, inventario, búsqueda de artículos, no leídos, esperando, agente) y se corre antes/después en Fases 2, 3 y 5.
- Matriz: roles (owner, admin, miembro) × banderas (todo encendido/apagado) × 2 empresas × claro/oscuro; permisos por URL directa y por API (ocultar el menú no es permiso); aislamiento entre empresas con id ajeno en la URL; marca por empresa.
- Casos límite: 11 destinos a 1280/1024/768 px, nombres largos, listas de 500+, pedidos sin cliente/dirección, pedidos viejos "ord_XXXX", etiquetas A4 con direcciones largas y tildes (impresión real), asistente WhatsApp con token inválido/desconexión a medias ("Avanzado" no esconde errores críticos), falla de Public Sans, zoom 200 %, teclado y foco.
- La Fase 2 va en commit/PR aparte. El `seed:demo` debe traer 2 empresas, roles, pedidos, inventario y listas largas (si no, se pide a Carlos).
- Para dev-vocero: no empezar Fase 2 sin (a) funcionando y checklist escrito.

**Decisiones que necesita Christian:** (1) forma de probar: instalar pnpm + Postgres o Docker Desktop en esta PC (recomendado, es una instalación en tu PC: requiere tu OK); (2) aprobar las 3 maquetas antes de Fases 2-3; (3) empezar solo con Fases 1-1b y ver el resultado; (4) Cobro/abono: proponerlo a Carlos (Fase 6) en vez de construirlo ya.

---
## 10. Decisiones de Christian (2026-12-15) y fase de Cobro/abono
Aprobado: instalar herramientas (con OK de descarga justo antes); arrancar SOLO Fases 1 y 1b; luego maquetas antes de Fases 2 y 3; menú 6 + "Más"; base origin/main, rama `ada/ferrychat-unificado`, PR para Carlos, nunca a main, sin claves ni cuentas demo.
**Nueva Fase 3b · Cobro y abono en la bandeja (se diseña e integra).** Orden: (1) maqueta del panel Cobro (total, abonos, saldo, método de pago, comprobante) → aprobación de Christian por imagen; (2) esquema en el backend de Carlos (tabla de pagos/abonos por pedido con `organization_id`, importes en centavos, migración drizzle), servicio y API con permisos por rol; (3) pantalla Cobro en la bandeja y en Pedidos (estado "pagado / abono / pendiente"); (4) tests de dinero (redondeo, abonos que exceden el total, anulaciones), aislamiento entre empresas y permisos; (5) revisión de `revisor-vocero`. Toca el esquema y la API de Carlos: se avisa a Carlos antes y va en commits separados dentro del PR. Nada se programa sin la maqueta aprobada.
**Releído A-carlos-analisis.md contra origin/main:** el análisis salió de la rama ada/ferrychat-previa; en main SÍ existen Pedidos e Inventario (src/app/(app)/orders|inventory, API /api/orders y /api/inventory, ~110 archivos, moneda USD, `appNavGroups({pedidos})`). Lo demás (Next 15, Drizzle, Better Auth, tokens CSS) se mantiene. Pendiente de confirmar al instalar: que `tests/unit/contraste-temas.test.ts` y `marca-sin-vocero.test.ts` pasen en main antes de tocar nada.

---
## 11. Decisión 2026-12-15 (Christian): maquetas 1, 3 y 4 aprobadas; MÓVIL pospuesto
Se programan las Fases 2, 3 y 3b SOLO en versión PC (barra superior arriba, como Vocero). **Fase futura (no programar hasta que FERRYCHAT genere ingresos):** optimización móvil, maqueta 2 (barra inferior + hoja "Más"). Regla: no romper lo que ya funciona en móvil (el cajón lateral actual se conserva en <lg). Cada fase: `revisor-vocero` la prueba en pantalla, también modo oscuro de lo nuevo; commit en `ada/ferrychat-unificado`; sin push ni claves.

---
## 12. Estado al 2026-12-15 (noche)
Hechas en `ada/ferrychat-unificado` (local, sin push): Fase 1/1b (tema, letra, avatares), Fase 2 (barra superior PC), Fase 3 (pestañas Pedido/Entrega), Fase 3b (Cobro y abonos: tabla `order_payment`, API, pantalla, suite Postgres `--suite=cobro`). Revisiones: `revision-fase1/2/3/3b.md`.
**Desviaciones declaradas de la maqueta 4:** "Comprobante adjunto" como archivo NO existe (el CRM no sube archivos a pedidos): se usa un campo de texto "Referencia del comprobante"; "Adjuntar comprobante" queda como mejora futura. Método "Tarjeta" aparece como opción, sin fila "método disponible".
**Pendientes:** Inventario a 1024x768 con poco alto útil; "sin guardar" en pestaña Entrega; Ajustes con panel vacío al entrar (a confirmar si es previo); revisión visual de Fase 3b tras el ajuste a la maqueta; PR para Carlos (sin push todavía; requiere OK de Christian); móvil pospuesto.
