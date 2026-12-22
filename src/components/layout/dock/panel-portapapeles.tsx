"use client";

/**
 * Panel del portapapeles del OS (DCK1220A) — se abre desde la función rápida «Portapapeles»
 * del dock. Enseña lo copiado dentro de StarSeed en esta sesión: buscarlo, copiarlo otra vez,
 * fijarlo, quitarlo, borrar lo no fijado (con confirmación aquí mismo) y pausar el historial. Si el navegador lo permite, también
 * puede apuntar lo que hay ahora en el portapapeles del sistema.
 */

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ClipboardList, ClipboardPaste, Copy, Pause, Pin, PinOff, Play, Search, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { portapapelesOS, type ElementoPortapapeles } from "@/lib/portapapeles/historial-portapapeles";

function useHistorialPortapapeles() {
  const instantanea = useRef<{ lista: ElementoPortapapeles[]; pausado: boolean }>({ lista: portapapelesOS.elementos(), pausado: portapapelesOS.pausado() });
  const suscribir = useCallback((fn: () => void) => portapapelesOS.suscribir(() => {
    instantanea.current = { lista: portapapelesOS.elementos(), pausado: portapapelesOS.pausado() };
    fn();
  }), []);
  return useSyncExternalStore(suscribir, () => instantanea.current, () => instantanea.current);
}

const BTN = "grid size-11 min-h-11 shrink-0 place-items-center rounded-lg text-foreground/60 transition-colors duration-150 cursor-pointer hover:bg-foreground/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70 motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-40";
const BTN_TEXTO = "min-h-11 cursor-pointer rounded-lg px-3 text-xs font-semibold hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70";

