"use client";

/**
 * SEL1128A · Único menú de selección de texto del sistema.
 *
 * Sustituye a los tres menús que competían (`GlobalSelectionMenu`,
 * `TextSelectionToolbar` y este provider): escucha la selección real (ratón,
 * teclado y toque), no roba el foco, no colapsa la selección y ofrece copiar,
 * cortar, pegar, seleccionar todo, guardar, compartir, conversar con Astraura,
 * investigar en el navegador y «Más» (leer, traducir, crear nota).
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
    Bookmark,
    Copy,
    Languages,
    MessageSquare,
    Ellipsis,
    Scissors,
    Search,
    TextSelect,
    Share2,
    StickyNote,
    Volume2,
    ClipboardPaste,
} from "lucide-react";
import { toast } from "sonner";
import { saveResource } from "@/lib/library-store";
import { openComposer } from "@/lib/share/bridge";
import { useAurora } from "./aurora/aurora-provider";
import { normalizarTokensSeleccion } from "@/lib/seleccion/colores-seleccion";
import {
    accionesDisponibles,
    etiquetaAccion,
    extractoSeleccion,
    posicionMenuSeleccion,
    rutaNavegadorConBusqueda,
    textoParaGuardar,
    textoSeleccionUtil,
    type IdAccionSeleccion,
} from "@/lib/seleccion/acciones-seleccion";

interface SeleccionActiva {
    texto: string;
    rect: { left: number; top: number; right: number; bottom: number; width: number; height: number };
    editable: boolean;
    elemento: HTMLElement | null;
    movil: boolean;
}

const SELECTOR_EDITABLE =
    'input, textarea, [contenteditable="true"], [contenteditable=""], [data-editor-doc], [data-hoja-editable]';
const SELECTOR_EXCLUIDO =
    "[data-ss-no-selection], .ss-no-selection, [data-trinity-fab], [data-trinity-petal], [data-trinity-curtain], [data-trinity-edge], .trinity-fab";

const ICONOS: Record<IdAccionSeleccion, typeof Copy> = {
    copiar: Copy,
    cortar: Scissors,
    pegar: ClipboardPaste,
    "seleccionar-todo": TextSelect,
    "guardar-biblioteca": Bookmark,
    compartir: Share2,
    "conversar-astraura": MessageSquare,
    "investigar-navegador": Search,
    mas: Ellipsis,
};

type IdAccionMas = "leer" | "traducir" | "crear-nota";

const ETIQUETAS_MAS: Record<IdAccionMas, string> = {
    leer: "Leer en voz alta",
    traducir: "Traducir",
    "crear-nota": "Crear nota",
};

const ICONOS_MAS: Record<IdAccionMas, typeof Copy> = {
    leer: Volume2,
    traducir: Languages,
    "crear-nota": StickyNote,
};

interface TauriClipboard {
    clipboardManager?: {
        writeText?: (texto: string) => Promise<void>;
        readText?: () => Promise<string>;
    };
}

function puenteTauri(): TauriClipboard | null {
    if (typeof window === "undefined") return null;
    return (window as unknown as { __TAURI__?: TauriClipboard }).__TAURI__ ?? null;
}

/** Copia con `navigator.clipboard` y, si no hay, con el puente nativo o un textarea. */
async function escribirPortapapeles(texto: string): Promise<boolean> {
    const tauri = puenteTauri()?.clipboardManager;
    try {
        if (tauri?.writeText) {
            await tauri.writeText(texto);
            return true;
        }
    } catch {
        /* sigue con la vía del navegador */
    }
    try {
        if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(texto);
            return true;
        }
    } catch {
        /* sigue con el respaldo */
    }
    try {
        const area = document.createElement("textarea");
        area.value = texto;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(area);
        return ok;
    } catch {
        return false;
    }
}

async function leerPortapapeles(): Promise<string | null> {
    const tauri = puenteTauri()?.clipboardManager;
    try {
        if (tauri?.readText) return await tauri.readText();
    } catch {
        /* sigue con la vía del navegador */
    }
    try {
        if (typeof navigator !== "undefined" && navigator.clipboard?.readText) {
            return await navigator.clipboard.readText();
        }
    } catch {
        return null;
    }
    return null;
}

