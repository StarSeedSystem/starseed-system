"use client";

/**
 * Menú ÚNICO de selección de texto del sistema (SEL1128A).
 *
 * Sustituye a los tres menús que competían (este, `SystemSelectionProvider` y
 * `TextSelectionToolbar`). No roba el foco ni colapsa la selección: el
 * `pointerdown` del propio menú se cancela y las acciones usan el texto ya
 * capturado, no una lectura tardía de `window.getSelection()`.
 */

import { useEffect, useRef, useState } from "react";
import {
    BookmarkPlus,
    ClipboardPaste,
    Copy,
    ListTodo,
    MessageCircle,
    MoreHorizontal,
    Scissors,
    Search,
    Share2,
    StickyNote,
    TextSelect,
    Volume2,
    type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAurora } from "@/components/aurora/aurora-provider";
import { useSavedLibrary } from "@/lib/library-store";
import {
    agruparAccionesSeleccion,
    construirAccionesSeleccion,
    normalizarTextoSeleccion,
    type AccionSeleccion,
    type ContextoSeleccion,
    type IdAccionSeleccion,
} from "@/lib/seleccion/acciones-seleccion";
import {
    ejecutarAccionSeleccion,
    type EntornoAccionSeleccion,
} from "@/lib/seleccion/ejecutar-accion-seleccion";

const ICONOS: Record<IdAccionSeleccion, LucideIcon> = {
    copiar: Copy,
    cortar: Scissors,
    pegar: ClipboardPaste,
    "seleccionar-todo": TextSelect,
    "guardar-biblioteca": BookmarkPlus,
    compartir: Share2,
    "conversar-astraura": MessageCircle,
    "investigar-navegador": Search,
    "leer-voz": Volume2,
    "crear-nota": StickyNote,
    "crear-tarea": ListTodo,
};

const SIN_MENU =
    "[data-ss-no-selection], .ss-no-selection, [data-trinity-fab], [data-trinity-petal], " +
    "[data-trinity-curtain], [data-trinity-edge], .trinity-fab";

interface RectSeleccion {
    left: number;
    top: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
}

interface SeleccionActiva {
    texto: string;
    rect: RectSeleccion;
    editable: boolean;
    offsets?: { start: number; end: number };
    elemento: HTMLElement | null;
    rango: Range | null;
}

function elementoEditable(nodo: Node | null): HTMLElement | null {
    let actual: Node | null = nodo;
    while (actual) {
        if (actual instanceof HTMLElement) {
            if (actual.isContentEditable) return actual;
            if (actual instanceof HTMLInputElement || actual instanceof HTMLTextAreaElement) return actual;
        }
        actual = actual.parentNode;
    }
    return null;
}

function capturarSeleccion(): SeleccionActiva | null {
    const sel = typeof window !== "undefined" ? window.getSelection() : null;
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
    const texto = normalizarTextoSeleccion(sel.toString());
    if (!texto) return null;

    const nodo = sel.anchorNode;
    const ancla = nodo && nodo.nodeType === 3 ? nodo.parentElement : (nodo as Element | null);
    if (ancla?.closest(SIN_MENU)) return null;

    const rango = sel.getRangeAt(0).cloneRange();
    const rect =
        typeof rango.getBoundingClientRect === "function"
            ? rango.getBoundingClientRect()
            : { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
    const editable = elementoEditable(nodo);
    const offsets =
        editable instanceof HTMLInputElement || editable instanceof HTMLTextAreaElement
            ? { start: editable.selectionStart ?? 0, end: editable.selectionEnd ?? 0 }
            : undefined;

    return {
        texto,
        rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height },
        editable: Boolean(editable),
        offsets,
        elemento: editable,
        rango,
    };
}

function BotonAccion({ accion, onAccion }: { accion: AccionSeleccion; onAccion: (id: IdAccionSeleccion) => void }) {
    const Icono = ICONOS[accion.id];
    return (
        <button
            type="button"
            disabled={!accion.habilitada}
            aria-label={accion.etiqueta}
            title={accion.etiqueta}
            onClick={() => onAccion(accion.id)}
            className={cn(
                "inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors",
                accion.habilitada
                    ? "cursor-pointer text-white/85 hover:bg-white/15 hover:text-white"
                    : "cursor-not-allowed text-white/30",
            )}
        >
            <Icono className="h-4 w-4 shrink-0" aria-hidden />
            <span className="hidden sm:inline">{accion.etiqueta}</span>
        </button>
    );
}

