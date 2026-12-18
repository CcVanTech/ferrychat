# Previa de FERRYCHAT (diseño de AI Studio): referencia para la issue #4

**Es una REFERENCIA, no la app de producción.** Muestra cómo quiere Christian que se vea y funcione FERRYCHAT. Carlos decide cómo integrarlo; esta carpeta no forma parte del build de Next.js.

## Qué es
- Vite + React 19 + Tailwind 4. Es el diseño de Google AI Studio (Public Sans, acento #0D9488): Bandeja, Pipeline, Contactos, Inventario, Envíos, Laboratorio y Configuración.
- `src/demo/` agrega un **login de prueba**, un **panel superadmin**, el **registro con demo de 10 min** (configurable), la **pantalla de bloqueo** ("Tu prueba terminó" con botón a WhatsApp de ventas) y el **límite de 2 cuentas por número de WhatsApp**.
- **Todo es de prueba:** no hay servidor y los datos se guardan en el navegador (localStorage, separados por empresa). Los usuarios y claves de prueba son inventados y están en `src/demo/semillas.ts`.
- `supabase/0001_multiempresa.sql` es el **borrador** del esquema real (empresas, miembros, RLS por `empresa_id`, trigger del límite de cuentas). **No está aplicado.**
- Pensada para PC (desde 1280 px de ancho).

## Cómo correrla
```bash
cd previa-aistudio
npm install
npm run dev        # abre http://localhost:3000
```
No necesita la clave de Gemini: el código no la usa.

## Cambios fuera de esta carpeta
- `tsconfig.json` y `eslint.config.mjs` (raíz): se agregó `previa-aistudio` a las exclusiones, para que el typecheck y el lint de Next.js no la revisen.
