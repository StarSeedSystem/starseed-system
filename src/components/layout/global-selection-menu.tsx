"use client";

/**
 * GlobalSelectionMenu — MENÚ ÚNICO de selección de texto del OS (SEL1128A).
 *
 * Sustituye a las tres barras que competían (global-selection-menu,
 * system-selection-provider y text-selection-toolbar). Se monta UNA vez en el
 * layout raíz a través de `SystemSelectionProvider`.
 *
 * Reglas:
 *  · Todo texto de lectura se selecciona con ratón, teclado y toque. En táctil
 *    NO se pinta este menú: manda el menú nativo (tiradores de Android/iOS).
 *  · El menú no roba el foco ni colapsa la selección (pointerdown se cancela).
 *  · Se cierra con Escape, clic fuera o scroll; se coloca sin tapar el texto.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
    BookMarked,
    CheckSquare,
    ClipboardPaste,
    Copy,
    Languages,
    MessagesSquare,
    Scissors,
    Search,
    Share2,
    StickyNote,
    Volume2,
    type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { useAurora } from "@/components/aurora/aurora-provider";
import { saveResource } from "@/lib/library-store";
import {
    accionesSeleccion,
    rutaNavegadorBusqueda,
    textoCitaParaAstraura,
    textoParaAccion,
    type AccionSeleccionId,
} from "@/lib/seleccion/acciones-seleccion";

interface SeleccionVisible {
    texto: string;
    x: number;
    y: number;
    abajo: boolean;
    esEditable: boolean;
}

const ICONOS: Record<AccionSeleccionId, LucideIcon> = {
    copiar: Copy,
    cortar: Scissors,
    pegar: ClipboardPaste,
    "seleccionar-todo": CheckSquare,
    "guardar-biblioteca": BookMarked,
    compartir: Share2,
    "conversar-astraura": MessagesSquare,
    "investigar-navegador": Search,
    "leer-voz-alta": Volume2,
    traducir: Languages,
    "crear-nota": StickyNote,
};

const ETIQUETAS_CORTAS: Partial<Record<AccionSeleccionId, string>> = {
    "seleccionar-todo": "Todo",
    "guardar-biblioteca": "Biblioteca",
    "conversar-astraura": "Astraura",
    "investigar-navegador": "Investigar",
    "leer-voz-alta": "Leer",
};

function esEditable(nodo: Node | null): boolean {
    const elemento = nodo?.nodeType === Node.TEXT_NODE ? nodo.parentElement : (nodo as Element | null);
    return Boolean(
        elemento?.closest(
            'input, textarea, [contenteditable="true"], [contenteditable=""], [role="textbox"]',
        ),
    );
}

function leerSeleccion(): SeleccionVisible | null {
    if (typeof window === "undefined") return null;
    const activo = document.activeElement;
    if (activo instanceof HTMLInputElement || activo instanceof HTMLTextAreaElement) {
        const inicio = activo.selectionStart ?? 0;
        const fin = activo.selectionEnd ?? 0;
        if (fin > inicio) {
            const rect = activo.getBoundingClientRect();
            return {
                texto: activo.value.slice(inicio, fin),
                x: rect.left + rect.width / 2,
                y: rect.top,
                abajo: rect.top < 72,
                esEditable: true,
            };
        }
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const texto = sel.toString();
    if (!texto.trim()) return null;
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return null;
    const ancla = sel.anchorNode;
    const elemento = ancla?.nodeType === Node.TEXT_NODE ? ancla.parentElement : (ancla as Element | null);
    if (elemento?.closest("[data-ss-no-selection], .ss-no-selection, [data-trinity-fab], [data-trinity-petal], [data-trinity-curtain], [data-trinity-edge]")) {
        return null;
    }
    return {
        texto,
        x: rect.left + rect.width / 2,
        y: rect.top,
        abajo: rect.top < 72,
        esEditable: esEditable(ancla),
    };
}

export function GlobalSelectionMenu() {
    const [seleccion, setSeleccion] = useState<SeleccionVisible | null>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const aurora = useAurora();
    const router = useRouter();
    const punteroAbajo = useRef(false);
    const origenToque = useRef(false);

    const cerrar = useCallback(() => setSeleccion(null), []);

    useEffect(() => {
        let raf: number | null = null;
        const actualizar = () => {
            raf = null;
            if (origenToque.current) return;
            const activo = document.activeElement;
            if (menuRef.current && activo && menuRef.current.contains(activo)) return;
            setSeleccion(leerSeleccion());
        };
        const programar = () => {
            if (punteroAbajo.current || origenToque.current) return;
            if (raf == null) raf = requestAnimationFrame(actualizar);
        };
        const alBajarPuntero = (e: PointerEvent) => {
            origenToque.current = e.pointerType === "touch" || e.pointerType === "pen";
            punteroAbajo.current = true;
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) cerrar();
        };
        const alSoltarPuntero = (e: PointerEvent) => {
            punteroAbajo.current = false;
            if (e.pointerType === "touch" || e.pointerType === "pen") return;
            programar();
        };
        const alTeclear = (e: KeyboardEvent) => {
            origenToque.current = false;
            if (e.key === "Escape") {
                cerrar();
                return;
            }
            if (e.shiftKey || /^(Arrow|Home|End|Page)/.test(e.key)) programar();
        };
        const alCerrarConTecla = (e: KeyboardEvent) => {
            if (e.key === "Escape") cerrar();
        };

        document.addEventListener("pointerdown", alBajarPuntero, true);
        window.addEventListener("pointerup", alSoltarPuntero, true);
        document.addEventListener("keydown", alCerrarConTecla);
        document.addEventListener("keyup", alTeclear);
        document.addEventListener("selectionchange", programar);
        window.addEventListener("scroll", cerrar, true);
        return () => {
            if (raf != null) cancelAnimationFrame(raf);
            document.removeEventListener("pointerdown", alBajarPuntero, true);
            window.removeEventListener("pointerup", alSoltarPuntero, true);
            document.removeEventListener("keydown", alCerrarConTecla);
            document.removeEventListener("keyup", alTeclear);
            document.removeEventListener("selectionchange", programar);
            window.removeEventListener("scroll", cerrar, true);
        };
    }, [cerrar]);

    const copiarTexto = async (texto: string): Promise<boolean> => {
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(texto);
                return true;
            }
        } catch {
            /* sin permiso de portapapeles: se intenta el respaldo nativo */
        }
        try {
            const area = document.createElement("textarea");
            area.value = texto;
            area.setAttribute("readonly", "");
            area.style.position = "fixed";
            area.style.opacity = "0";
            document.body.appendChild(area);
            area.select();
            const copiado = document.execCommand("copy");
            document.body.removeChild(area);
            return copiado;
        } catch {
            return false;
        }
    };

    const pegar = async () => {
        const activo = document.activeElement;
        let texto = "";
        try {
            texto = await navigator.clipboard.readText();
        } catch {
            toast.error("El navegador no permitió leer el portapapeles");
            return;
        }
        if (!texto) return;
        if (activo instanceof HTMLInputElement || activo instanceof HTMLTextAreaElement) {
            const inicio = activo.selectionStart ?? activo.value.length;
            const fin = activo.selectionEnd ?? inicio;
            activo.setRangeText(texto, inicio, fin, "end");
            activo.dispatchEvent(new Event("input", { bubbles: true }));
        } else {
            document.execCommand("insertText", false, texto);
        }
        toast.success("Pegado");
    };

    const cortar = async () => {
        const texto = seleccion?.texto ?? "";
        const activo = document.activeElement;
        const copiado = await copiarTexto(texto);
        if (activo instanceof HTMLInputElement || activo instanceof HTMLTextAreaElement) {
            const inicio = activo.selectionStart ?? 0;
            const fin = activo.selectionEnd ?? inicio;
            if (fin > inicio) {
                activo.setRangeText("", inicio, fin, "end");
                activo.dispatchEvent(new Event("input", { bubbles: true }));
            }
        } else {
            document.execCommand("delete");
        }
        toast[copiado ? "success" : "error"](copiado ? "Cortado" : "No se pudo cortar");
    };

    const seleccionarTodo = () => {
        const activo = document.activeElement;
        if (activo instanceof HTMLInputElement || activo instanceof HTMLTextAreaElement) {
            activo.select();
            return;
        }
        const sel = window.getSelection();
        if (!sel) return;
        const contenedor = document.querySelector("article, main, [data-ss-lectura]") ?? document.body;
        const rango = document.createRange();
        rango.selectNodeContents(contenedor);
        sel.removeAllRanges();
        sel.addRange(rango);
    };

    const compartir = async () => {
        const texto = seleccion?.texto ?? "";
        if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
            try {
                await navigator.share({ title: "Fragmento de StarSeed OS", text: texto });
            } catch {
                /* el usuario canceló la hoja nativa */
            }
            return;
        }
        const copiado = await copiarTexto(texto);
        toast[copiado ? "success" : "error"](
            copiado ? "Copiado para compartir en el chat o una publicación" : "No se pudo compartir",
        );
    };

    const enviarAAstraura = (instruccion: string) => {
        const texto = seleccion?.texto ?? "";
        window.dispatchEvent(
            new CustomEvent("aurora:inject-text", {
                detail: { text: `${instruccion}${textoParaAccion(texto, 2000)}` },
            }),
        );
        window.dispatchEvent(new CustomEvent("starseed:open-aurora-exocortex"));
    };

    const guardarEnBiblioteca = (kind: "fragmento" | "nota", mensaje: string) => {
        const texto = seleccion?.texto ?? "";
        saveResource({
            kind,
            title: textoParaAccion(texto, 80),
            url: typeof location !== "undefined" ? location.href : undefined,
            origin: "seleccion",
        });
        toast.success(mensaje);
    };

    const ejecutar = async (id: AccionSeleccionId) => {
        if (!seleccion) return;
        const texto = seleccion.texto;
        switch (id) {
            case "copiar": {
                const copiado = await copiarTexto(texto);
                toast[copiado ? "success" : "error"](copiado ? "Copiado" : "No se pudo copiar");
                break;
            }
            case "cortar":
                await cortar();
                break;
            case "pegar":
                await pegar();
                break;
            case "seleccionar-todo":
                seleccionarTodo();
                break;
            case "guardar-biblioteca":
                guardarEnBiblioteca("fragmento", "Guardado en tu Biblioteca");
                break;
            case "compartir":
                await compartir();
                break;
            case "conversar-astraura":
                enviarAAstraura(textoCitaParaAstraura(texto));
                break;
            case "investigar-navegador":
                router.push(rutaNavegadorBusqueda(texto));
                break;
            case "leer-voz-alta":
                if (aurora?.speak) {
                    aurora.speak(texto);
                } else {
                    toast.error("La voz de Aurora no está disponible aquí");
                }
                break;
            case "traducir":
                enviarAAstraura("Traduce al español este fragmento:\n\n«" + textoParaAccion(texto, 2000) + "»\n\n");
                break;
            case "crear-nota":
                guardarEnBiblioteca("nota", "Nota creada en tu Biblioteca");
                break;
        }
        setSeleccion(null);
    };

    const acciones = seleccion
        ? accionesSeleccion({
              texto: seleccion.texto,
              esEditable: seleccion.esEditable,
              tienePortapapeles: typeof navigator !== "undefined" && Boolean(navigator.clipboard),
              puedeCompartirNativo: typeof navigator !== "undefined" && typeof navigator.share === "function",
              hayDestinoCompartir: true,
              puedeGuardarBiblioteca: true,
              puedeLeerEnVozAlta: Boolean(aurora?.speak),
              puedeTraducir: true,
              puedeCrearNota: true,
          })
        : [];

    if (!seleccion) return null;

    const anchoMenu = Math.min(typeof window !== "undefined" ? window.innerWidth - 24 : 720, 760);
    const izquierda = Math.min(
        Math.max(seleccion.x, anchoMenu / 2 + 12),
        (typeof window !== "undefined" ? window.innerWidth : 1024) - anchoMenu / 2 - 12,
    );

    return (
        <div
            ref={menuRef}
            role="menu"
            aria-label="Acciones de la selección"
            onPointerDown={(e) => e.preventDefault()}
            onMouseDown={(e) => e.preventDefault()}
            style={{
                position: "fixed",
                left: izquierda,
                top: seleccion.abajo ? seleccion.y + 56 : seleccion.y - 12,
                transform: seleccion.abajo ? "none" : "translateY(-100%)",
                zIndex: 10000,
                maxWidth: "calc(100vw - 24px)",
            }}
            className="flex flex-wrap items-center justify-center gap-0.5 rounded-2xl border border-white/15 bg-black/90 p-1.5 text-white shadow-2xl backdrop-blur-2xl"
        >
            {acciones.map((accion) => {
                const Icono = ICONOS[accion.id];
                return (
                    <button
                        key={accion.id}
                        type="button"
                        role="menuitem"
                        title={accion.etiqueta}
                        aria-label={accion.etiqueta}
                        onClick={() => void ejecutar(accion.id)}
                        className="flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium text-white/85 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
                    >
                        <Icono className="h-3.5 w-3.5 shrink-0" aria-hidden />
                        <span className="hidden md:inline">{ETIQUETAS_CORTAS[accion.id] ?? accion.etiqueta}</span>
                    </button>
                );
            })}
        </div>
    );
}
