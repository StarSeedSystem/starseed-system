"use client";

/**
 * Ejecución de las acciones del menú único de selección (SEL1128A).
 * Vive aparte para que el componente solo se ocupe de pintar y posicionar.
 *
 * Todo es defensivo: si el portapapeles, la voz o la hoja nativa no existen,
 * se cae a un respaldo real (execCommand, speechSynthesis, compositor) o se
 * avisa con un mensaje claro. Ninguna acción queda como botón vacío.
 */

import { toast } from "sonner";
import { openLink, normalizeUrl } from "@/lib/browser/browser";
import { openComposer } from "@/lib/share/bridge";
import { addQuickNote } from "@/lib/notes/quick-notes";
import { addQuickTask } from "@/lib/tasks/quick-tasks";
import {
    tituloDesdeSeleccion,
    textoParaConsulta,
    type IdAccionSeleccion,
} from "./acciones-seleccion";

export interface EntornoAccionSeleccion {
    texto: string;
    elemento: HTMLElement | null;
    rango: Range | null;
    offsets?: { start: number; end: number };
    speak?: (texto: string) => void;
    guardar: (recurso: { kind: string; title: string; origin?: string }) => void;
}

function esCampoDeTexto(
    el: HTMLElement | null,
): el is HTMLInputElement | HTMLTextAreaElement {
    return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
}

function copiarConRespaldo(texto: string): boolean {
    if (typeof document === "undefined") return false;
    const area = document.createElement("textarea");
    area.value = texto;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
        ok = typeof document.execCommand === "function" && document.execCommand("copy");
    } catch {
        ok = false;
    }
    document.body.removeChild(area);
    return ok;
}

async function copiarTexto(texto: string): Promise<boolean> {
    try {
        if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(texto);
            return true;
        }
    } catch {
        /* cae al respaldo nativo */
    }
    return copiarConRespaldo(texto);
}

function borrarSeleccion(entorno: EntornoAccionSeleccion): boolean {
    const el = entorno.elemento;
    if (esCampoDeTexto(el)) {
        const inicio = entorno.offsets?.start ?? el.selectionStart ?? 0;
        const fin = entorno.offsets?.end ?? el.selectionEnd ?? inicio;
        if (fin <= inicio) return false;
        el.setRangeText("", inicio, fin, "end");
        el.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
    }
    if (el?.isContentEditable && entorno.rango) {
        entorno.rango.deleteContents();
        el.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
    }
    return false;
}

async function pegarEnSeleccion(entorno: EntornoAccionSeleccion): Promise<boolean> {
    const el = entorno.elemento;
    if (!el) return false;
    let texto = "";
    try {
        texto = (await navigator.clipboard.readText()) ?? "";
    } catch {
        toast.error("No pude leer el portapapeles. Usa Ctrl+V o ⌘V.");
        return false;
    }
    if (!texto) return false;

    if (esCampoDeTexto(el)) {
        el.focus();
        const inicio = el.selectionStart ?? el.value.length;
        const fin = el.selectionEnd ?? inicio;
        el.setRangeText(texto, inicio, fin, "end");
        el.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
    }
    if (el.isContentEditable) {
        el.focus();
        if (entorno.rango) {
            const sel = window.getSelection();
            sel?.removeAllRanges();
            sel?.addRange(entorno.rango);
        }
        if (!document.execCommand("insertText", false, texto)) {
            const sel = window.getSelection();
            if (sel && sel.rangeCount > 0) {
                const rango = sel.getRangeAt(0);
                rango.deleteContents();
                rango.insertNode(document.createTextNode(texto));
            }
        }
        el.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
    }
    return false;
}

function seleccionarTodo(entorno: EntornoAccionSeleccion): void {
    const el = entorno.elemento;
    if (esCampoDeTexto(el)) {
        el.focus();
        el.select();
        return;
    }
    const objetivo = el?.isContentEditable ? el : document.getElementById("main-content") ?? document.body;
    const rango = document.createRange();
    rango.selectNodeContents(objetivo);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(rango);
}

function leerEnVozAlta(entorno: EntornoAccionSeleccion): void {
    if (entorno.speak) {
        entorno.speak(entorno.texto);
        return;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.speak(new SpeechSynthesisUtterance(entorno.texto));
        return;
    }
    toast.error("La voz no está disponible aquí.");
}

async function compartir(entorno: EntornoAccionSeleccion): Promise<void> {
    const titulo = tituloDesdeSeleccion(entorno.texto);
    const nav = typeof navigator !== "undefined" ? navigator : null;
    if (nav && typeof nav.share === "function") {
        try {
            await nav.share({ title: titulo, text: entorno.texto });
            return;
        } catch {
            /* la persona canceló la hoja nativa: no es un error */
            return;
        }
    }
    openComposer({ type: "texto", format: "texto", content: { title: titulo, body: entorno.texto } });
    toast.success("Abriendo el compositor para compartir");
}

/** Ejecuta una acción concreta. Nunca lanza: avisa y sigue. */
export async function ejecutarAccionSeleccion(
    id: IdAccionSeleccion,
    entorno: EntornoAccionSeleccion,
): Promise<void> {
    const texto = entorno.texto;
    switch (id) {
        case "copiar": {
            const ok = await copiarTexto(texto);
            if (ok) toast.success("Texto copiado");
            else toast.error("No pude copiar el texto");
            return;
        }
        case "cortar": {
            const copiado = await copiarTexto(texto);
            const borrado = borrarSeleccion(entorno);
            if (copiado && borrado) toast.success("Texto cortado");
            else if (copiado) toast.success("Texto copiado");
            else toast.error("No pude cortar el texto");
            return;
        }
        case "pegar": {
            const ok = await pegarEnSeleccion(entorno);
            if (!ok) toast.error("No pude pegar. Usa Ctrl+V o ⌘V.");
            return;
        }
        case "seleccionar-todo":
            seleccionarTodo(entorno);
            return;
        case "guardar-biblioteca":
            entorno.guardar({
                kind: "texto",
                title: tituloDesdeSeleccion(texto),
                origin: typeof window !== "undefined" ? window.location.pathname : undefined,
            });
            toast.success("Guardado en tu Biblioteca");
            return;
        case "compartir":
            await compartir(entorno);
            return;
        case "conversar-astraura":
            window.dispatchEvent(new CustomEvent("aurora:inject-text", { detail: { text: texto } }));
            window.dispatchEvent(new CustomEvent("starseed:open-aurora-exocortex"));
            toast.success("Astraura recibe el texto");
            return;
        case "investigar-navegador":
            openLink(normalizeUrl(textoParaConsulta(texto)));
            return;
        case "leer-voz":
            leerEnVozAlta(entorno);
            return;
        case "crear-nota":
            if (addQuickNote(texto)) toast.success("Nota creada");
            else toast.error("No pude crear la nota");
            return;
        case "crear-tarea":
            if (addQuickTask(texto)) toast.success("Tarea creada");
            else toast.error("No pude crear la tarea");
            return;
    }
}
