"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Clipboard, Copy, Pin, PinOff, Trash2, X, Search, PauseCircle, PlayCircle, RotateCcw, type LucideIcon } from "lucide-react";
import type { ForwardRefExoticComponent, SVGProps } from "react";
import { cn } from "@/lib/utils";
import { crearPortapapelesStore, type EntradaPortapapeles, type PortapapelesStore } from "@/lib/dock/portapapeles";

interface PanelPortapapelesProps {
  ancla: { left: number; top: number; width: number; height: number };
  alCerrar: (devolverFoco?: boolean) => void;
}

const ANCHO_MAX = 420;
const MARGEN = 8;
const SEPARACION = 12;
const ALTO_MAX_ITEM = 80;

function IconoTipo(tipo: EntradaPortapapeles["tipo"]): ForwardRefExoticComponent<SVGProps<SVGSVGElement>> {
  switch (tipo) {
    case "url":
      return Clipboard;
    case "clave":
      return Clipboard;
    default:
      return Clipboard;
  }
}

function FilaEntrada({
  entrada,
  busqueda,
  alCopiar,
  alFijar,
  alEliminar,
}: {
  entrada: EntradaPortapapeles;
  busqueda: string;
  alCopiar: (id: string) => void;
  alFijar: (id: string, fijar: boolean) => void;
  alEliminar: (id: string) => void;
}) {
  const texto = entrada.texto;
  const coincide = busqueda && texto.toLowerCase().includes(busqueda.toLowerCase());

  return (
    <button
      type="button"
      role="menuitem"
      className={cn(
        "flex items-start gap-2.5 p-2.5 rounded-xl w-full min-h-[48px] text-left outline-none transition-colors duration-150",
        "focus-visible:ring-2 focus-visible:ring-white/60",
        "cursor-pointer hover:bg-foreground/5",
        entrada.fijado && "bg-amber-500/10 ring-1 ring-inset ring-amber-500/30"
      )}
      onClick={() => alCopiar(entrada.id)}
      title={entrada.fijado ? "Fijado · Click para copiar" : "Click para copiar"}
    >
      <span
        className={cn(
          "shrink-0 size-5 mt-0.5 text-foreground/50",
          entrada.tipo === "clave" && "text-rose-400",
          entrada.fijado && "text-amber-400"
        )}
        aria-hidden
      >
        {(() => { const Icono = IconoTipo(entrada.tipo); return <Icono className="size-5" />; })()}
      </span>
      <div className="min-w-0 flex-1 flex flex-col gap-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={cn(
              "truncate block text-sm leading-snug font-medium",
              coincide && "bg-yellow-400/30 px-0.5 rounded",
              entrada.tipo === "clave" && "text-rose-300",
              entrada.tipo === "url" && "text-cyan-300"
            )}
          >
            {texto.length > 120 ? texto.slice(0, 120) + "…" : texto}
          </span>
          {entrada.fijado && (
            <Pin className="size-3.5 text-amber-400 shrink-0" aria-hidden />
          )}
        </div>
        <div className="flex items-center gap-2 text-[11px] text-foreground/40">
          <span className="font-mono truncate max-w-[200px]">
            {new Date(entrada.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-foreground/10 capitalize">{entrada.origen}</span>
          {entrada.tipo === "clave" && (
            <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300">Filtrado</span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" role="group" aria-label="Acciones de la entrada">
        <button
          type="button"
          className={cn(
            "p-1.5 rounded-lg text-foreground/50 hover:text-foreground hover:bg-foreground/10 transition-colors",
            entrada.fijado && "text-amber-400"
          )}
          onClick={(e) => { e.stopPropagation(); alFijar(entrada.id, !entrada.fijado); }}
          aria-label={entrada.fijado ? "Desfijar" : "Fijar"}
          aria-pressed={entrada.fijado}
        >
          {entrada.fijado ? <PinOff className="size-4" /> : <Pin className="size-4" />}
        </button>
        <button
          type="button"
          className="p-1.5 rounded-lg text-foreground/50 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
          onClick={(e) => { e.stopPropagation(); alEliminar(entrada.id); }}
          aria-label="Eliminar"
        >
          <Trash2 className="size-4" />
        </button>
      </div>
    </button>
  );
}

function Buscador({ valor, alCambiar, alLimpiar }: { valor: string; alCambiar: (v: string) => void; alLimpiar: () => void }) {
  return (
    <div className="relative flex items-center gap-2 px-3 py-2 border-b border-foreground/10">
      <Search className="size-4.5 text-foreground/40 shrink-0" aria-hidden />
      <input
        type="search"
        value={valor}
        onChange={(e) => alCambiar(e.target.value)}
        placeholder="Buscar en el historial…"
        className="flex-1 bg-transparent text-foreground placeholder:text-foreground/40 text-sm outline-none"
        aria-label="Buscar en el historial del portapapeles"
      />
      {valor && (
        <button
          type="button"
          onClick={alLimpiar}
          className="p-1 rounded-lg text-foreground/40 hover:text-foreground hover:bg-foreground/10 transition-colors"
          aria-label="Limpiar búsqueda"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

function Cabecera({ pausado, alAlternarPausa, alBorrarTodo, alCerrar }: {
  pausado: boolean;
  alAlternarPausa: () => void;
  alBorrarTodo: () => void;
  alCerrar: () => void;
}) {
  return (
    <div className="flex items-center justify-between px-3 py-2 border-b border-foreground/10">
      <div className="flex items-center gap-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-foreground/10 text-foreground/80">
          <Clipboard className="size-4.5" aria-hidden />
        </span>
        <span className="text-sm font-semibold truncate">Portapapeles</span>
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={alAlternarPausa}
          className={cn(
            "p-1.5 rounded-lg transition-colors",
            pausado
              ? "text-amber-400 bg-amber-500/10 hover:bg-amber-500/20"
              : "text-foreground/50 hover:text-foreground hover:bg-foreground/10"
          )}
          aria-label={pausado ? "Reanudar captura" : "Pausar captura"}
          aria-pressed={pausado}
          title={pausado ? "Captura pausada · Click para reanudar" : "Captura activa · Click para pausar"}
        >
          {pausado ? <PlayCircle className="size-4.5" /> : <PauseCircle className="size-4.5" />}
        </button>
        <button
          type="button"
          onClick={alBorrarTodo}
          className="p-1.5 rounded-lg text-foreground/50 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
          aria-label="Borrar todo el historial"
          title="Borrar todo (los fijados se conservan)"
        >
          <Trash2 className="size-4.5" />
        </button>
        <button
          type="button"
          onClick={alCerrar}
          className="p-1.5 rounded-lg text-foreground/50 hover:text-foreground hover:bg-foreground/10 transition-colors"
          aria-label="Cerrar panel"
        >
          <X className="size-4.5" />
        </button>
      </div>
    </div>
  );
}

function EstadoVacio({ pausado, hayFijados }: { pausado: boolean; hayFijados: boolean }) {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-8 text-center text-foreground/50">
      <Clipboard className="size-12 mb-3 opacity-50" aria-hidden />
      <p className="text-sm font-medium mb-1">
        {pausado ? "Captura pausada" : "Historial vacío"}
      </p>
      <p className="text-[12px] leading-snug">
        {pausado
          ? "Click en «Reanudar» para volver a guardar lo que copies."
          : hayFijados
          ? "Solo se muestran elementos fijados. Desfija o añade nuevos."
          : "Lo que copies aparecerá aquí automáticamente."}
      </p>
    </div>
  );
}

export default function PanelPortapapeles({ ancla, alCerrar }: PanelPortapapelesProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [entrado, setEntrado] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const [store] = useState<PortapapelesStore>(() => crearPortapapelesStore());
  const [items, setItems] = useState<EntradaPortapapeles[]>([]);

  useEffect(() => {
    const actualizar = () => setItems(store.obtenerTodos());
    actualizar();
    window.addEventListener("starseed:portapapeles", actualizar);
    const id = window.setInterval(actualizar, 1000);
    return () => {
      window.removeEventListener("starseed:portapapeles", actualizar);
      window.clearInterval(id);
    };
  }, [store]);

  const itemsFiltrados = useMemo(() => {
    if (!busqueda) return items;
    const q = busqueda.toLowerCase();
    return items.filter((e) => e.texto.toLowerCase().includes(q));
  }, [items, busqueda]);

  const hayFijados = items.some((e) => e.fijado);
  const pausado = store.estaPausado();

  useEffect(() => {
    const id = requestAnimationFrame(() => setEntrado(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const primero = panelRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])');
    primero?.focus();
  }, [itemsFiltrados.length, busqueda]);

  const posicion = useMemo(() => {
    const vw = typeof window === "undefined" ? 1024 : window.innerWidth;
    const vh = typeof window === "undefined" ? 768 : window.innerHeight;
    const ancho = Math.min(ANCHO_MAX, vw - MARGEN * 2);
    const centro = ancla.left + ancla.width / 2;
    const izq = Math.max(MARGEN, Math.min(vw - ancho - MARGEN, centro - ancho / 2));
    const espacioArriba = ancla.top - SEPARACION - MARGEN;
    const arriba = espacioArriba >= 280 || espacioArriba >= vh - (ancla.top + ancla.height) - SEPARACION - MARGEN;
    return arriba
      ? { left: izq, width: ancho, bottom: vh - ancla.top + SEPARACION, maxHeight: Math.max(200, espacioArriba) }
      : { left: izq, width: ancho, top: ancla.top + ancla.height + SEPARACION, maxHeight: Math.max(200, vh - (ancla.top + ancla.height) - SEPARACION - MARGEN) };
  }, [ancla]);

  const alTeclear = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    const panel = panelRef.current;
    if (!panel) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      alCerrar(true);
      return;
    }
    const filas = Array.from(panel.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])'));
    if (filas.length === 0) return;
    const i = filas.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") { e.preventDefault(); filas[(i + 1 + filas.length) % filas.length].focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); filas[(i - 1 + filas.length) % filas.length].focus(); }
    else if (e.key === "Home") { e.preventDefault(); filas[0].focus(); }
    else if (e.key === "End") { e.preventDefault(); filas[filas.length - 1].focus(); }
  }, [alCerrar]);

  const alCopiar = useCallback((id: string) => {
    const texto = store.recopiar(id);
    if (texto && navigator.clipboard) {
      navigator.clipboard.writeText(texto).catch(() => {});
    }
    alCerrar(false);
  }, [store, alCerrar]);

  const alFijar = useCallback((id: string, fijar: boolean) => {
    if (fijar) store.fijar(id);
    else store.desfijar(id);
  }, [store]);

  const alEliminar = useCallback((id: string) => {
    store.eliminar(id);
  }, [store]);

  const alBorrarTodo = useCallback(() => {
    store.borrarTodo(false);
  }, [store]);

  const alAlternarPausa = useCallback(() => {
    if (store.estaPausado()) store.reanudar();
    else store.pausar();
  }, [store]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <>
      <div
        data-dock-portapapeles-telon=""
        className="fixed inset-0 z-[88] cursor-default bg-black/20"
        onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); alCerrar(true); }}
        onContextMenu={(e) => e.preventDefault()}
        aria-hidden
      />
      <div
        ref={panelRef}
        role="menu"
        aria-label="Historial del portapapeles"
        aria-orientation="vertical"
        data-dock-portapapeles=""
        onKeyDown={alTeclear}
        onContextMenu={(e) => e.preventDefault()}
        style={{
          position: "fixed",
          left: posicion.left,
          width: posicion.width,
          maxHeight: posicion.maxHeight,
          ...(posicion.bottom !== undefined ? { bottom: posicion.bottom } : { top: posicion.top }),
        }}
        className={cn(
          "fixed z-[89] flex flex-col overflow-hidden rounded-3xl",
          "glass-depth glass-edge border border-foreground/15 bg-card/60 text-foreground backdrop-blur-3xl dark:bg-black/55",
          "shadow-[0_18px_60px_rgba(0,0,0,0.45)]",
          "transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none",
          entrado ? "translate-y-0 scale-100 opacity-100" : "translate-y-2 scale-[0.98] opacity-0 motion-reduce:translate-y-0 motion-reduce:scale-100 motion-reduce:opacity-100"
        )}
      >
        <Cabecera
          pausado={pausado}
          alAlternarPausa={alAlternarPausa}
          alBorrarTodo={alBorrarTodo}
          alCerrar={() => alCerrar(true)}
        />
        <Buscador
          valor={busqueda}
          alCambiar={setBusqueda}
          alLimpiar={() => setBusqueda("")}
        />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {itemsFiltrados.length === 0 ? (
            <EstadoVacio pausado={pausado} hayFijados={hayFijados} />
          ) : (
            <>
              {itemsFiltrados.some((e) => e.fijado) && (
                <div className="px-3 py-2 border-b border-foreground/10">
                  <p className="px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-foreground/50">Fijados</p>
                </div>
              )}
              <div className="px-2 py-1 space-y-1" role="list">
                {itemsFiltrados
                  .filter((e) => e.fijado)
                  .map((entrada) => (
                    <FilaEntrada
                      key={entrada.id}
                      entrada={entrada}
                      busqueda={busqueda}
                      alCopiar={alCopiar}
                      alFijar={alFijar}
                      alEliminar={alEliminar}
                    />
                  ))}
              </div>
              {itemsFiltrados.some((e) => !e.fijado) && (
                <div className="px-3 py-2 border-t border-foreground/10">
                  <p className="px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-foreground/50">Historial</p>
                </div>
              )}
              <div className="px-2 pb-2 space-y-1" role="list">
                {itemsFiltrados
                  .filter((e) => !e.fijado)
                  .map((entrada) => (
                    <FilaEntrada
                      key={entrada.id}
                      entrada={entrada}
                      busqueda={busqueda}
                      alCopiar={alCopiar}
                      alFijar={alFijar}
                      alEliminar={alEliminar}
                    />
                  ))}
              </div>
            </>
          )}
        </div>
      </div>
    </>,
    document.body
  );
}