function esElementoEditable(elemento: Element | null): HTMLElement | null {
    if (!elemento) return null;
    const encontrado = elemento.closest(SELECTOR_EDITABLE);
    return encontrado instanceof HTMLElement ? encontrado : null;
}

function esToque(): boolean {
    return typeof window !== "undefined" && Boolean(window.matchMedia?.("(pointer: coarse)").matches);
}

export function SystemSelectionProvider({ children }: { children: ReactNode }) {
    const aurora = useAurora();
    const [seleccion, setSeleccion] = useState<SeleccionActiva | null>(null);
    const [masAbierto, setMasAbierto] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);
    // Tras una acción del menú, no se reabre con el `selectionchange`/`pointerup`
    // que provoca el propio clic (p. ej. al copiar o al seleccionar todo).
    const suprimirHastaRef = useRef(0);

    const leerSeleccion = useCallback(() => {
        if (typeof window === "undefined") return;
        if (Date.now() < suprimirHastaRef.current) return;
        const movil = esToque();
        const activo = document.activeElement;
        if (activo instanceof HTMLInputElement || activo instanceof HTMLTextAreaElement) {
            const inicio = activo.selectionStart ?? 0;
            const fin = activo.selectionEnd ?? 0;
            if (fin > inicio) {
                const texto = activo.value.slice(inicio, fin);
                if (textoSeleccionUtil(texto)) {
                    setSeleccion({
                        texto,
                        rect: activo.getBoundingClientRect(),
                        editable: true,
                        elemento: activo,
                        movil,
                    });
                    return;
                }
            }
        }
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
            setSeleccion(null);
            return;
        }
        const texto = textoSeleccionUtil(sel.toString());
        if (!texto) {
            setSeleccion(null);
            return;
        }
        const rango = sel.getRangeAt(0);
        const nodo = sel.anchorNode;
        const elemento = nodo instanceof Element ? nodo : nodo?.parentElement ?? null;
        if (elemento?.closest(SELECTOR_EXCLUIDO)) {
            setSeleccion(null);
            return;
        }
        const editableEl = esElementoEditable(elemento);
        setSeleccion({
            texto,
            rect:
                typeof rango.getBoundingClientRect === "function"
                    ? rango.getBoundingClientRect()
                    : { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 },
            editable: Boolean(editableEl),
            elemento: editableEl ?? (elemento instanceof HTMLElement ? elemento : null),
            movil,
        });
    }, []);

    useEffect(() => {
        let temporizador: number | null = null;
        const programar = () => {
            if (temporizador !== null) window.clearTimeout(temporizador);
            temporizador = window.setTimeout(leerSeleccion, esToque() ? 240 : 70);
        };
        const alPulsar = (evento: PointerEvent) => {
            if (menuRef.current?.contains(evento.target as Node)) return;
            setSeleccion(null);
            setMasAbierto(false);
        };
        const alSoltarPuntero = (evento: PointerEvent) => {
            if (menuRef.current?.contains(evento.target as Node)) return;
            programar();
        };
        const alSoltarToque = (evento: TouchEvent) => {
            if (menuRef.current?.contains(evento.target as Node)) return;
            programar();
        };
        const alSoltarTecla = (evento: KeyboardEvent) => {
            if (evento.key === "Escape") {
                setSeleccion(null);
                setMasAbierto(false);
                return;
            }
            if (evento.shiftKey || evento.key.startsWith("Arrow") || evento.key.toLowerCase() === "a") {
                programar();
            }
        };
        document.addEventListener("selectionchange", programar);
        document.addEventListener("pointerup", alSoltarPuntero);
        document.addEventListener("touchend", alSoltarToque, { passive: true });
        document.addEventListener("keyup", alSoltarTecla);
        document.addEventListener("pointerdown", alPulsar, true);
        return () => {
            if (temporizador !== null) window.clearTimeout(temporizador);
            document.removeEventListener("selectionchange", programar);
            document.removeEventListener("pointerup", alSoltarPuntero);
            document.removeEventListener("touchend", alSoltarToque);
            document.removeEventListener("keyup", alSoltarTecla);
            document.removeEventListener("pointerdown", alPulsar, true);
        };
    }, [leerSeleccion]);

    // CAUSA de «no deja seleccionar»: si un gesto de ventana/mosaico no limpia
    // `html.ss-gesto`, su CSS deja todo el documento sin selección para siempre.
    useEffect(() => {
        const raiz = document.documentElement;
        let punteroActivo = false;
        const marcar = () => {
            punteroActivo = true;
        };
        const soltar = () => {
            punteroActivo = false;
            window.setTimeout(() => {
                if (!punteroActivo) raiz.classList.remove("ss-gesto");
            }, 0);
        };
        const limpiar = () => {
            punteroActivo = false;
            raiz.classList.remove("ss-gesto");
        };
        window.addEventListener("pointerdown", marcar, true);
        window.addEventListener("pointerup", soltar, true);
        window.addEventListener("pointercancel", soltar, true);
        window.addEventListener("blur", limpiar);
        const vigilante = window.setInterval(() => {
            if (!punteroActivo && raiz.classList.contains("ss-gesto")) {
                raiz.classList.remove("ss-gesto");
            }
        }, 1500);
        return () => {
            window.removeEventListener("pointerdown", marcar, true);
            window.removeEventListener("pointerup", soltar, true);
            window.removeEventListener("pointercancel", soltar, true);
            window.removeEventListener("blur", limpiar);
            window.clearInterval(vigilante);
        };
    }, []);

    // CAUSA de «no se ve marcada»: un `--selection-background` vacío,
    // transparente o igual al fondo no pinta nada. Se valida y se corrige.
    useEffect(() => {
        const aplicar = () => normalizarTokensSeleccion();
        aplicar();
        const observador = new MutationObserver(aplicar);
        observador.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class"] });
        if (document.body) {
            observador.observe(document.body, { attributes: true, attributeFilter: ["style", "class"] });
        }
        return () => observador.disconnect();
    }, []);

    const cerrar = useCallback(() => {
        suprimirHastaRef.current = Date.now() + 350;
        setSeleccion(null);
        setMasAbierto(false);
    }, []);

    const copiar = async () => {
        if (!seleccion) return;
        const ok = await escribirPortapapeles(seleccion.texto);
        toast[ok ? "success" : "error"](ok ? "Texto copiado" : "No se pudo copiar el texto");
        if (ok) cerrar();
    };

    const cortar = async () => {
        if (!seleccion) return;
        const elemento = seleccion.elemento;
        let ok = false;
        if (elemento instanceof HTMLInputElement || elemento instanceof HTMLTextAreaElement) {
            const inicio = elemento.selectionStart ?? 0;
            const fin = elemento.selectionEnd ?? 0;
            if (fin > inicio) {
                ok = await escribirPortapapeles(elemento.value.slice(inicio, fin));
                if (ok) {
                    elemento.focus();
                    elemento.setRangeText("", inicio, fin, "end");
                    elemento.dispatchEvent(new Event("input", { bubbles: true }));
                }
            }
        } else {
            ok = await escribirPortapapeles(seleccion.texto);
            if (ok) {
                try {
                    window.getSelection()?.deleteFromDocument();
                } catch {
                    ok = false;
                }
            }
        }
        toast[ok ? "success" : "error"](ok ? "Texto cortado" : "No se pudo cortar");
        if (ok) cerrar();
    };

    const pegar = async () => {
        if (!seleccion) return;
        const elemento = seleccion.elemento;
        if (!elemento) return;
        const texto = await leerPortapapeles();
        if (!texto) {
            toast.message("El navegador no deja leer el portapapeles", {
                description: "Usa Ctrl+V o ⌘V en el campo.",
            });
            return;
        }
        let ok = false;
        if (elemento instanceof HTMLInputElement || elemento instanceof HTMLTextAreaElement) {
            elemento.focus();
            const inicio = elemento.selectionStart ?? 0;
            const fin = elemento.selectionEnd ?? 0;
            elemento.setRangeText(texto, inicio, fin, "end");
            elemento.dispatchEvent(new Event("input", { bubbles: true }));
            ok = true;
        } else if (elemento.isContentEditable) {
            elemento.focus();
            ok = document.execCommand("insertText", false, texto);
        }
        toast[ok ? "success" : "error"](ok ? "Texto pegado" : "No se pudo pegar aquí");
        if (ok) cerrar();
    };

    const seleccionarTodoAhora = () => {
        if (!seleccion) return;
        const elemento = seleccion.elemento;
        if (elemento instanceof HTMLInputElement || elemento instanceof HTMLTextAreaElement) {
            elemento.focus();
            elemento.select();
            cerrar();
            return;
        }
        const contenedor = elemento?.closest("main, article, [data-ss-lectura]") ?? elemento ?? document.body;
        const rango = document.createRange();
        rango.selectNodeContents(contenedor);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(rango);
        cerrar();
    };

    const guardarEnBiblioteca = () => {
        if (!seleccion) return;
        const texto = textoParaGuardar(seleccion.texto);
        saveResource({
            kind: "texto",
            title: `Texto · ${extractoSeleccion(texto)}`,
            url: `data:text/plain;charset=utf-8,${encodeURIComponent(texto)}`,
            origin: "Selección de texto",
        });
        toast.success("Guardado en tu Biblioteca");
        cerrar();
    };

    const compartirTexto = async () => {
        if (!seleccion) return;
        const texto = textoParaGuardar(seleccion.texto);
        const nav =
            typeof navigator !== "undefined"
                ? (navigator as Navigator & { share?: (datos: ShareData) => Promise<void> })
                : null;
        if (nav?.share) {
            try {
                await nav.share({ title: "Texto de StarSeed", text: texto });
                cerrar();
                return;
            } catch {
                /* hoja nativa cancelada o no disponible */
            }
        }
        openComposer({ type: "texto", format: "texto", content: { text: texto } });
        const ok = await escribirPortapapeles(texto);
        toast[ok ? "success" : "message"](
            ok ? "Texto copiado para compartir" : "Abre una publicación para compartir el texto",
        );
        cerrar();
    };

    const conversarConAstraura = () => {
        if (!seleccion) return;
        const texto = textoParaGuardar(seleccion.texto, 2000);
        window.dispatchEvent(new CustomEvent("aurora:inject-text", { detail: { text: texto } }));
        window.dispatchEvent(
            new CustomEvent("starseed:open-aurora-exocortex", { detail: { text: texto } }),
        );
        toast.success("Abrí Astraura con tu texto");
        cerrar();
    };

    const investigarEnNavegador = () => {
        if (!seleccion) return;
        const ruta = rutaNavegadorConBusqueda(seleccion.texto);
        cerrar();
        window.location.assign(ruta);
    };

    const ejecutarMas = async (id: IdAccionMas) => {
        if (!seleccion) return;
        const texto = textoParaGuardar(seleccion.texto);
        if (id === "leer") {
            if (typeof aurora?.speak !== "function") {
                toast.error("Astraura no está disponible aquí");
                return;
            }
            aurora.speak(texto);
            cerrar();
            return;
        }
        if (id === "traducir") {
            const ok = await escribirPortapapeles(texto);
            toast[ok ? "success" : "error"](
                ok ? "Texto copiado; pégalo en el traductor" : "No se pudo copiar para traducir",
            );
            cerrar();
            if (ok) window.setTimeout(() => window.location.assign("/traductor"), 200);
            return;
        }
        saveResource({
            kind: "nota",
            title: `Nota · ${extractoSeleccion(texto)}`,
            url: `data:text/plain;charset=utf-8,${encodeURIComponent(texto)}`,
            origin: "Selección de texto",
        });
        toast.success("Nota creada en tu Biblioteca");
        cerrar();
    };

    const alElegir = (id: IdAccionSeleccion) => {
        switch (id) {
            case "copiar":
                void copiar();
                break;
            case "cortar":
                void cortar();
                break;
            case "pegar":
                void pegar();
                break;
            case "seleccionar-todo":
                seleccionarTodoAhora();
                break;
            case "guardar-biblioteca":
                guardarEnBiblioteca();
                break;
            case "compartir":
                void compartirTexto();
                break;
            case "conversar-astraura":
                conversarConAstraura();
                break;
            case "investigar-navegador":
                investigarEnNavegador();
                break;
            case "mas":
                setMasAbierto((abierto) => !abierto);
                break;
        }
    };

    const alNavegar = (evento: { key: string; preventDefault: () => void }) => {
        if (evento.key === "Escape") {
            cerrar();
            return;
        }
        if (evento.key !== "ArrowRight" && evento.key !== "ArrowLeft") return;
        evento.preventDefault();
        const botones = Array.from(
            menuRef.current?.querySelectorAll<HTMLButtonElement>("button:not([disabled])") ?? [],
        );
        if (botones.length === 0) return;
        const actual = botones.indexOf(document.activeElement as HTMLButtonElement);
        const siguiente =
            evento.key === "ArrowRight"
                ? (actual + 1) % botones.length
                : (actual - 1 + botones.length) % botones.length;
        botones[siguiente]?.focus();
    };

    const vista = {
        ancho: typeof window !== "undefined" ? window.innerWidth : 1280,
        alto: typeof window !== "undefined" ? window.innerHeight : 800,
    };
    const anchoMenu = Math.min(640, Math.max(280, vista.ancho - 24));
    const altoMenu = masAbierto ? 108 : 56;
    const rectBase =
        seleccion && seleccion.rect.width > 0 && seleccion.rect.height > 0
            ? seleccion.rect
            : {
                  left: vista.ancho / 2 - 60,
                  top: 96,
                  right: vista.ancho / 2 + 60,
                  bottom: 116,
                  width: 120,
                  height: 20,
              };
    const posicion = seleccion
        ? posicionMenuSeleccion(rectBase, vista, { ancho: anchoMenu, alto: altoMenu }, seleccion.movil ? 12 : 8)
        : null;

    return (
        <>
            {children}
            {seleccion && posicion ? (
                <div
                    ref={menuRef}
                    role="menu"
                    aria-label="Acciones del texto seleccionado"
                    data-menu-seleccion-unico=""
                    onPointerDown={(evento) => evento.preventDefault()}
                    onMouseDown={(evento) => evento.preventDefault()}
                    onContextMenu={(evento) => evento.preventDefault()}
                    onKeyDown={alNavegar}
                    className="fixed z-[99999] flex max-w-[calc(100vw-16px)] flex-wrap items-center gap-0.5 rounded-2xl border border-white/15 bg-[#0B1020]/95 p-1.5 text-white shadow-2xl backdrop-blur-2xl"
                    style={{ left: posicion.izquierda, top: posicion.arriba }}
                >
                    {accionesDisponibles({ texto: seleccion.texto, esEditable: seleccion.editable }).map((id) => {
                        const Icono = ICONOS[id];
                        const etiqueta = etiquetaAccion(id);
                        const activa = id === "mas" && masAbierto;
                        return (
                            <button
                                key={id}
                                type="button"
                                role="menuitem"
                                data-accion={id}
                                aria-label={etiqueta}
                                title={etiqueta}
                                aria-expanded={id === "mas" ? masAbierto : undefined}
                                onClick={() => alElegir(id)}
                                className={`inline-flex h-9 min-w-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-medium transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
                                    activa ? "bg-white/10 text-white" : "text-white/85"
                                }`}
                            >
                                <Icono className="h-4 w-4 shrink-0" aria-hidden />
                                <span className="hidden sm:inline">{etiqueta}</span>
                            </button>
                        );
                    })}

                    {masAbierto ? (
                        <div className="flex w-full flex-wrap items-center gap-0.5 border-t border-white/10 pt-1">
                            {(Object.keys(ETIQUETAS_MAS) as IdAccionMas[]).map((id) => {
                                const Icono = ICONOS_MAS[id];
                                const etiqueta = ETIQUETAS_MAS[id];
                                return (
                                    <button
                                        key={id}
                                        type="button"
                                        role="menuitem"
                                        data-accion={id}
                                        aria-label={etiqueta}
                                        title={etiqueta}
                                        onClick={() => void ejecutarMas(id)}
                                        className="inline-flex h-9 min-w-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-medium text-white/85 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                                    >
                                        <Icono className="h-4 w-4 shrink-0" aria-hidden />
                                        <span className="hidden sm:inline">{etiqueta}</span>
                                    </button>
                                );
                            })}
                        </div>
                    ) : null}
                </div>
            ) : null}
        </>
    );
}