export function GlobalSelectionMenu() {
    const [seleccion, setSeleccion] = useState<SeleccionActiva | null>(null);
    const [masAbierto, setMasAbierto] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);
    const ignorarRef = useRef(false);
    const aurora = useAurora();
    const { save } = useSavedLibrary();

    useEffect(() => {
        let raf = 0;
        const actualizar = () => {
            if (!ignorarRef.current) setSeleccion(capturarSeleccion());
        };
        const programar = () => {
            cancelAnimationFrame(raf);
            raf = requestAnimationFrame(actualizar);
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                setSeleccion(null);
                setMasAbierto(false);
            }
        };
        const onPointerDown = (e: PointerEvent) => {
            if (menuRef.current?.contains(e.target as Node)) {
                ignorarRef.current = true;
                return;
            }
            ignorarRef.current = false;
            setSeleccion(null);
            setMasAbierto(false);
        };
        const onPointerUp = () => {
            window.setTimeout(() => {
                ignorarRef.current = false;
            }, 0);
        };

        document.addEventListener("selectionchange", programar);
        document.addEventListener("keydown", onKeyDown);
        document.addEventListener("pointerdown", onPointerDown, true);
        document.addEventListener("pointerup", onPointerUp, true);
        return () => {
            cancelAnimationFrame(raf);
            document.removeEventListener("selectionchange", programar);
            document.removeEventListener("keydown", onKeyDown);
            document.removeEventListener("pointerdown", onPointerDown, true);
            document.removeEventListener("pointerup", onPointerUp, true);
        };
    }, []);

    if (!seleccion) return null;

    const puedePegar =
        typeof navigator !== "undefined" && typeof navigator.clipboard?.readText === "function";
    const puedeCompartir =
        typeof navigator !== "undefined" && typeof navigator.share === "function";
    const contexto: ContextoSeleccion = {
        texto: seleccion.texto,
        haySeleccion: true,
        editable: seleccion.editable,
        puedePegar,
        puedeCompartir,
    };
    const { principales, mas } = agruparAccionesSeleccion(construirAccionesSeleccion(contexto));

    const accionar = (id: IdAccionSeleccion) => {
        const entorno: EntornoAccionSeleccion = {
            texto: seleccion.texto,
            elemento: seleccion.elemento,
            rango: seleccion.rango,
            offsets: seleccion.offsets,
            speak: aurora?.speak,
            guardar: (recurso) => save(recurso),
        };
        void ejecutarAccionSeleccion(id, entorno).finally(() => setSeleccion(null));
    };

    const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
    const vh = typeof window !== "undefined" ? window.innerHeight : 768;
    const ancho = Math.min(420, vw - 16);
    const izquierda = Math.max(8, Math.min(seleccion.rect.left + seleccion.rect.width / 2 - ancho / 2, vw - ancho - 8));
    const esToque = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
    const arriba = !esToque && seleccion.rect.top > 72;
    const top = arriba
        ? Math.max(8, Math.min(seleccion.rect.top - 8, vh - 8))
        : Math.min(vh - 8, seleccion.rect.bottom + 8);

    return (
        <div
            ref={menuRef}
            role="toolbar"
            aria-label="Acciones de la selección"
            data-ss-no-selection
            onPointerDown={(e) => e.preventDefault()}
            style={{ left: izquierda, top, transform: arriba ? "translateY(-100%)" : "none" }}
            className="fixed z-[99999] flex max-w-[calc(100vw-1rem)] flex-col gap-1 rounded-2xl border border-white/15 bg-black/90 p-1.5 text-white shadow-2xl backdrop-blur-2xl select-none"
        >
            <div className="flex flex-wrap items-center gap-0.5">
                {principales.map((accion) => (
                    <BotonAccion key={accion.id} accion={accion} onAccion={accionar} />
                ))}
                {mas.length > 0 ? (
                    <button
                        type="button"
                        aria-label="Más acciones"
                        aria-haspopup="menu"
                        aria-expanded={masAbierto}
                        title="Más acciones"
                        onClick={() => setMasAbierto((v) => !v)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-white/85 transition-colors hover:bg-white/15 hover:text-white"
                    >
                        <MoreHorizontal className="h-4 w-4 shrink-0" aria-hidden />
                        <span className="hidden sm:inline">Más</span>
                    </button>
                ) : null}
            </div>
            {masAbierto ? (
                <div role="group" aria-label="Más acciones de la selección" className="flex flex-wrap gap-0.5 border-t border-white/10 pt-1">
                    {mas.map((accion) => (
                        <BotonAccion key={accion.id} accion={accion} onAccion={accionar} />
                    ))}
                </div>
            ) : null}
        </div>
    );
}
