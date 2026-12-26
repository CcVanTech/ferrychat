"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AlertTriangle, Bell, BellOff, ChevronDown, LogOut, Menu, X } from "lucide-react";
import { BrandTile } from "@/components/brand-mark";
import { BotonInstalar } from "@/components/pwa";
import { BotonActivarAvisos } from "@/components/activar-avisos";
import { limpiarBorradores } from "@/lib/borradores";
import { limpiarBorradoresPedidoDelNavegador } from "@/lib/borrador-pedido-local";
import {
  bandejaMontada,
  esperarLista,
  unaALaVez,
} from "@/lib/lista-compartida";
import type { Branding } from "@/lib/branding";
import type { Apariencia } from "@/lib/temas";
import type { NavegacionEscritorio } from "@/lib/nav-escritorio";
import { cn, initials } from "@/lib/utils";
import { appNavGroups, isNavActive, type NavItem } from "@/lib/nav";
import { signOut } from "@/lib/auth/client";
import type { Permiso } from "@/lib/permisos/catalogo";
import { vaciarCachesCliente } from "@/lib/cache-cliente";
import { useEvents } from "@/components/use-events";
import { CAMBIO_DE_COBRO } from "@/lib/cobro";
import {
  debeSonar,
  guardarSonido,
  abrirConversacionDeAviso,
  mostrarAvisoSistema,
  permisoAvisos,
  reproducirAviso,
  sonidoActivado,
  useDesbloquearAudio,
  useTituloNoLeidos,
} from "@/components/avisos-de-mensajes";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  cuerpoAviso,
  debeAvisarSistema,
  urlDeAvisoSegura,
  urlDeConversacion,
} from "@/lib/avisos-sistema";
import { appIconHref } from "@/lib/pwa";
import { BrandLogo } from "@/components/brand-mark";
import {
  BUILD_COMMIT,
  UNVERIFIED_COMMIT_NOTE,
  versionLabel,
  versionTitle,
  type ResolvedCommit,
} from "@/lib/version";
import { RESPALDO_MS } from "@/lib/esperando";
import { publicarParaEsperando } from "@/components/esperando/estado";
import {
  alPedirReconciliarResumen,
  publicarResumen,
  useResumen,
  type ResumenBandejaDto,
} from "@/lib/resumen-bandeja";

/**
 * Un renglón del menú, como el `side-item` del mockup de la landing: texto
 * semibold, esquinas de 9px y, activo, lavado del acento con tinta azul.
 * Exportado para la vista previa de Configuración → Marca, que pinta la barra.
 */
export function navItemClass(active: boolean) {
  return cn(
    "flex items-center gap-[10px] rounded-sm px-2.5 py-2.5 text-[13.5px] font-semibold transition-colors lg:py-2",
    // Acento sólido: dentro de `.nav-dark` es el calculado para fondo oscuro,
    // así que contrasta con la barra (≥ 3.5:1) sea cual sea el white-label.
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    active
      ? "bg-brand-tint text-brand-text"
      : "text-text-2 hover:bg-accent hover:text-foreground"
  );
}

/** Icono, texto y contador de una entrada: lo comparten lateral y barra superior. */
function contenidoItem(
  item: NavItem,
  active: boolean,
  contador: number,
  etiquetaClase: string
) {
  return (
    <>
      <item.icon
        className={cn("h-5 w-5 shrink-0", active ? "text-brand" : "text-text-3")}
        strokeWidth={1.8}
        aria-hidden
      />
      <span className={etiquetaClase}>{item.label}</span>
      {contador > 0 && (
        <span
          aria-label={item.badge === "saldos" ? `${contador} pedidos con saldo pendiente` : undefined}
          className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand px-1.5 text-[10.5px] font-bold text-brand-fg"
        >
          {contador}
        </span>
      )}
    </>
  );
}

