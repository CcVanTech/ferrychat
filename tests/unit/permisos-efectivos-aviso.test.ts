import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AvisoPreparatorioPermisos } from "@/components/settings/aviso-permisos-preparatorio";
import { AVISO_PERMISOS_PREPARATORIO } from "@/lib/permisos/etiquetas";

/** 098 — El panel no debe sugerir que guardar permisos ya restringe operaciones. */
describe("aviso persistente de permisos preparatorios", () => {
  it("dice explícitamente que aún no controla operaciones comerciales", () => {
    expect(AVISO_PERMISOS_PREPARATORIO).toMatch(/todavía no controlan operaciones comerciales/i);
    expect(AVISO_PERMISOS_PREPARATORIO).toMatch(/no restringen ventas/i);
    expect(AVISO_PERMISOS_PREPARATORIO).toMatch(/vista previa/i);
    expect(AVISO_PERMISOS_PREPARATORIO).toMatch(/prevista/i);
  });

  it("se renderiza como aviso visible e independiente del estado de migración", () => {
    const html = renderToStaticMarkup(createElement(AvisoPreparatorioPermisos));
    expect(html).toContain('role="status"');
    expect(html).toContain("Permisos en modo preparatorio");
    expect(html).toContain("todavía no controlan operaciones comerciales");
  });
});
