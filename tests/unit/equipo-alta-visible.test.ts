import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TeamClient } from "@/components/settings/team-client";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));

/** 123 — «Añadir persona» solo se ofrece a quien el servidor deja crear cuentas. */
describe("alta en Equipo", () => {
  it("no se ofrece mientras el servidor no confirme que puede", () => {
    const html = renderToStaticMarkup(createElement(TeamClient, {}));
    expect(html).toContain("Personas del equipo");
    expect(html).not.toContain("Añadir persona");
  });
});
