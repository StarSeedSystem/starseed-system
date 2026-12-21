'use client';

// ════════════════════════════════════════════════════════════════
// StarSeed OS — Cursor StarSeed vivo (CUR1221A)
// ----------------------------------------------------------------
// El símbolo sin el círculo del día como puntero, dibujado en una capa fija
// (z-index máximo, sin eventos) que sigue al ratón. El puntero nativo se oculta
// solo mientras esta capa está montada. Estados según lo que hay debajo
// (enlace, texto, cargando, prohibido, mover, precisión, Astraura, remoto) y
// golpes al pulsar: clic = el ojo parpadea, doble = dos parpadeos, derecho =
// guiño, mantener = entorna el ojo. El iris mira hacia donde va el ratón.
// Todo va por refs y classList: un movimiento no vuelve a renderizar React.
// Solo con ratón o lápiz (pointer: fine); al tocar con el dedo se esconde.
// ════════════════════════════════════════════════════════════════

import React, { useEffect, useMemo, useRef } from "react";
import {
    ALTO_CURSOR_VIVO,
    estadoDeElemento,
    golpeDeClic,
    miradaDeMovimiento,
    puntoCaliente,
    svgCursorStarseed,
    type ElementoCursor,
    type EstadoCursor,
} from "@/lib/desktop/cursor-starseed";
import { CSS_CURSOR_STARSEED } from "@/lib/desktop/cursor-starseed-css";
import { AJUSTES_CURSOR_FABRICA, colorValido, detectarAgitar, type AjustesCursor, type MuestraMovimiento } from "@/lib/desktop/cursor-ajustes";

/**
 * El SVG del cursor vivo para un alto y un color de aura. El color pasa por
 * `colorValido` (solo #rrggbb): nada más del usuario entra en el dibujo. Pura.
 */
