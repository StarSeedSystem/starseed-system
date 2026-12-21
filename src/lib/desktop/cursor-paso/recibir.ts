// ════════════════════════════════════════════════════════════════
// StarSeed OS — Recibir el cursor de otra neurona (CUR1221E)
// ----------------------------------------------------------------
// La orden «puntero» (nivel «controlar», ya firmada, validada y con sesión
// aceptada por la persona dueña) llega aquí. Solo mueve y pulsa DENTRO de
// StarSeed: el cursor de la otra neurona se dibuja encima y sus clics se
// entregan al elemento que hay debajo. Nada sale al sistema operativo.
// ════════════════════════════════════════════════════════════════

import { idEsteAparato } from "@/lib/desktop/cursor-ajustes";
import { leerOrillas, orillasDe } from "./orillas";
import type { ArgsPuntero, GolpePuntero } from "./paso";

export const EVENTO_PUNTERO_REMOTO = "starseed:cursor-remoto";

/** Ejecuta la orden en esta app. Lanza con un motivo corto si este aparato no lo acepta. */
export function recibirPuntero(args: Record<string, unknown>): { recibido: true } {
    if (typeof window === "undefined") throw new Error("sin-ventana");
    if (!orillasDe(leerOrillas(), idEsteAparato()).recibir) throw new Error("no-acepta-cursor");
    window.dispatchEvent(new CustomEvent<ArgsPuntero>(EVENTO_PUNTERO_REMOTO, { detail: args as unknown as ArgsPuntero }));
    return { recibido: true };
}

const ENFOCABLE = "input,textarea,select,button,a[href],[tabindex],[contenteditable='true']";

/**
 * Entrega un golpe en el punto (px de la ventana). Los eventos son sintéticos
 * (React y la app los atienden; el navegador no abre por ellos diálogos del sistema).
 */
export function entregarGolpe(doc: Document, px: number, py: number, golpe: GolpePuntero): Element | null {
    const el = doc.elementFromPoint(px, py);
    if (!el) return null;
    const vista = doc.defaultView ?? undefined;
    const boton = golpe === "derecho" ? 2 : golpe === "medio" ? 1 : 0;
    const base = { bubbles: true, cancelable: true, composed: true, clientX: px, clientY: py, button: boton };
    const puntero = (tipo: string, botones: number) => {
        const P = (vista as (Window & { PointerEvent?: typeof PointerEvent }) | undefined)?.PointerEvent;
        if (P) el.dispatchEvent(new P(tipo, { ...base, buttons: botones, pointerId: 77, pointerType: "mouse", isPrimary: false }));
    };
    const raton = (tipo: string, botones: number) => el.dispatchEvent(new MouseEvent(tipo, { ...base, buttons: botones }));
    switch (golpe) {
        case "abajo":
            puntero("pointerdown", 1);
            raton("mousedown", 1);
            (el.closest(ENFOCABLE) as HTMLElement | null)?.focus?.();
            break;
        case "arriba":
            puntero("pointerup", 0);
            raton("mouseup", 0);
            break;
        case "clic":
            raton("click", 0);
            break;
        case "doble":
            raton("dblclick", 0);
            break;
        case "derecho":
            raton("contextmenu", 2);
            break;
        case "medio":
            raton("auxclick", 0);
            break;
    }
    return el;
}

/** Rueda: primero el evento (por si la app la usa) y, si nadie la detiene, desplaza lo que se pueda. */
export function entregarRueda(doc: Document, px: number, py: number, dx: number, dy: number): void {
    const el = doc.elementFromPoint(px, py);
    if (!el) return;
    const ev = new WheelEvent("wheel", { bubbles: true, cancelable: true, clientX: px, clientY: py, deltaX: dx, deltaY: dy, deltaMode: 0 });
    if (!el.dispatchEvent(ev)) return;
    let n: Element | null = el;
    while (n && n !== doc.documentElement) {
        const s = doc.defaultView?.getComputedStyle(n);
        const puede = s && /(auto|scroll)/.test(`${s.overflowY} ${s.overflowX}`) && (n.scrollHeight > n.clientHeight || n.scrollWidth > n.clientWidth);
        if (puede) { n.scrollBy({ left: dx, top: dy }); return; }
        n = n.parentElement;
    }
    doc.defaultView?.scrollBy({ left: dx, top: dy });
}