/** Sin mayúsculas ni acentos, para que «cancion» encuentre «Canción». */
const llano = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export default function PanelPortapapeles({ alCerrar }: { alCerrar: () => void }) {
  const { lista, pausado } = useHistorialPortapapeles();
  const [aviso, setAviso] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const raiz = useRef<HTMLDivElement | null>(null);
  const papelera = useRef<HTMLButtonElement | null>(null);
  const visibles = lista.filter((e) => llano(e.texto).includes(llano(busqueda.trim())));
  const escribir = typeof navigator !== "undefined" && !!window.isSecureContext && typeof navigator.clipboard?.writeText === "function";
  const leer = typeof navigator !== "undefined" && !!window.isSecureContext && typeof navigator.clipboard?.readText === "function";

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") alCerrar(); };
    const fuera = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (raiz.current && t && !raiz.current.contains(t) && !t.closest?.("[data-funcion-rapida='portapapeles']")) alCerrar();
    };
    window.addEventListener("keydown", tecla);
    window.addEventListener("pointerdown", fuera, true);
    raiz.current?.focus();
    return () => {
      window.removeEventListener("keydown", tecla);
      window.removeEventListener("pointerdown", fuera, true);
    };
  }, [alCerrar]);

  useEffect(() => {
    if (!aviso) return;
    const id = setTimeout(() => setAviso(null), 2500);
    return () => clearTimeout(id);
  }, [aviso]);

  const copiar = async (e: ElementoPortapapeles) => {
    try {
      await navigator.clipboard.writeText(e.texto);
      portapapelesOS.anotar(e.texto);
      setAviso("Copiado. Ya puedes pegarlo donde quieras.");
    } catch {
      setAviso("El navegador no dejó copiar. Selecciona el texto y usa Ctrl+C.");
    }
  };

  const cancelarBorrado = () => {
    setConfirmando(false);
    papelera.current?.focus();
  };

  // Escape deshace primero lo que está a medias (confirmación o búsqueda); después cierra.
  const escapar = (ev: React.KeyboardEvent) => {
    if (ev.key !== "Escape" || (!confirmando && !busqueda)) return;
    ev.stopPropagation();
    ev.preventDefault();
    if (confirmando) cancelarBorrado();
    else setBusqueda("");
  };

  const traerDelSistema = async () => {
    try {
      const texto = await navigator.clipboard.readText();
      setAviso(portapapelesOS.anotar(texto) ? "Añadido lo que había en el portapapeles." : "No se añadió: estaba vacío, en pausa o parecía una clave.");
    } catch {
      setAviso("El navegador no dio permiso para leer el portapapeles.");
    }
  };

  return (
    <div
      ref={raiz}
      tabIndex={-1}
      role="dialog"
      aria-label="Portapapeles"
      data-panel-portapapeles=""
      onKeyDown={escapar}
      className="pointer-events-auto w-[min(92vw,380px)] rounded-3xl border border-foreground/15 bg-card/75 p-3 shadow-2xl backdrop-blur-2xl outline-none"
    >
      <div className="mb-2 flex items-center gap-2">
        <ClipboardList className="size-4 text-sky-200" aria-hidden />
        <h4 className="min-w-0 flex-1 text-xs font-bold uppercase tracking-wider text-foreground/80">Portapapeles</h4>
        <button type="button" className={BTN} onClick={alCerrar} title="Cerrar" aria-label="Cerrar el portapapeles">
          <X className="size-4" />
        </button>
      </div>

      {/* Cabecera en dos filas: así los botones de 44 px caben en un móvil de 320 px. */}
      <div className="mb-2 flex items-center">
        <label className="mr-1 flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-xl border border-foreground/15 bg-foreground/[0.04] px-2 focus-within:ring-2 focus-within:ring-sky-300/70">
          <Search className="size-3.5 shrink-0 text-foreground/60" aria-hidden />
          <input
            type="search"
            value={busqueda}
            onChange={(ev) => setBusqueda(ev.target.value)}
            aria-label="Buscar en lo copiado"
            placeholder="Buscar"
            className="w-full min-w-0 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground sm:text-xs"
          />
        </label>
        <button
          type="button"
          className={BTN}
          onClick={() => void traerDelSistema()}
          aria-disabled={!leer || undefined}
          disabled={!leer}
          title={leer ? "Añadir lo que hay ahora en el portapapeles del sistema" : "Este navegador no deja leer el portapapeles del sistema"}
          aria-label="Añadir lo que hay en el portapapeles del sistema"
        >
          <ClipboardPaste className="size-4" />
        </button>
        <button
          type="button"
          className={cn(BTN, pausado && "bg-amber-400/20 text-foreground ring-1 ring-amber-400/60")}
          onClick={() => portapapelesOS.pausar(!pausado)}
          aria-pressed={pausado}
          title={pausado ? "Reanudar: volver a apuntar lo que copies" : "Pausar: dejar de apuntar lo que copies"}
          aria-label={pausado ? "Reanudar el historial" : "Pausar el historial"}
        >
          {pausado ? <Play className="size-4" /> : <Pause className="size-4" />}
        </button>
        <button
          ref={papelera}
          type="button"
          className={BTN}
          onClick={() => setConfirmando(true)}
          disabled={!lista.some((e) => !e.fijado)}
          aria-expanded={confirmando}
          title="Borrar todo lo que no esté fijado"
          aria-label="Borrar el historial (lo fijado se queda)"
        >
          <Trash2 className="size-4" />
        </button>
      </div>

      <p className="mb-2 text-[10px] leading-snug text-muted-foreground">
        Lo que copias dentro de StarSeed en esta sesión. Se queda solo en esta pestaña y nunca guarda lo que parece una clave ni lo copiado de campos de contraseña.
        {pausado && <strong className="ml-1 text-amber-300">En pausa.</strong>}
      </p>

      {confirmando && (
        <div role="group" aria-label="Confirmar el borrado" className="mb-2 flex flex-wrap items-center justify-end gap-1 rounded-2xl border border-red-400/40 bg-red-400/10 px-2 py-1">
          <span className="flex-1 basis-40 text-xs text-foreground">¿Borrar todo lo no fijado?</span>
          <button type="button" autoFocus className={BTN_TEXTO} onClick={cancelarBorrado}>Cancelar</button>
          <button
            type="button"
            className={cn(BTN_TEXTO, "bg-red-600 text-white hover:bg-red-700")}
            onClick={() => { portapapelesOS.borrar(); setConfirmando(false); raiz.current?.focus(); }}
          >
            Sí, borrar
          </button>
        </div>
      )}

      {lista.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-foreground/15 px-3 py-6 text-center text-xs text-muted-foreground">
          Aún no has copiado nada. Selecciona un texto y pulsa Ctrl+C (⌘C en Mac).
        </p>
      ) : visibles.length === 0 ? (
        <p className="px-3 py-4 text-center text-xs text-muted-foreground">Nada coincide con la búsqueda.</p>
      ) : (
        <ul className="max-h-[min(18rem,40dvh)] space-y-1.5 overflow-y-auto pr-0.5">
          {visibles.map((e) => (
            <li key={e.id} className={cn("flex items-center rounded-2xl border px-2 py-1", e.fijado ? "border-sky-300/30 bg-sky-300/[0.06]" : "border-foreground/10 bg-foreground/[0.03]")}>
              <button
                type="button"
                onClick={() => void copiar(e)}
                aria-disabled={!escribir || undefined}
                disabled={!escribir}
                title={escribir ? "Copiar otra vez" : "Este navegador no deja escribir en el portapapeles aquí"}
                aria-label={`Copiar otra vez: ${e.texto.slice(0, 60)}`}
                className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-lg text-left text-xs text-foreground/85 transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70 motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Copy className="size-3.5 shrink-0 text-foreground/50" aria-hidden />
                <span className="line-clamp-3 min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">{e.texto}</span>
              </button>
              <button
                type="button"
                className={BTN}
                onClick={() => portapapelesOS.fijar(e.id, !e.fijado)}
                aria-pressed={e.fijado}
                aria-label={`${e.fijado ? "Soltar" : "Fijar"}: ${e.texto.slice(0, 60)}`}
                title={e.fijado ? "Soltar (podrá borrarse)" : "Fijar (no se borra)"}
              >
                {e.fijado ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
              </button>
              <button type="button" className={BTN} onClick={() => { portapapelesOS.quitar(e.id); raiz.current?.focus(); }} aria-label={`Quitar: ${e.texto.slice(0, 60)}`} title="Quitar del historial">
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div role="status" aria-live="polite" className="min-h-4 pt-1.5 text-[10px] text-sky-200/90">{aviso}</div>
    </div>
  );
}
