"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { publicarLista, unaALaVez } from "@/lib/lista-compartida";
import {
  anexar,
  estadoDe,
  FILTROS_VACIOS,
  marcarFijado,
  parametrosDeLista,
  quitarChat,
  refrescar,
  type ChatDeLista,
  type EstadoLista,
  type FiltrosLista,
  type PaginaLista,
} from "@/lib/lista-por-partes";

async function pedirPagina(params: URLSearchParams): Promise<PaginaLista | null> {
  const res = await fetch(`/api/conversations?${params.toString()}`).catch(() => null);
  if (!res?.ok) return null;
  return (await res.json().catch(() => null)) as PaginaLista | null;
}

/**
 * 113 — La lista de chats de la Bandeja: 30 por página, filtros en el
 * servidor, y una sola recarga por ráfaga de eventos.
 */
export function useListaChats(selectedId: string | null) {
  const [filtros, setFiltros] = useState<FiltrosLista>(FILTROS_VACIOS);
  const [estado, setEstado] = useState<EstadoLista | null>(null);
  // Los filtros de lo que se ve: mientras difieran, la lista está vieja.
  const [aplicados, setAplicados] = useState<FiltrosLista>(FILTROS_VACIOS);
  const [etapas, setEtapas] = useState<string[]>([]);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [errorMas, setErrorMas] = useState(false);
  const [errorInicial, setErrorInicial] = useState(false);
  /** El chat abierto, esté o no entre los cargados. */
  const [abierta, setAbierta] = useState<ChatDeLista | null>(null);

  const estadoRef = useRef(estado);
  const filtrosRef = useRef(filtros);
  filtrosRef.current = filtros;
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;
  // Cambia con los filtros: una respuesta de otra vista se descarta.
  const vuelta = useRef(0);
  const listaDe = useRef(-1);
  const pidiendoMas = useRef(false);
  const tocados = useRef(new Set<string>());
  /** Eventos vistos: los que lleguen durante una carga se revisan al acabar. */
  const avisos = useRef(0);
  const juntasRef = useRef<() => unknown>(() => {});

  const guardar = useCallback((siguiente: EstadoLista) => {
    estadoRef.current = siguiente;
    setEstado(siguiente);
    publicarLista(siguiente.chats);
  }, []);

  const recibir = useCallback((pagina: PaginaLista) => {
    if (pagina.etapas) setEtapas(pagina.etapas);
    const mia = [...(pagina.incluidas ?? []), ...pagina.conversations].find(
      (c) => c.id === selectedRef.current
    );
    if (mia) setAbierta(mia);
  }, []);

  /** Lee desde el principio hasta cubrir `cuantos` (cambio de vista o reconexión). */
  const leerVentana = useCallback(
    async (cuantos: number): Promise<boolean> => {
      const de = vuelta.current;
      const f = filtrosRef.current;
      const abiertaId = selectedRef.current;
      const antes = avisos.current;
      let pagina = await pedirPagina(
        parametrosDeLista(f, {
          limit: Math.min(100, Math.max(30, cuantos)),
          incluir: abiertaId ? [abiertaId] : [],
        })
      );
      if (de !== vuelta.current) return false;
      if (!pagina) {
        setErrorInicial(true);
        return false;
      }
      recibir(pagina);
      let nuevo = estadoDe(pagina);
      while (nuevo.cursor && nuevo.chats.length < cuantos) {
        const cursor: string = nuevo.cursor;
        pagina = await pedirPagina(parametrosDeLista(f, { cursor, limit: 100 }));
        if (de !== vuelta.current) return false;
        if (!pagina) break;
        nuevo = anexar(nuevo, pagina, cursor, f.vista);
      }
      listaDe.current = de;
      setErrorInicial(false);
      setErrorMas(false);
      guardar(nuevo);
      setAplicados(f);
      if (avisos.current !== antes) void juntasRef.current();
      return true;
    },
    [guardar, recibir]
  );

  const refrescarCabeza = useCallback(async () => {
    const de = vuelta.current;
    // Sin lista de esta vista todavía: la carga en curso lo revisa al acabar.
    if (listaDe.current !== de) return;
    const f = filtrosRef.current;
    const ids = [...tocados.current];
    tocados.current.clear();
    const abiertaId = selectedRef.current;
    const incluir = [...new Set([...(abiertaId ? [abiertaId] : []), ...ids])];
    const pagina = await pedirPagina(parametrosDeLista(f, { incluir }));
    if (de !== vuelta.current || !pagina || !estadoRef.current) {
      for (const id of ids) tocados.current.add(id);
      return;
    }
    recibir(pagina);
    const r = refrescar(estadoRef.current, pagina, ids, f.vista);
    if (r.hueco) {
      await leerVentana(estadoRef.current.chats.length);
      return;
    }
    guardar(r.estado);
    // Publica también los tocados que la vista no muestra: el aviso del sistema
    // saca de aquí el nombre.
    if (pagina.incluidas) publicarLista([...r.estado.chats, ...pagina.incluidas]);
  }, [guardar, leerVentana, recibir]);

  const juntas = useMemo(() => unaALaVez(refrescarCabeza), [refrescarCabeza]);
  juntasRef.current = juntas;
  const refrescarLista = useCallback(
    (id?: string) => {
      if (id) tocados.current.add(id);
      avisos.current++;
      return juntas();
    },
    [juntas]
  );
  const reconciliar = useCallback(
    () => leerVentana(estadoRef.current?.chats.length ?? 30),
    [leerVentana]
  );

  // Primera carga y cada cambio de filtros.
  const clave = parametrosDeLista(filtros).toString();
  useEffect(() => {
    vuelta.current++;
    pidiendoMas.current = false;
    setCargandoMas(false);
    setErrorMas(false);
    setErrorInicial(false);
    void leerVentana(30);
  }, [clave, leerVentana]);

  const cargarMas = useCallback(async (): Promise<ChatDeLista[] | null> => {
    const actual = estadoRef.current;
    const de = vuelta.current;
    if (!actual?.cursor || pidiendoMas.current || listaDe.current !== de) return null;
    const cursor = actual.cursor;
    const f = filtrosRef.current;
    pidiendoMas.current = true;
    setCargandoMas(true);
    setErrorMas(false);
    const pagina = await pedirPagina(parametrosDeLista(f, { cursor }));
    if (de !== vuelta.current) return null;
    pidiendoMas.current = false;
    setCargandoMas(false);
    if (!pagina) {
      setErrorMas(true);
      return null;
    }
    const nuevo = anexar(estadoRef.current!, pagina, cursor, f.vista);
    guardar(nuevo);
    return nuevo.chats;
  }, [guardar]);

  const quitar = useCallback(
    (id: string) => {
      tocados.current.delete(id);
      if (estadoRef.current) guardar(quitarChat(estadoRef.current, id));
      setAbierta((a) => (a?.id === id ? null : a));
    },
    [guardar]
  );
  const marcar = useCallback(
    (id: string, pinnedAt: string | null) => {
      if (estadoRef.current) {
        guardar(marcarFijado(estadoRef.current, id, pinnedAt, filtrosRef.current.vista));
      }
      setAbierta((a) => (a?.id === id ? { ...a, pinnedAt } : a));
    },
    [guardar]
  );

  const cargado = estado?.chats.find((c) => c.id === selectedId) ?? null;
  useEffect(() => {
    if (cargado) setAbierta(cargado);
  }, [cargado]);
  const seleccionada = cargado ?? (abierta?.id === selectedId ? abierta : null);
  // Abierto desde fuera de lo cargado (búsqueda de mensajes, atajo…): se pide.
  const falta = Boolean(selectedId) && !seleccionada;
  useEffect(() => {
    if (!falta) return;
    const id = selectedRef.current!;
    void pedirPagina(parametrosDeLista(FILTROS_VACIOS, { limit: 1, incluir: [id] })).then((p) => {
      const chat = p?.incluidas?.find((c) => c.id === id);
      if (chat && selectedRef.current === id) setAbierta(chat);
    });
  }, [falta, selectedId]);

  return {
    chats: estado?.chats ?? null,
    hayMas: estado?.hayMas ?? false,
    etapas,
    aplicados,
    atenuada: parametrosDeLista(aplicados).toString() !== clave,
    cargandoMas,
    errorMas,
    errorInicial,
    seleccionada,
    /** El chat que se va a abrir y ya se trajo aparte. */
    recordar: setAbierta,
    setFiltros,
    cargarMas,
    refrescarLista,
    reconciliar,
    quitar,
    marcar,
  };
}

/** Un chat concreto, esté o no cargado (enlace directo o `?contact=`). */
export async function buscarChat(que: { id: string } | { contacto: string }): Promise<ChatDeLista | null | undefined> {
  const p = new URLSearchParams({ limit: "1" });
  if ("id" in que) p.set("incluir", que.id);
  else p.set("contacto", que.contacto);
  const pagina = await pedirPagina(p);
  // undefined: no se pudo preguntar; null: no existe.
  if (!pagina) return undefined;
  return ("id" in que ? pagina.incluidas?.[0] : pagina.conversations[0]) ?? null;
}