export function AppNav({
  branding,
  userName,
  role,
  permisos,
  apariencia,
  commit,
  agenda = false,
  pedidos = false,
  campanas = false,
  agente = false,
  kicker = "CRM · WhatsApp",
  open = false,
  onClose,
  modo = "lateral",
}: {
  branding: Branding;
  userName: string;
  role: string;
  permisos?: readonly Permiso[];
  apariencia: Apariencia;
  /** Prototipo A/B — Lateral (por defecto) o barra superior en escritorio. */
  modo?: NavegacionEscritorio;
  /**
   * Commit resuelto en el servidor. Gana al de build porque puede venir de la
   * plataforma cuando quien construyó no lo pasó como build-arg — y en ese
   * caso llega con `verified: false`, y la insignia lo dice.
   */
  commit?: ResolvedCommit;
  /** 028 — La etiqueta bajo el logo; la decide el servidor por los canales. */
  kicker?: string;
  /**
   * 015 — ¿hay agenda en esta instancia? Viene del servidor por prop y no se
   * deduce de los datos: una instancia con la agenda encendida pero sin citas
   * todavía debe ver la entrada igual.
   */
  agenda?: boolean;
  pedidos?: boolean;
  campanas?: boolean;
  agente?: boolean;
  /** Solo aplica por debajo de `lg`: en escritorio el lateral es fijo. */
  open?: boolean;
  onClose?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  // 113 — Los contadores salen del resumen del servidor, con y sin la
  // Bandeja abierta: nadie baja la lista completa solo para contar.
  const resumen = useResumen();
  const unread = resumen?.noLeidos ?? 0;
  // 045 — Chats con algo sin leer: es lo que WhatsApp cuenta en la pestaña.
  const chats = resumen?.chatsSinLeer ?? 0;
  const [sonido, setSonido] = useState(true);
  const [saldos, setSaldos] = useState(0);
  const vePedidos = pedidos && (permisos?.includes("pedidos.ver") ?? true);
  const veBandeja = permisos?.includes("conversaciones.ver") ?? true;

  useEffect(() => {
    if (!vePedidos) return;
    let vigente = true;
    let turno = 0;
    const contar = async () => {
      if (document.visibilityState === "hidden") return;
      const actual = ++turno;
      const r = await fetch("/api/orders/pending-balances?countOnly=1").catch(() => null);
      const datos = r?.ok ? await r.json().catch(() => null) : null;
      if (vigente && actual === turno && typeof datos?.count === "number") setSaldos(datos.count);
    };
    void contar();
    const t = setInterval(() => void contar(), RESPALDO_MS);
    window.addEventListener(CAMBIO_DE_COBRO, contar);
    document.addEventListener("visibilitychange", contar);
    return () => {
      vigente = false;
      clearInterval(t);
      window.removeEventListener(CAMBIO_DE_COBRO, contar);
      document.removeEventListener("visibilitychange", contar);
    };
  }, [vePedidos]);

  const pedirResumen = useCallback(async () => {
    if (!veBandeja) return null;
    const res = await fetch("/api/conversations/resumen").catch(() => null);
    if (!res?.ok) return null;
    const data = (await res.json().catch(() => null)) as ResumenBandejaDto | null;
    if (!data || typeof data.noLeidos !== "number" || !Array.isArray(data.esperando?.clientes)) {
      return null;
    }
    publicarResumen(data);
    // 077 — El cintillo y el aviso de «Esperando» cuentan con lo mismo que el
    // menú: los clientes que da el resumen.
    publicarParaEsperando(data.esperando.clientes);
    return data;
  }, [veBandeja]);

  // 064/113 — Las recargas seguidas se juntan en una; con la Bandeja abierta
  // el menú ya no baja la lista, solo el resumen (y en una sola petición por
  // ráfaga). Si el resumen falla se conserva el último número bueno.
  const pedirJunta = useMemo(() => unaALaVez(pedirResumen), [pedirResumen]);
  const refetchUnread = useCallback(() => pedirJunta(), [pedirJunta]);

  useEffect(() => {
    void refetchUnread();
  }, [refetchUnread]);
  useEffect(() => alPedirReconciliarResumen(() => void refetchUnread()), [refetchUnread]);

  useEffect(() => setSonido(sonidoActivado()), []);

  // 077 — Respaldo de baja frecuencia, por si se perdió un evento del tiempo
  // real fuera de la Bandeja (ella relee la suya al reconectar). Solo con la
  // página al frente: una pestaña olvidada no consulta nada.
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void refetchUnread();
    }, RESPALDO_MS);
    return () => clearInterval(t);
  }, [refetchUnread]);

  useDesbloquearAudio();
  useTituloNoLeidos(chats);

  // 056 — Tocar un aviso del sistema (vía el service worker) abre su chat.
  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!sw) return;
    const alMensaje = (e: MessageEvent) => {
      const datos = e.data as { tipo?: string; url?: unknown } | null;
      const url = datos?.tipo === "abrir" ? urlDeAvisoSegura(datos.url) : null;
      if (url) abrirConversacionDeAviso(url, (u) => router.push(u));
    };
    sw.addEventListener("message", alMensaje);
    return () => sw.removeEventListener("message", alMensaje);
  }, [router]);

  useEvents({
    onMessageNew: async ({ conversationId, message }) => {
      const m = message as Parameters<typeof cuerpoAviso>[0] & { direction?: string };
      if (debeSonar({ direction: m.direction, conversationId })) reproducirAviso();
      // 056 · D2 — Se decide ANTES de releer el resumen: lo que cuenta es si el
      // operador miraba cuando llegó.
      const avisar = debeAvisarSistema({
        direction: m.direction,
        campana: sonidoActivado(),
        permiso: permisoAvisos(),
        visible: document.visibilityState === "visible",
        foco: document.hasFocus(),
      });
      void refetchUnread();
      if (!avisar) return;
      // Con la Bandeja abierta, el nombre llega en la lista que ella publica
      // (sin pedirla otra vez); fuera de ella, el aviso es genérico.
      let nombre: string | undefined;
      if (bandejaMontada()) {
        const lista = await esperarLista(8000, (l) => l.some((c) => c.id === conversationId));
        nombre = lista?.find((c) => c.id === conversationId)?.contact.name;
        // Una conversación del Laboratorio no está en la lista y no avisa.
        if (!nombre) return;
      }
      void mostrarAvisoSistema({
        titulo: nombre ?? "Nuevo mensaje",
        cuerpo: cuerpoAviso(m),
        tag: conversationId,
        url: urlDeConversacion(conversationId),
        icono: appIconHref(branding, 192),
        alAbrir: (url) => abrirConversacionDeAviso(url, (u) => router.push(u)),
      });
    },
    onConversationUpdated: () => void refetchUnread(),
    // 077: tras un corte, lo que pasó mientras tanto (alguien contestó, otro
    // cliente escribió) cambia quién espera.
    onReconnect: () => void refetchUnread(),
  }, veBandeja);

  const version = commit ?? { commit: BUILD_COMMIT, verified: BUILD_COMMIT !== "" };
  // #87 — Qué hay en el menú y en qué grupo lo decide `appNavGroups`; aquí
  // solo se pinta.
  const groups = appNavGroups({ agenda, pedidos, campanas, agente, role, permisos });

  const contadorDe = (item: NavItem) =>
    item.badge === "saldos" ? saldos : item.badge ? unread : 0;

  function renderItem(item: NavItem) {
    const active = isNavActive(pathname, item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        className={navItemClass(active)}
        aria-current={active ? "page" : undefined}
      >
        {contenidoItem(item, active, contadorDe(item), "flex-1")}
      </Link>
    );
  }

  const salir = async () => {
    // 051 — Los borradores no se quedan en una computadora compartida.
    limpiarBorradores();
    limpiarBorradoresPedidoDelNavegador(); // copias locales de pedidos en borrador
    vaciarCachesCliente();
    await signOut();
    vaciarCachesCliente();
    router.push("/login");
    router.refresh();
  };
  const campana = (
    <button
      type="button"
      onClick={() => {
        const v = !sonido;
        setSonido(v);
        guardarSonido(v);
      }}
      aria-label={sonido ? "Sonido de mensajes: activado" : "Sonido de mensajes: silenciado"}
      aria-pressed={sonido}
      title={sonido ? "Silenciar el sonido de mensajes nuevos" : "Activar el sonido de mensajes nuevos"}
      className="rounded p-1 text-text-3 transition-colors hover:text-foreground"
    >
      {sonido ? (
        <Bell className="h-4 w-4" strokeWidth={1.7} />
      ) : (
        <BellOff className="h-4 w-4" strokeWidth={1.7} />
      )}
    </button>
  );
  const versionTitulo = versionTitle(branding.name, version);
  const versionTexto = (
    <>
      {versionLabel(version.commit)}
      {version.commit && !version.verified && (
        <span className="mt-0.5 flex items-center gap-1">
          <AlertTriangle className="h-3 w-3 shrink-0 text-warning-text" strokeWidth={2} aria-hidden />
          {UNVERIFIED_COMMIT_NOTE}
        </span>
      )}
    </>
  );

  // El mismo contenido del cajón móvil y del riel expandido de escritorio.
  const panel = (cerrar?: () => void) => (
    <>
      {/* Marca: el logo de FerryChat o, white-label, la inicial y el nombre */}
      <div className="mb-5 flex items-start gap-1.5 px-2 pt-0.5">
        {/* En móvil el cajón necesita su propio cierre: el velo no siempre es
            alcanzable con el pulgar. */}
        <button
          onClick={cerrar}
          aria-label="Cerrar el menú"
          className="-ml-1 mt-0.5 rounded-md p-1.5 text-text-3 hover:bg-accent hover:text-foreground"
        >
          <X className="h-[18px] w-[18px]" strokeWidth={1.8} />
        </button>
        <div className="min-w-0">
          <BrandLogo branding={branding} />
          <span className="kicker mt-2 block">{kicker}</span>
        </div>
      </div>

      {/* Grupos con encabezado pequeño, sin letras ni colapsables: se leen
          de arriba abajo como una lista de lo que hay. Un grupo sin título
          (Resultados) es una entrada suelta separada por el espacio. */}
      <nav className="flex flex-col gap-4" aria-label="Secciones">
        {groups.map((group, i) => (
          <div key={group.title ?? i} className="flex flex-col gap-0.5">
            {group.title && (
              <span className="kicker mb-1 block px-2.5" aria-hidden>
                {group.title}
              </span>
            )}
            {group.items.map(renderItem)}
          </div>
        ))}
      </nav>

      <div className="flex-1" />

      {/* 048 — Solo cuando el navegador ofrece instalar la app: una fila
          propia y no un icono más en el pie, que ya va lleno. */}
      <BotonActivarAvisos className={navItemClass(false)} />
      <BotonInstalar className={navItemClass(false)} />

      {/* Administración (Guía de inicio y Ajustes) ya viene en los grupos:
          Ajustes cierra el menú sin pintarse dos veces. */}
      <div className="mt-1 flex items-center gap-2.5 rounded-sm px-2.5 py-2 hover:bg-accent">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand-text">
          {initials(userName)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold">{userName}</span>
          <span className="block truncate text-[11px] text-text-3">
            {role === "owner" ? "Propietario" : "Equipo"} · En línea
          </span>
        </span>
        <span className="flex shrink-0 items-center">
          {campana}
          <ThemeToggle initial={apariencia} />
          <button
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
            className="rounded p-1 text-text-3 hover:text-foreground"
            onClick={() => void salir()}
          >
            <LogOut className="h-4 w-4" strokeWidth={1.7} />
          </button>
        </span>
      </div>

      {/* Qué versión está corriendo. Discreta pero siempre visible: la duda
          "¿ya se desplegó?" aparece justo cuando algo no funciona, y mandar a
          alguien a comparar commits en el servidor significa que no lo hará. */}
      {/* `text-2` y no `text-3`: a 10.5px, el gris más claro no pasa AA contra
          el fondo de la barra. Discreta sí, ilegible no. */}
      {/* El nombre sale de la marca, no de una constante: esto es white-label,
          y una instancia rebautizada que dice "FerryChat" en el tooltip delata el
          producto de debajo justo donde el operador la mira todos los días. */}
      {/* Un commit que no salió del build lo dice (#50): presentarlo igual
          que uno verificado es la insignia mintiendo justo cuando alguien la
          consulta para saber qué código corre. El aviso es el ícono (color de
          advertencia: basta 3:1 para un gráfico) y el texto va en `text-2`,
          que pasa AA sobre la barra en cualquier tema. */}
      <p
        className="mt-2 px-2.5 font-mono text-[10.5px] tracking-[0.06em] text-text-2"
        title={versionTitle(branding.name, version)}
      >
        {versionTexto}
      </p>
    </>
  );

  const [expandido, setExpandido] = useState(false);
  useEffect(() => setExpandido(localStorage.getItem("riel-expandido") === "1"), []);
  const alternar = () =>
    setExpandido((v) => {
      localStorage.setItem("riel-expandido", v ? "0" : "1");
      return !v;
    });

  return (
    <>
    {modo === "superior" ? (
      <BarraSuperior
        branding={branding}
        kicker={kicker}
        groups={groups}
        pathname={pathname}
        unread={unread}
        saldos={saldos}
        userName={userName}
        role={role}
        apariencia={apariencia}
        campana={campana}
        version={versionTexto}
        versionTitulo={versionTitulo}
        onSalir={() => void salir()}
      />
    ) : (
      <Riel
        branding={branding}
        groups={groups}
        pathname={pathname}
        unread={unread}
        saldos={saldos}
        userName={userName}
        role={role}
        apariencia={apariencia}
        campana={campana}
        version={versionTexto}
        versionTitulo={versionTitulo}
        onSalir={() => void salir()}
        panel={panel}
        expandido={expandido}
        onAlternar={alternar}
      />
    )}
    <aside
      // Móvil: cajón que se desliza desde la izquierda (siempre montado, así
      // la transición corre en ambos sentidos). Escritorio: columna fija.
      // `visibility` va en la transición a propósito: al cerrar mantiene el
      // cajón visible mientras se desliza y recién entonces lo oculta, que es
      // lo que lo saca del orden de tabulación en móvil.
      className={cn(
        // `text-foreground` explícito: sin él, el texto sin color propio (el
        // nombre del usuario, el nombre white-label en BrandLogo) hereda el
        // color YA CALCULADO en <body> con el tema de la página, no el de
        // `.nav-dark` — y un texto oscuro sobre este fondo oscuro se pierde.
        // 061 — Solo el teléfono: en escritorio el menú es el riel de iconos
        // (abajo). Ya no lleva la barra azul marino: los neutros del tema.
        "fixed inset-y-0 left-0 z-50 flex w-[17rem] shrink-0 flex-col overflow-y-auto rounded-r-[var(--radio-tarjeta)] bg-background px-3 pb-3.5 pt-4 text-foreground transition-[transform,visibility] duration-200 lg:hidden",
        open ? "visible translate-x-0 shadow-pop" : "invisible -translate-x-full"
      )}
    >
      {panel(onClose)}
    </aside>
    </>
  );
}

