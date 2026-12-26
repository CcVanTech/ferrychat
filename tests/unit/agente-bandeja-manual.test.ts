import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ConversationDto } from "@/lib/types";

/**
 * 2.2 · A — Bandeja manual con el módulo de IA no activado.
 *
 * Se dibujan los componentes reales con fixtures: ni la lista ni el panel
 * muestran la etiqueta de traspaso por `handoffAt` («Atención humana») ni las
 * dos tarjetas de IA; en cambio la espera real del cliente («Espera · …»,
 * pestaña «Esperando») sigue presente.
 */

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children?: React.ReactNode; href: string }) =>
    createElement("a", { href, ...rest }, children),
}));

import { ConversationList } from "@/components/inbox/conversation-list";
import { ContactPanel } from "@/components/inbox/contact-panel";
import { FILTROS_VACIOS } from "@/lib/lista-por-partes";

const AHORA = Date.now();
const haceMin = (m: number) => new Date(AHORA - m * 60_000).toISOString();

function conv(over: Partial<ConversationDto> = {}): ConversationDto {
  return {
    id: "cv_x",
    channel: "whatsapp",
    contact: { id: "ct_x", name: "Cliente Prueba", phone: "5215500000000" },
    stageName: null,
    aiEnabled: false,
    handoffAt: null,
    aiPausedUntil: null,
    handoffReason: null,
    lastInboundAt: null,
    lastMessageAt: null,
    unreadCount: 0,
    windowOpen: true,
    windowRemainingMs: 3_600_000,
    humanWindow: null,
    composer: { media: true, structured: true, quoteReply: true },
    preview: "Hola",
    espera: null,
    anuncio: null,
    ...over,
  };
}

const traspaso = conv({
  id: "cv_traspaso",
  contact: { id: "ct_traspaso", name: "Cliente Traspaso", phone: "5215500000011" },
  handoffAt: haceMin(60),
  handoffReason: "manual_reply",
  lastInboundAt: haceMin(120),
});

const esperando = conv({
  id: "cv_espera",
  contact: { id: "ct_espera", name: "Cliente Esperando", phone: "5215500000012" },
  lastInboundAt: haceMin(12),
  lastMessageAt: haceMin(12),
  espera: { desde: haceMin(12), hasta: haceMin(-60) },
});

function lista(agenteIa: boolean, conversaciones: ConversationDto[]) {
  return renderToStaticMarkup(
    createElement(ConversationList, {
      // 113 — La lista llega ya filtrada y ordenada del servidor.
      lista: {
        chats: conversaciones.map((c) => ({ ...c, orden: c.lastMessageAt ?? "" })),
        hayMas: false,
        etapas: [],
        aplicados: FILTROS_VACIOS,
        atenuada: false,
        cargandoMas: false,
        errorMas: false,
        errorInicial: false,
        seleccionada: null,
        recordar: () => {},
        setFiltros: () => {},
        cargarMas: async () => null,
        refrescarLista: async () => {},
        reconciliar: async () => true,
        quitar: () => {},
        marcar: () => {},
      },
      channels: ["whatsapp"],
      selectedId: null,
      onSelect: () => {},
      onSeeded: () => {},
      agenteIa,
    })
  );
}

function panel(agenteIa: boolean, conversation: ConversationDto) {
  return renderToStaticMarkup(
    createElement(ContactPanel, {
      conversation,
      agenteIa,
      panelAbierto: true,
      onAbrirPanel: () => {},
      onPatchConversation: async () => {},
      onClose: () => {},
    })
  );
}

beforeEach(() => {
  // Sin reloj falso: el fixture se arma con el mismo Date.now del render.
});

describe("Bandeja manual — lista", () => {
  it("sin módulo no pinta la etiqueta de traspaso, pero sí la espera real del cliente", () => {
    const html = lista(false, [traspaso, esperando]);
    expect(html).not.toContain("Atención humana");
    expect(html).toContain("Espera ·");
    expect(html).toContain("data-espera=");
  });

  it("con módulo activado, el traspaso conserva su etiqueta", () => {
    const html = lista(true, [traspaso, esperando]);
    expect(html).toContain("Atención humana");
    expect(html).toContain("Espera ·");
  });
});

describe("Bandeja manual — panel del contacto", () => {
  it("sin módulo no pinta ninguna de las dos tarjetas ni la etiqueta residual de traspaso", () => {
    const html = panel(false, traspaso);
    expect(html).not.toContain("Atención humana");
    expect(html).not.toContain("Reactivar IA");
    expect(html).not.toContain("IA en esta conversación");
    expect(html).not.toContain("Ver en Agente");
    expect(html).not.toContain("data-atencion-humana");
  });

  it("con módulo activado conserva las tarjetas de gestión del traspaso", () => {
    const html = panel(true, traspaso);
    expect(html).toContain("Atención humana");
    expect(html).toContain("Reactivar IA");
    expect(html).toContain("IA en esta conversación");
  });
});