export function svgCursorVivo(alto: number, aura: string, ocioso: boolean): string {
    const color = colorValido(aura) ?? AJUSTES_CURSOR_FABRICA.aura;
    return svgCursorStarseed({ alto, clases: ocioso ? "ssc e-reposo" : "ssc e-reposo sin-ocio" }).replace(/#00F0FF/gi, color);
}
/** Cuánto dura el cursor agrandado tras agitar (ms). */
const MS_AGITA = 900;
/** Tras cuánto tiempo pulsado se entorna el ojo (ms). */
export const MS_MANTENER = 320;
/** Duración de cada golpe (ms): lo que tarda su animación más larga. */
const MS_GOLPE = { clic: 440, doble: 540, derecho: 440, siembra: 540 } as const;
const CLASES_GOLPE = ["g-clic", "g-doble", "g-derecho", "g-siembra"];

export const ESTILO_CAPA_CURSOR: React.CSSProperties = {
    position: "fixed",
    left: 0,
    top: 0,
    zIndex: 2147483647,
    pointerEvents: "none",
    willChange: "transform",
    visibility: "hidden",
};

export interface CursorStarseedVivoProps {
    /** Si el clic hace parpadear el ojo (la animación de clic no es «ninguna»). */
    parpadeaAlClic: boolean;
    /** Ajustes del cursor (tamaño, aura, mirada, estados, ocio, agitar); de fábrica si faltan. */
    ajustes?: AjustesCursor;
}

export function CursorStarseedVivo({ parpadeaAlClic, ajustes = AJUSTES_CURSOR_FABRICA }: CursorStarseedVivoProps): React.ReactElement {
    const capaRef = useRef<HTMLDivElement>(null);
    const parpadeaRef = useRef(parpadeaAlClic);
    parpadeaRef.current = parpadeaAlClic;
    const ajustesRef = useRef(ajustes);
    ajustesRef.current = ajustes;
    const alto = ajustes.tamano || ALTO_CURSOR_VIVO;
    const svgVivo = useMemo(
        () => svgCursorVivo(alto, ajustes.aura, ajustes.parpadeoOcioso),
        [alto, ajustes.aura, ajustes.parpadeoOcioso],
    );

    useEffect(() => {
        const capa = capaRef.current;
        const svg = capa?.querySelector("svg");
        const iris = capa?.querySelector<SVGGElement>(".c-iris");
        if (!capa || !svg) return;

        let estado: EstadoCursor = "reposo";
        let x = -100;
        let y = -100;
        let visible = false;
        let ultimoClic: number | null = null;
        let finGolpe: number | undefined;
        let finMirada: number | undefined;
        let temporizadorMantener: number | undefined;
        let finAgita: number | undefined;
        let muestras: MuestraMovimiento[] = [];
        const PUNTA = puntoCaliente(alto);
        const PUNTA_TEXTO = puntoCaliente(alto, true);

        const colocar = () => {
            const p = estado === "texto" ? PUNTA_TEXTO : PUNTA;
            capa.style.transform = `translate3d(${x - p.x}px, ${y - p.y}px, 0)`;
        };
        const mostrar = (si: boolean) => {
            if (si === visible) return;
            visible = si;
            capa.style.visibility = si ? "visible" : "hidden";
        };
        const ponerEstado = (nuevo: EstadoCursor) => {
            if (nuevo === estado) return;
            svg.classList.remove(`e-${estado}`);
            svg.classList.add(`e-${nuevo}`);
            estado = nuevo;
            colocar();
        };
        const golpe = (nombre: keyof typeof MS_GOLPE) => {
            svg.classList.remove(...CLASES_GOLPE);
            // Reinicia la animación aunque se repita el mismo golpe.
            void svg.getBoundingClientRect();
            svg.classList.add(`g-${nombre}`);
            window.clearTimeout(finGolpe);
            finGolpe = window.setTimeout(() => svg.classList.remove(`g-${nombre}`), MS_GOLPE[nombre]);
        };

        const alMover = (e: PointerEvent) => {
            if (e.pointerType === "touch") {
                mostrar(false);
                return;
            }
            const dx = e.clientX - x;
            const dy = e.clientY - y;
            x = e.clientX;
            y = e.clientY;
            colocar();
            if (!visible) {
                mostrar(true);
                golpe("siembra");
            }
            const aj = ajustesRef.current;
            if (aj.agitar && dx !== 0) {
                const ahora = performance.now();
                muestras = [...muestras.filter((m) => ahora - m.t < 600), { t: ahora, dx }];
                if (detectarAgitar(muestras, ahora)) {
                    muestras = [];
                    svg.classList.add("g-agita");
                    window.clearTimeout(finAgita);
                    finAgita = window.setTimeout(() => svg.classList.remove("g-agita"), MS_AGITA);
                }
            }
            if (iris && aj.mirada && Math.abs(dx) + Math.abs(dy) < 200) {
                const m = miradaDeMovimiento(dx, dy);
                iris.style.transform = `translate(${m.x}px, ${m.y}px)`;
                window.clearTimeout(finMirada);
                finMirada = window.setTimeout(() => { iris.style.transform = ""; }, 260);
            }
        };
        const alEntrar = (e: PointerEvent) => {
            if (e.pointerType === "touch") return;
            const debajo = estadoDeElemento(e.target instanceof Element ? (e.target as unknown as ElementoCursor) : null);
            // Sin estados: solo la flecha y, en campos de texto, la viga (no se pierde el caret).
            ponerEstado(ajustesRef.current.estados || debajo === "texto" ? debajo : "reposo");
        };
        const alSalir = (e: PointerEvent) => {
            // Fuera de la ventana o dentro de un iframe (que pinta su propio puntero).
            const destino = e.relatedTarget as Element | null;
            if (!destino || destino.tagName === "IFRAME") mostrar(false);
        };
        const alPulsar = (e: PointerEvent) => {
            if (e.pointerType === "touch") {
                mostrar(false);
                return;
            }
            const ahora = performance.now();
            const g = golpeDeClic(e.button, ultimoClic === null ? null : ahora - ultimoClic);
            ultimoClic = g === "doble" ? null : ahora;
            if (parpadeaRef.current) golpe(g);
            window.clearTimeout(temporizadorMantener);
            if (e.button === 0) {
                temporizadorMantener = window.setTimeout(() => svg.classList.add("g-mantener"), MS_MANTENER);
            }
        };
        const alSoltar = () => {
            window.clearTimeout(temporizadorMantener);
            svg.classList.remove("g-mantener");
        };
        const alSalirDocumento = () => mostrar(false);

        const opciones = { capture: true, passive: true } as const;
        window.addEventListener("pointermove", alMover, opciones);
        window.addEventListener("pointerover", alEntrar, opciones);
        window.addEventListener("pointerout", alSalir, opciones);
        window.addEventListener("pointerdown", alPulsar, opciones);
        window.addEventListener("pointerup", alSoltar, opciones);
        window.addEventListener("pointercancel", alSoltar, opciones);
        document.documentElement.addEventListener("mouseleave", alSalirDocumento);
        window.addEventListener("blur", alSoltar);
        return () => {
            window.removeEventListener("pointermove", alMover, opciones);
            window.removeEventListener("pointerover", alEntrar, opciones);
            window.removeEventListener("pointerout", alSalir, opciones);
            window.removeEventListener("pointerdown", alPulsar, opciones);
            window.removeEventListener("pointerup", alSoltar, opciones);
            window.removeEventListener("pointercancel", alSoltar, opciones);
            document.documentElement.removeEventListener("mouseleave", alSalirDocumento);
            window.removeEventListener("blur", alSoltar);
            window.clearTimeout(finGolpe);
            window.clearTimeout(finMirada);
            window.clearTimeout(temporizadorMantener);
            window.clearTimeout(finAgita);
        };
        // El SVG se rehace al cambiar tamaño, aura u ocio: hay que volver a engancharse.
    }, [svgVivo, alto]);

    return (
        <div ref={capaRef} aria-hidden data-cursor-starseed-vivo style={ESTILO_CAPA_CURSOR}>
            <style>{CSS_CURSOR_STARSEED}</style>
            <span dangerouslySetInnerHTML={{ __html: svgVivo }} />
        </div>
    );
}
