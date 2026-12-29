# 096 — Tareas

- [x] Añadir `icon` a `inventory_family` y generar la migración Drizzle aditiva
      desde `4b8a452`; revisar SQL y anotar reconciliación de número/journal con
      recordatorio.
- [x] Crear helpers puros de validación de ícono/emoji y esquema Zod de
      familias; extender servicio, DTO y rutas con `icon` (omisión vs `null`).
- [x] Implementar selector de ícono de familia reutilizando el selector de
      Categorías, búsqueda/categorías de emojis y opción «Sin ícono»; mostrarlo
      en el árbol y en `SelectorFamilia` con fallback accesible.
- [x] Añadir pruebas unitarias de validación/render, pruebas Postgres de API y
      guion E2E/demo separado (ícono, emoji, quitar, recargar, familia profunda).
- [x] Correr lint, typecheck, unitarias, Postgres y build aislado; documentar
      resultados y límites. No hacer push/fetch/merge.
