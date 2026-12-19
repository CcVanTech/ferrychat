import { describe, expect, it } from "vitest";
import { Ban, Check, CheckCheck, FileText, Package } from "lucide-react";
import { marcaEstadoPedido } from "@/components/inbox/panel-pedidos-partes";

describe("marcaEstadoPedido: estado → tono + icono + etiqueta", () => {
  it("resuelve cada estado en un solo lugar", () => {
    expect(marcaEstadoPedido("borrador")).toEqual({ tono: "neutral", icono: FileText, etiqueta: "Borrador" });
    expect(marcaEstadoPedido("confirmado")).toEqual({ tono: "success", icono: Check, etiqueta: "Confirmado" });
    expect(marcaEstadoPedido("preparando")).toEqual({ tono: "warning", icono: Package, etiqueta: "Preparando" });
    expect(marcaEstadoPedido("entregado")).toEqual({ tono: "success", icono: CheckCheck, etiqueta: "Entregado" });
    expect(marcaEstadoPedido("cancelado")).toEqual({ tono: "danger", icono: Ban, etiqueta: "Cancelado" });
  });

  it("un estado desconocido sale neutro con su propio texto", () => {
    expect(marcaEstadoPedido("raro")).toEqual({ tono: "neutral", icono: FileText, etiqueta: "raro" });
  });
});
