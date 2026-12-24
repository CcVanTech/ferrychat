import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CONFIRMACION_COPIA,
  FORMATOS_COPIA,
  MOTIVOS_COPIA,
} from "@/lib/privacidad-exportacion";
import { ErrorAuditoria, sanearDetalle } from "@/lib/permisos/auditoria";

const mocks = vi.hoisted(() => ({
  requireSession: vi.fn(),
  exportar: vi.fn(),
  denegacion: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  requireSession: mocks.requireSession,
  UnauthorizedError: class UnauthorizedError extends Error {},
}));
vi.mock("@/server/privacidad/datos", () => ({
  exportarDatosPersonales: mocks.exportar,
}));
vi.mock("@/server/privacidad/guardia", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/privacidad/guardia")>();
  return { ...actual, registrarDenegacionPrivacidad: mocks.denegacion };
});

import * as ruta from "@/app/api/contacts/[id]/privacidad/export/route";

const BASE = "http://localhost:3000/api/contacts/ct_1/privacidad/export";
const ctx = { params: Promise.resolve({ id: "ct_1" }) };
const owner = { userId: "u_1", organizationId: "org_1", role: "owner" };
const member = { userId: "u_2", organizationId: "org_1", role: "member" };

function pedir(body: unknown, { origin = "http://localhost:3000", raw }: { origin?: string | null; raw?: string } = {}) {
  return new Request(BASE, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(origin ? { origin } : {}),
    },
    body: raw ?? JSON.stringify(body),
  });
}

const valido = { formato: "pdf", motivo: "solicitud_cliente", confirmacion: CONFIRMACION_COPIA };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSession.mockResolvedValue(owner);
  mocks.exportar.mockImplementation(async (_s: unknown, _id: string, opciones: { formato: string }) => ({
    ok: true,
    formato: opciones.formato,
    contenido: new Uint8Array([37, 80, 68, 70]).buffer,
    contentType: opciones.formato === "pdf" ? "application/pdf" : "application/json; charset=utf-8",
    nombreArchivo: opciones.formato === "pdf" ? "datos-personales.pdf" : "datos-personales.json",
    datos: {},
  }));
});

describe("118 — POST de copia parcial: sin bypass GET, origen, permisos y Zod estricto", () => {
  it("no exporta GET: la ruta antigua quedó eliminada", () => {
    expect("GET" in ruta).toBe(false);
  });

  it("exige mismo origen y no llama al servicio si no coincide", async () => {
    for (const origin of [null, "https://malicioso.example"]) {
      const r = await ruta.POST(pedir(valido, { origin }), ctx);
      expect(r.status).toBe(403);
      expect((await r.json()).error.code).toBe("invalid_origin");
      expect(mocks.exportar).not.toHaveBeenCalled();
    }
  });

  it("solo Propietario/Administrador según guardia; el miembro recibe 403 y se audita denegación", async () => {
    mocks.requireSession.mockResolvedValue(member);
    const r = await ruta.POST(pedir(valido), ctx);
    expect(r.status).toBe(403);
    expect((await r.json()).error.code).toBe("forbidden");
    expect(mocks.exportar).not.toHaveBeenCalled();
    expect(mocks.denegacion).toHaveBeenCalledWith(member, "privacidad.exportar");
  });

  it.each([
    ["sin cuerpo", undefined],
    ["formato desconocido", { ...valido, formato: "docx" }],
    ["motivo libre", { ...valido, motivo: "porque sí" }],
    ["sin confirmación", { formato: "pdf", motivo: "solicitud_cliente" }],
    ["confirmación falsa", { ...valido, confirmacion: false }],
    ["confirmación arbitraria", { ...valido, confirmacion: "confirmo" }],
    ["campo extra", { ...valido, texto: "justificación libre" }],
  ])("body inválido (%s) → 422 sin exportar", async (_nombre, body) => {
    const r = await ruta.POST(
      body === undefined
        ? new Request(BASE, { method: "POST", headers: { origin: "http://localhost:3000" } })
        : pedir(body),
      ctx
    );
    expect(r.status).toBe(422);
    expect((await r.json()).error.code).toBe("invalid_body");
    expect(mocks.exportar).not.toHaveBeenCalled();
  });

  it.each(["pdf", "json"] as const)("body válido %s → 200 con cabeceras seguras y nombre neutro", async (formato) => {
    const r = await ruta.POST(
      pedir({ formato, motivo: "revision_administrativa", confirmacion: CONFIRMACION_COPIA }),
      ctx
    );
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("content-disposition")).toBe(
      `attachment; filename="datos-personales.${formato}"`
    );
    expect(r.headers.get("content-type")).toContain(formato === "pdf" ? "application/pdf" : "application/json");
    expect(mocks.exportar).toHaveBeenCalledWith(owner, "ct_1", {
      formato,
      motivo: "revision_administrativa",
    });
  });

  it("PDF con caracteres no representables → 422 claro que propone JSON, sin descarga ni caché", async () => {
    mocks.exportar.mockResolvedValueOnce({ ok: false, motivo: "pdf_caracter_no_soportado" });
    const r = await ruta.POST(pedir(valido), ctx);
    expect(r.status).toBe(422);
    const cuerpo = await r.json();
    expect(cuerpo.error.code).toBe("pdf_caracter_no_soportado");
    expect(cuerpo.error.message).toMatch(/JSON/);
    expect(cuerpo.error.message).not.toMatch(/Persona|李|💬/);
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect(r.headers.get("content-disposition")).toBeNull();
  });

  it("la auditoría acepta exactamente los catálogos cerrados de formato y motivo (sin texto libre)", () => {
    for (const formato of FORMATOS_COPIA) {
      for (const motivoOperativo of MOTIVOS_COPIA) {
        expect(sanearDetalle({ formato, motivoOperativo })).toEqual({ formato, motivoOperativo });
      }
    }
    expect(() => sanearDetalle({ formato: "docx" })).toThrow(ErrorAuditoria);
    expect(() => sanearDetalle({ motivoOperativo: "porque sí" })).toThrow(ErrorAuditoria);
    expect(() => sanearDetalle({ formato: "pdf", nota: "texto libre" })).toThrow(ErrorAuditoria);
  });

  it("JSON mal formado → 422 y no entrega nada", async () => {
    const r = await ruta.POST(pedir(null, { raw: "{no-json" }), ctx);
    expect(r.status).toBe(422);
    expect(mocks.exportar).not.toHaveBeenCalled();
  });
});
