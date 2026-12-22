"use client";

/**
 * Funciones rápidas del dock (Atrás, Deshacer, Rehacer, Portapapeles, Editar funciones…)
 * ─────────────────────────────────────────────────────────────────────────────
 * DCK1220A · Rediseño pedido por Maggasukha: van como iconos sueltos («tipo png»), sin el
 * botón circular de las apps, con su icono propio, y separadas de las apps por una línea
 * vertical. Cada una hace de verdad lo que dice o se desactiva diciendo por qué (el
 * estado lo decide `estadoFuncionBasica`, puro y probado en `@/lib/dock/funciones-basicas`).
 *
 * Aquí viven:
 *   · `GrupoFuncionesRapidas` — los glifos (≥ 44 px de área de toque, foco visible);
 *   · `SeparadorDock` — la línea Trinity Liquid Crystal entre funciones y apps;
 *   · `useContextoFunciones` — qué se puede hacer ahora (atrás, deshacer, portapapeles…);
 *   · `useCapturaPortapapeles` — apunta en el historial lo que se copia dentro del OS.
 */

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { DOCK_ICON_MAP, DOCK_FALLBACK_ICON } from "../dock-config";
import {
  CATALOGO_FUNCIONES_BASICAS,
  estadoFuncionBasica,
  iconoParaDock,
  type AccionBasica,
  type ConfigFuncionBasica,
  type ContextoFunciones,
} from "@/lib/dock/funciones-basicas";
import { estadoDeshacer, suscribirDeshacer } from "@/lib/navegacion/deshacer-activo";
import { portapapelesOS, pareceSecreto } from "@/lib/portapapeles/historial-portapapeles";

const ICONOS_VALIDOS = Object.keys(DOCK_ICON_MAP);

/** Navigation API (Chromium, Safari 26+, Firefox 147+): sabe si hay página anterior/siguiente. */
type NavegacionAPI = { canGoBack?: boolean; canGoForward?: boolean };
function navegacionAPI(): NavegacionAPI | null {
  if (typeof window === "undefined") return null;
  const nav = (window as unknown as { navigation?: NavegacionAPI }).navigation;
  return nav && typeof nav.canGoBack === "boolean" ? nav : null;
}

export function portapapelesDisponible(): boolean {
  if (typeof window === "undefined") return false;
  return !!window.isSecureContext && typeof navigator !== "undefined" && typeof navigator.clipboard?.writeText === "function";
}

/** Rutas vistas en esta sesión (respaldo cuando el navegador no tiene Navigation API). */
let rutasVistas = 0;

export function useContextoFunciones(pathname: string | null): ContextoFunciones {
  const [deshacer, setDeshacer] = useState(() => estadoDeshacer());
  const [nav, setNav] = useState({ atras: false, adelante: false, portapapeles: false });

  useEffect(() => {
    const leer = () => {
      const e = estadoDeshacer();
      setDeshacer((prev) =>
        prev.deshacer.posible === e.deshacer.posible && prev.deshacer.donde === e.deshacer.donde &&
        prev.rehacer.posible === e.rehacer.posible && prev.rehacer.donde === e.rehacer.donde ? prev : e,
      );
    };
    leer();
    return suscribirDeshacer(leer);
  }, []);

  useEffect(() => {
    rutasVistas += 1;
    // La Navigation API se actualiza después de la navegación: se lee en el siguiente cuadro.
    const id = requestAnimationFrame(() => {
      const api = navegacionAPI();
      setNav({
        atras: api ? !!api.canGoBack : rutasVistas > 1,
        adelante: api ? !!api.canGoForward : true,
        portapapeles: portapapelesDisponible(),
      });
    });
    return () => cancelAnimationFrame(id);
  }, [pathname]);

  return { puedeAtras: nav.atras, puedeAdelante: nav.adelante, deshacer: deshacer.deshacer, rehacer: deshacer.rehacer, portapapeles: nav.portapapeles };
}

/** ¿El elemento es un campo seguro cuyo contenido nunca se apunta? */
function esCampoSeguro(el: Element | null): boolean {
  if (!el) return false;
  if (el.closest("[data-portapapeles='no']")) return true;
  if (el instanceof HTMLInputElement) {
    if (el.type === "password") return true;
    const ac = (el.getAttribute("autocomplete") ?? "").toLowerCase();
    if (/(current-password|new-password|one-time-code|cc-number|cc-csc)/.test(ac)) return true;
  }
  return false;
}

function textoCopiado(): string {
  const activo = document.activeElement;
  if (activo instanceof HTMLInputElement || activo instanceof HTMLTextAreaElement) {
    const { selectionStart: a, selectionEnd: b, value } = activo;
    if (a != null && b != null && b > a) return value.slice(a, b);
  }
  return window.getSelection()?.toString() ?? "";
}

