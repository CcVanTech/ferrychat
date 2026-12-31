"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MessagesSquare } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { EVENTO_VER_EN_CHAT, urlVerEnElChat } from "@/lib/url-bandeja";
import { cn } from "@/lib/utils";

/**
 * 135 — Del pedido al punto del chat en que se creó. El servidor decide si hay
 * a dónde ir (chat vigente y permiso de conversaciones): si no, no hay botón.
 */
export function VerEnElChat({ orderId }: { orderId: string }) {
  const [chat, setChat] = useState<{ orderId: string; conversationId: string } | null>(null);
  useEffect(() => {
    let vivo = true;
    void fetch(`/api/orders/${encodeURIComponent(orderId)}/chat`, { cache: "no-store" })
      .then(async (r) => (r.ok ? ((await r.json()) as { conversationId: string }).conversationId : null))
      .catch(() => null)
      .then((id) => { if (vivo) setChat(id ? { orderId, conversationId: id } : null); });
    return () => { vivo = false; };
  }, [orderId]);

  if (chat?.orderId !== orderId) return null;
  return (
    <Link
      href={urlVerEnElChat(chat.conversationId, orderId)}
      onClick={(e) => {
        // Un clic con modificador abre pestaña nueva, como cualquier enlace.
        if (window.location.pathname !== "/inbox" || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        window.dispatchEvent(new CustomEvent(EVENTO_VER_EN_CHAT, { detail: orderId }));
      }}
      className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "min-h-11 px-2 text-[13px] text-brand-text")}
    >
      <MessagesSquare className="h-4 w-4 shrink-0" aria-hidden />
      Ver en el chat
    </Link>
  );
}