/**
 * Prototipo A/B — La barra superior de escritorio: la misma marca, las mismas
 * entradas que el riel (según rol, banderas y ruta activa) y los mismos
 * controles de cuenta. Se pinta solo desde `lg`; debajo, el cajón vertical
 * sigue siendo el de siempre. Si los destinos no caben, los que sobran se
 * pliegan en «Más» (sin scroll horizontal ni pérdida de secciones).
 */
function BarraSuperior({
  branding,
  kicker,
  groups,
  pathname,
  unread,
  saldos,
  userName,
  role,
  apariencia,
  campana,
  version,
  versionTitulo,
  onSalir,
}: {
  branding: Branding;
  kicker: string;
  groups: ReturnType<typeof appNavGroups>;
  pathname: string;
  unread: number;
  saldos: number;
  userName: string;
  role: string;
  apariencia: Apariencia;
  campana: React.ReactNode;
  version: React.ReactNode;
  versionTitulo: string;
  onSalir: () => void;
}) {
  const items = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const [visibles, setVisibles] = useState(items.length);
  const [masAbierto, setMasAbierto] = useState(false);
  const [cuenta, setCuenta] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const medirRef = useRef<HTMLDivElement>(null);
  const masMedidaRef = useRef<HTMLSpanElement>(null);
  const masRef = useRef<HTMLDivElement>(null);
  const masBotonRef = useRef<HTMLButtonElement>(null);
  const cuentaRef = useRef<HTMLDivElement>(null);
  const cuentaBotonRef = useRef<HTMLButtonElement>(null);
  const idMas = useId();
  const idCuenta = useId();

  const contadorDe = (item: NavItem) =>
    item.badge === "saldos" ? saldos : item.badge ? unread : 0;

  const medir = useCallback(() => {
    const nav = navRef.current;
    const fila = medirRef.current;
    if (!nav || !fila) return;
    const anchoDisponible = nav.getBoundingClientRect().width;
    // Oculta (móvil/tableta) o sin medir todavía: no hay nada que decidir.
    if (anchoDisponible <= 0) return;
    const hijos = Array.from(fila.children) as HTMLElement[];
    if (hijos.length === 0) return;
    const anchos = hijos.map((h) => h.getBoundingClientRect().width);
    const anchoMas = (masMedidaRef.current?.getBoundingClientRect().width ?? 64) + 4;
    // Rect y offsetWidth comparten el zoom de `.app-escala`; el gap es 2px.
    const escala = nav.offsetWidth > 0 ? anchoDisponible / nav.offsetWidth : 1;
    const gap = 2 * escala;
    const total = anchos.reduce((a, b) => a + b, 0) + gap * (anchos.length - 1);
    if (total <= anchoDisponible + 0.5) {
      setVisibles((n) => (n === items.length ? n : items.length));
      return;
    }
    let acumulado = 0;
    let cuantos = 0;
    for (let i = 0; i < anchos.length; i++) {
      const conItem = acumulado + (i > 0 ? gap : 0) + (anchos[i] ?? 0);
      // Se reserva el hueco de «Más» para que nada quede recortado.
      if (conItem + gap + anchoMas <= anchoDisponible + 0.5) {
        acumulado = conItem;
        cuantos++;
      } else {
        break;
      }
    }
    setVisibles((n) => (n === cuantos ? n : cuantos));
  }, [items.length]);

  const firmaItems = items.map((i) => `${i.href}:${i.label}`).join("|");
  useLayoutEffect(() => {
    medir();
  }, [medir, firmaItems, unread, saldos]);

  useEffect(() => {
    const nav = navRef.current;
    const fila = medirRef.current;
    if (!nav) return;
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => medir()) : null;
    ro?.observe(nav);
    if (fila) ro?.observe(fila);
    window.addEventListener("resize", medir);
    let vigente = true;
    document.fonts?.ready.then(() => { if (vigente) medir(); }).catch(() => {});
    return () => {
      vigente = false;
      ro?.disconnect();
      window.removeEventListener("resize", medir);
    };
  }, [medir]);

  useEffect(() => {
    setMasAbierto(false);
    setCuenta(false);
  }, [pathname]);

  useEffect(() => {
    if (!masAbierto) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setMasAbierto(false);
      masBotonRef.current?.focus();
    };
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Node && masRef.current?.contains(e.target)) return;
      setMasAbierto(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [masAbierto]);

  useEffect(() => {
    if (!cuenta) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setCuenta(false);
      cuentaBotonRef.current?.focus();
    };
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Node && cuentaRef.current?.contains(e.target)) return;
      setCuenta(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [cuenta]);

  const visiblesSeguro = Math.min(visibles, items.length);
  const restantes = items.slice(visiblesSeguro);
  const hayMas = restantes.length > 0;
  const activoEnMas = restantes.some((item) => isNavActive(pathname, item.href));

  const itemBarra = (item: NavItem) => {
    const active = isNavActive(pathname, item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        className={cn(navItemClass(active), "shrink-0 whitespace-nowrap")}
        aria-current={active ? "page" : undefined}
      >
        {contenidoItem(item, active, contadorDe(item), "whitespace-nowrap")}
      </Link>
    );
  };

  const itemMenu = (item: NavItem) => {
    const active = isNavActive(pathname, item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        className={cn(navItemClass(active), "w-full")}
        aria-current={active ? "page" : undefined}
      >
        {contenidoItem(item, active, contadorDe(item), "flex-1")}
      </Link>
    );
  };

  return (
    <div
      data-nav-escritorio="superior"
      className="tarjeta relative z-30 hidden shrink-0 items-center gap-2 px-3 py-2 text-foreground lg:flex"
    >
      <div className="flex min-w-0 max-w-[240px] shrink items-center gap-2">
        <BrandLogo branding={branding} className="min-w-0" />
        <span className="kicker hidden min-w-0 truncate xl:block" title={kicker}>
          {kicker}
        </span>
      </div>

      <nav
        ref={navRef}
        aria-label="Secciones"
        className="relative flex min-w-0 flex-1 items-center gap-0.5"
      >
        {/* Medición invisible (sin enlaces ni semántica) para saber cuánto
            ocupan las entradas antes de decidir cuáles pasan a «Más». */}
        <div
          ref={medirRef}
          aria-hidden
          className="pointer-events-none invisible absolute left-0 top-0 flex items-center gap-0.5"
        >
          {items.map((item) => (
            <span
              key={item.href}
              className={cn(navItemClass(false), "shrink-0 whitespace-nowrap")}
            >
              {contenidoItem(item, false, contadorDe(item), "whitespace-nowrap")}
            </span>
          ))}
        </div>
        <span
          ref={masMedidaRef}
          aria-hidden
          className={cn(
            navItemClass(false),
            "pointer-events-none invisible absolute left-0 top-0 shrink-0 whitespace-nowrap"
          )}
        >
          Más
          <ChevronDown className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden />
        </span>

        <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-hidden">
          {items.slice(0, visiblesSeguro).map(itemBarra)}
        </div>

        {hayMas && (
          <div ref={masRef} className="relative shrink-0">
            <button
              ref={masBotonRef}
              type="button"
              aria-expanded={masAbierto}
              aria-controls={idMas}
              aria-haspopup="true"
              aria-label={
                activoEnMas ? "Más secciones (incluye la página actual)" : "Más secciones"
              }
              onClick={() => {
                setCuenta(false);
                setMasAbierto((v) => !v);
              }}
              className={cn(navItemClass(activoEnMas), "shrink-0 whitespace-nowrap")}
            >
              <span>Más</span>
              {activoEnMas && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-brand" />}
              <ChevronDown
                className={cn("h-4 w-4 shrink-0 transition-transform", masAbierto && "rotate-180")}
                strokeWidth={1.8}
                aria-hidden
              />
            </button>
            {masAbierto && (
              <div
                id={idMas}
                className="absolute right-0 top-full z-50 mt-1 max-h-[70vh] w-60 space-y-0.5 overflow-y-auto rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-pop"
              >
                {restantes.map(itemMenu)}
              </div>
            )}
          </div>
        )}
      </nav>

      <div className="flex shrink-0 items-center gap-1">
        {campana}
        <ThemeToggle initial={apariencia} />
        <div ref={cuentaRef} className="relative shrink-0">
          <button
            ref={cuentaBotonRef}
            type="button"
            onClick={() => {
              setMasAbierto(false);
              setCuenta((v) => !v);
            }}
            aria-label="Tu cuenta"
            aria-expanded={cuenta}
            aria-controls={idCuenta}
            aria-haspopup="dialog"
            title={userName}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-riel-activo text-[13px] font-bold text-riel-activo-texto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {initials(userName)}
          </button>
          {cuenta && (
            <div
              id={idCuenta}
              role="dialog"
              aria-label="Tu cuenta"
              className="absolute right-0 top-full z-50 mt-1 w-64 space-y-1 rounded-2xl border bg-popover p-2 text-popover-foreground shadow-pop"
            >
              <div className="px-2.5 pb-1.5 pt-1">
                <p className="truncate text-[14px] font-semibold">{userName}</p>
                <p className="text-[12px] text-text-3">
                  {role === "owner" ? "Propietario" : "Equipo"} · En línea
                </p>
              </div>
              <div className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[13.5px] text-text-2">
                Tema
                <ThemeToggle initial={apariencia} />
              </div>
              <BotonActivarAvisos className={navItemClass(false)} />
              <BotonInstalar className={navItemClass(false)} />
              <button
                type="button"
                onClick={onSalir}
                className={cn(navItemClass(false), "w-full")}
              >
                <LogOut className="h-5 w-5 shrink-0 text-text-3" strokeWidth={1.8} aria-hidden />
                Cerrar sesión
              </button>
              <p
                className="px-2.5 pb-1 pt-1.5 font-mono text-[10.5px] tracking-[0.06em] text-text-2"
                title={versionTitulo}
              >
                {version}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * 061 · D2 — El riel de iconos del escritorio: la marca arriba, las mismas
 * entradas del menú (según rol y banderas) como botones redondos, y abajo la
 * campana, Ajustes y la cuenta. La activa va rellena con la tinta del tema.
 */
function Riel({
  branding,
  groups,
  pathname,
  unread,
  saldos,
  userName,
  role,
  apariencia,
  campana,
  version,
  versionTitulo,
  onSalir,
  panel,
  expandido,
  onAlternar,
}: {
  branding: Branding;
  groups: ReturnType<typeof appNavGroups>;
  pathname: string;
  unread: number;
  saldos: number;
  userName: string;
  role: string;
  apariencia: Apariencia;
  campana: React.ReactNode;
  version: React.ReactNode;
  versionTitulo: string;
  onSalir: () => void;
  panel: (cerrar?: () => void) => React.ReactNode;
  expandido: boolean;
  onAlternar: () => void;
}) {
  const [cuenta, setCuenta] = useState(false);
  const cuentaRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!cuenta) return;
    const fuera = (e: MouseEvent) => {
      if (!cuentaRef.current?.contains(e.target as Node)) setCuenta(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCuenta(false);
    };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("keydown", escape);
    };
  }, [cuenta]);

  const boton = (item: NavItem) => {
    const active = isNavActive(pathname, item.href);
    const contador = item.badge === "saldos" ? saldos : item.badge ? unread : 0;
    return (
      <Tip key={item.href} texto={item.label}>
      <Link
        href={item.href}
        aria-label={item.badge === "saldos" && contador > 0 ? `${item.label}, ${contador} con saldo pendiente` : item.label}
        aria-current={active ? "page" : undefined}
        className={cn(
          "relative flex h-11 items-center rounded-full border transition-colors",
          "w-11 justify-center",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          active
            ? "border-transparent bg-riel-activo text-riel-activo-texto"
            : "border-border-strong text-text-2 hover:bg-accent hover:text-foreground"
        )}
      >
        <item.icon className="h-[19px] w-[19px] shrink-0" strokeWidth={1.8} aria-hidden />
        {contador > 0 && (
          <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-brand-fg">
            {contador > 99 ? "99+" : contador}
          </span>
        )}
      </Link>
      </Tip>
    );
  };

  // Un solo contenedor anima el ancho; el riel y el menú se cruzan por opacidad.
  return (
    <div
      data-nav-escritorio="lateral"
      className={cn(
        "tarjeta relative hidden shrink-0 overflow-hidden transition-[width] duration-300 ease-out motion-reduce:transition-none lg:block",
        expandido ? "w-[17rem]" : "w-[76px]"
      )}
    >
      <aside
        aria-label="Menú"
        inert={!expandido}
        className={cn(
          "absolute inset-y-0 left-0 flex w-[17rem] flex-col overflow-y-auto px-3 pb-3.5 pt-4 text-foreground transition-opacity duration-200 motion-reduce:transition-none",
          expandido ? "opacity-100 delay-100" : "pointer-events-none opacity-0"
        )}
      >
        {panel(onAlternar)}
      </aside>
    <nav
      aria-label="Secciones"
      inert={expandido}
      className={cn(
        "absolute inset-y-0 left-0 flex w-[76px] flex-col items-center py-4 transition-opacity duration-200 motion-reduce:transition-none",
        expandido ? "pointer-events-none opacity-0" : "opacity-100 delay-100"
      )}
    >
      <Tip texto="Abrir el menú">
        <button
          type="button"
          onClick={onAlternar}
          aria-label="Abrir el menú"
          className="group relative h-11 w-11 rounded-[14px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <BrandTile
            branding={branding}
            className="h-11 w-11 rounded-[14px] text-[18px] transition-opacity group-hover:opacity-0 group-focus-visible:opacity-0"
          />
          <span className="absolute inset-0 flex items-center justify-center rounded-[14px] bg-accent text-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
            <Menu className="h-5 w-5" strokeWidth={1.8} aria-hidden />
          </span>
        </button>
      </Tip>
      <div className="mt-3 flex min-h-0 w-full flex-1 flex-col items-center gap-2.5 overflow-y-auto px-3 pb-2 pt-4">
        {groups.map((g, i) => (
          <div key={g.title ?? i} className="flex flex-col items-center gap-2.5">
            {i > 0 && <span className="my-0.5 h-px w-6 bg-border" aria-hidden />}
            {g.items.map(boton)}
          </div>
        ))}
      </div>
      <div className="mt-3 flex w-full flex-col items-center gap-2.5">
        <Tip texto="Sonido de mensajes">
          <span className="flex h-11 w-11 items-center justify-center">{campana}</span>
        </Tip>
        <div ref={cuentaRef} className="relative">
          <Tip texto={userName} desactivado={cuenta}>
          <button
            type="button"
            onClick={() => setCuenta((v) => !v)}
            aria-label="Tu cuenta"
            aria-expanded={cuenta}
            aria-haspopup="dialog"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-riel-activo text-[13px] font-bold text-riel-activo-texto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {initials(userName)}
          </button>
          </Tip>
          {cuenta && (
            <div
              role="dialog"
              aria-label="Tu cuenta"
              className="absolute bottom-0 left-full z-50 ml-3 w-64 space-y-1 rounded-2xl border bg-popover p-2 text-popover-foreground shadow-pop"
            >
              <div className="px-2.5 pb-1.5 pt-1">
                <p className="truncate text-[14px] font-semibold">{userName}</p>
                <p className="text-[12px] text-text-3">
                  {role === "owner" ? "Propietario" : "Equipo"} · En línea
                </p>
              </div>
              <div className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[13.5px] text-text-2">
                Tema
                <ThemeToggle initial={apariencia} />
              </div>
              <BotonActivarAvisos className={navItemClass(false)} />
              <BotonInstalar className={navItemClass(false)} />
              <button
                type="button"
                onClick={onSalir}
                className={cn(navItemClass(false), "w-full")}
              >
                <LogOut className="h-5 w-5 shrink-0 text-text-3" strokeWidth={1.8} aria-hidden />
                Cerrar sesión
              </button>
              <p className="px-2.5 pb-1 pt-1.5 font-mono text-[10.5px] tracking-[0.06em] text-text-2" title={versionTitulo}>
                {version}
              </p>
            </div>
          )}
        </div>
      </div>
    </nav>
    </div>
  );
}

/**
 * Tooltip del riel. Va `fixed` y se mide al entrar: el riel scrollea
 * (`overflow`) y un tooltip absoluto quedaría recortado.
 */
function Tip({
  texto,
  children,
  desactivado = false,
  bloque = false,
}: {
  texto: string;
  children: React.ReactNode;
  desactivado?: boolean;
  bloque?: boolean;
}) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const mostrar = (e: React.SyntheticEvent<HTMLElement>) => {
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    // `.app-escala` aplica `zoom`: el rect viene en píxeles de pantalla y un
    // `fixed` dentro se multiplica por el zoom. Se divide para que coincida.
    const z = el.offsetWidth > 0 ? r.width / el.offsetWidth : 1;
    setPos({ x: (r.right + 10) / z, y: (r.top + r.height / 2) / z });
  };
  return (
    <span
      className={bloque ? "block w-full" : "inline-flex"}
      onMouseEnter={mostrar}
      onFocus={mostrar}
      onMouseLeave={() => setPos(null)}
      onBlur={() => setPos(null)}
      onClick={() => setPos(null)}
    >
      {children}
      {pos && !desactivado && (
        <span
          role="tooltip"
          style={{ left: pos.x, top: pos.y }}
          className="pointer-events-none fixed z-[60] -translate-y-1/2 whitespace-nowrap rounded-md bg-foreground px-2.5 py-1.5 text-[12px] font-semibold text-background shadow-pop"
        >
          {texto}
        </span>
      )}
    </span>
  );
}