/** Apunta en el historial del portapapeles lo que se copia o corta dentro del OS. */
export function useCapturaPortapapeles() {
  useEffect(() => {
    const alCopiar = (e: ClipboardEvent) => {
      if (esCampoSeguro(document.activeElement) || esCampoSeguro(e.target instanceof Element ? e.target : null)) return;
      // Si quien copia escribió su propio texto en el evento, ese es el que vale.
      const propio = e.clipboardData?.getData("text/plain");
      const texto = propio || textoCopiado();
      if (texto && !pareceSecreto(texto)) portapapelesOS.anotar(texto);
    };
    document.addEventListener("copy", alCopiar);
    document.addEventListener("cut", alCopiar);
    return () => {
      document.removeEventListener("copy", alCopiar);
      document.removeEventListener("cut", alCopiar);
    };
  }, []);
}

export function SeparadorDock({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      data-dock-separador=""
      className={cn(
        "relative shrink-0 self-start grid place-items-center px-1 lg:px-1.5",
        compact ? "h-11 sm:h-9 lg:h-12" : "h-12 lg:h-16",
        className,
      )}
    >
      {/* Línea de cristal: degradado Trinity (azul Zenith → blanco → carmesí Anchor) con un halo suave. */}
      <span
        aria-hidden
        className="block h-[78%] w-px rounded-full bg-gradient-to-b from-transparent via-sky-200/55 to-transparent shadow-[0_0_6px_rgba(125,211,252,0.35)]"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-200/70 shadow-[0_0_6px_rgba(220,20,60,0.6)]"
      />
    </div>
  );
}

export function GrupoFuncionesRapidas({
  funciones,
  contexto,
  alPulsar,
  compact = false,
  activa,
}: {
  funciones: ConfigFuncionBasica[];
  contexto: ContextoFunciones;
  alPulsar: (id: AccionBasica) => void;
  compact?: boolean;
  /** Función cuyo panel está abierto ahora (p. ej. el portapapeles). */
  activa?: AccionBasica | null;
}) {
  if (funciones.length === 0) return null;
  return (
    <div role="group" aria-label="Funciones rápidas" data-dock-funciones="" className="flex shrink-0 items-start justify-center gap-1 lg:gap-1.5">
      {funciones.map((fn) => {
        const esRutina = fn.id.startsWith("rutina:");
        const enCatalogo = CATALOGO_FUNCIONES_BASICAS.some((c) => c.id === fn.id);
        if (!enCatalogo && !esRutina) return null;
        const { habilitada, titulo } = estadoFuncionBasica(fn.id, contexto);
        const clave = iconoParaDock(fn, ICONOS_VALIDOS) as keyof typeof DOCK_ICON_MAP;
        const Icono = DOCK_ICON_MAP[clave] ?? DOCK_FALLBACK_ICON;
        const abierta = activa === fn.id;
        return (
          <button
            key={fn.id}
            type="button"
            data-funcion-rapida={fn.id}
            aria-label={titulo}
            title={titulo}
            // aria-disabled (no `disabled`): el título con el motivo se sigue viendo al pasar el cursor.
            aria-disabled={!habilitada || undefined}
            aria-expanded={fn.id === "portapapeles" ? abierta : undefined}
            onClick={() => { if (habilitada) alPulsar(fn.id); }}
            className={cn(
              // Glifo suelto, sin círculo ni fondo: la pulsación la marca el propio icono.
              "group/fr relative grid shrink-0 place-items-center rounded-xl bg-transparent",
              // (DCK1220B) Misma caja que el círculo de una app (48/64 px; compacto 44/36/48 px):
              // el glifo queda centrado en el mismo eje que los iconos de las apps.
              compact ? "h-11 w-11 sm:h-9 sm:w-9 lg:h-12 lg:w-12 min-w-11" : "h-12 w-12 min-w-11 lg:h-16 lg:w-16",
              "text-foreground/70 transition-[color,transform,filter] duration-200 ease-out",
              "outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70",
              habilitada
                ? cn(
                    "cursor-pointer active:scale-90",
                    "[@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:text-foreground",
                    "[@media(hover:hover)]:hover:[filter:drop-shadow(0_0_6px_rgba(125,211,252,0.6))]",
                  )
                : "cursor-not-allowed opacity-35",
              abierta && "text-sky-200 [filter:drop-shadow(0_0_6px_rgba(125,211,252,0.7))]",
            )}
          >
            <Icono
              className={cn(
                // (DCK1220B) Glifos más grandes, pedidos por Maggasukha el 20-12.
                compact ? "w-6 h-6 lg:w-7 lg:h-7" : "w-7 h-7 lg:w-9 lg:h-9",
                // Aspecto de icono recortado («png»): trazo firme y una sombra mínima para leerse sobre cualquier fondo.
                "[filter:drop-shadow(0_1px_1px_rgba(0,0,0,0.45))]",
              )}
            />
          </button>
        );
      })}
    </div>
  );
}
