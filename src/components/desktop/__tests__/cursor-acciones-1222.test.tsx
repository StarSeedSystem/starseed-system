// CUR1222A — Acciones que no tenían su animación: Astraura escuchando, cargar una
// página, arrastrar, señales de cualquier app; y el clic con su onda de luz.
import React from "react";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { CursorStarseedVivo } from "@/components/desktop/cursor-starseed-vivo";
import {
    EVENTO_ESTADO_CURSOR,
    MS_SENAL_MAX,
    clicNavega,
    estadoCombinado,
    marcarCursor,
    senalValida,
    svgCursorStarseed,
    type EstadoCursor,
} from "@/lib/desktop/cursor-starseed";
import { CSS_CURSOR_STARSEED } from "@/lib/desktop/cursor-starseed-css";

const mapa = (pares: [string, EstadoCursor, number][]) => new Map(pares.map(([o, estado, hasta]) => [o, { estado, hasta }]));

describe("estadoCombinado", () => {
    it("una señal del sistema tapa el reposo y el enlace, no el texto ni el «sin permiso»", () => {
        const s = mapa([["astraura", "astraura", 2000]]);
        expect(estadoCombinado("reposo", s, 1000)).toBe("astraura");
        expect(estadoCombinado("enlace", s, 1000)).toBe("astraura");
        expect(estadoCombinado("texto", s, 1000)).toBe("texto");
        expect(estadoCombinado("prohibido", s, 1000)).toBe("prohibido");
    });
    it("gana Astraura a una carga, y una señal caducada no cuenta", () => {
        expect(estadoCombinado("reposo", mapa([["navegar", "cargando", 2000], ["astraura", "astraura", 2000]]), 1000)).toBe("astraura");
        expect(estadoCombinado("reposo", mapa([["navegar", "cargando", 900]]), 1000)).toBe("reposo");
    });
});

describe("senalValida y clicNavega", () => {
    it("rechaza estados inventados y acota la duración", () => {
        expect(senalValida({ origen: "x", estado: "explota" })).toBeNull();
        expect(senalValida({ origen: "", estado: "cargando" })).toBeNull();
        expect(senalValida({ origen: "x", estado: "cargando", ms: 1e9 })?.ms).toBe(MS_SENAL_MAX);
        expect(senalValida({ origen: "x", estado: null })).toEqual({ origen: "x", estado: null, ms: 8000 });
    });
    it("solo un enlace propio a otra ruta, sin teclas ni pestaña nueva, es navegar", () => {
        const aqui = { origin: "https://s.app", pathname: "/escritorios", search: "" };
        const sin = { ctrl: false, meta: false, shift: false, alt: false, boton: 0 };
        const a = (href: string, target = "", attrs: string[] = []) => ({ href, target, hasAttribute: (n: string) => attrs.includes(n) });
        expect(clicNavega(a("https://s.app/cuenta"), aqui, sin)).toBe(true);
        expect(clicNavega(a("https://s.app/escritorios"), aqui, sin)).toBe(false);
        expect(clicNavega(a("https://otra.web/x"), aqui, sin)).toBe(false);
        expect(clicNavega(a("https://s.app/cuenta", "_blank"), aqui, sin)).toBe(false);
        expect(clicNavega(a("https://s.app/cuenta"), aqui, { ...sin, meta: true })).toBe(false);
        expect(clicNavega(a("https://s.app/f.zip", "", ["download"]), aqui, sin)).toBe(false);
    });
});

describe("el clic se ve", () => {
    it("el dibujo vivo trae la onda y el CSS la anima en clic, doble y derecho", () => {
        expect(svgCursorStarseed({ alto: 30 })).toContain('class="c-onda"');
        expect(svgCursorStarseed({ alto: 30, conAnimacion: false })).not.toContain("c-onda");
        for (const g of ["g-clic", "g-doble", "g-derecho"]) expect(CSS_CURSOR_STARSEED).toMatch(new RegExp(`\\.ssc\\.${g} \\.c-onda\\{animation:ssc-onda`));
        expect(CSS_CURSOR_STARSEED).toContain(".ssc.g-clic .c-psup,.ssc.g-clic .t-psup{animation:ssc-sup 240ms");
    });
});

describe("CursorStarseedVivo responde a las acciones", () => {
    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        delete (window as unknown as { STARSEED_AURORA?: unknown }).STARSEED_AURORA;
    });
    const pinta = () => {
        const r = render(<CursorStarseedVivo parpadeaAlClic />);
        const svg = r.container.querySelector("svg")!;
        return { ...r, svg };
    };
    const ev = (tipo: string, init: Record<string, unknown>) => {
        const e = new MouseEvent(tipo, { bubbles: true, ...init }) as MouseEvent & { pointerType?: string };
        Object.defineProperty(e, "pointerType", { value: "mouse" });
        return e;
    };

    it("Astraura escuchando pone el aura; al callar vuelve al reposo", () => {
        const { svg } = pinta();
        const estado = { listening: true };
        (window as unknown as { STARSEED_AURORA: unknown }).STARSEED_AURORA = { getState: () => estado };
        act(() => { window.dispatchEvent(new CustomEvent("starseed:aurora-state")); });
        expect(svg.classList.contains("e-astraura")).toBe(true);
        estado.listening = false;
        act(() => { window.dispatchEvent(new CustomEvent("starseed:aurora-state")); });
        expect(svg.classList.contains("e-reposo")).toBe(true);
    });

    it("marcarCursor de cualquier app pone «cargando» y caduca sola", () => {
        vi.useFakeTimers();
        const { svg } = pinta();
        act(() => { marcarCursor("prueba", "cargando", 1000); });
        expect(svg.classList.contains("e-cargando")).toBe(true);
        act(() => { vi.advanceTimersByTime(1100); });
        expect(svg.classList.contains("e-cargando")).toBe(false);
        act(() => { window.dispatchEvent(new CustomEvent(EVENTO_ESTADO_CURSOR, { detail: { origen: "x", estado: "explota" } })); });
        expect(svg.classList.contains("e-reposo")).toBe(true);
    });

    it("con el botón pulsado y moviendo enseña las flechas de arrastrar; al soltar se van", () => {
        const { svg } = pinta();
        act(() => {
            window.dispatchEvent(ev("pointermove", { clientX: 100, clientY: 100 }));
            window.dispatchEvent(ev("pointerdown", { clientX: 100, clientY: 100, button: 0 }));
            window.dispatchEvent(ev("pointermove", { clientX: 130, clientY: 104 }));
        });
        expect(svg.classList.contains("g-arrastra")).toBe(true);
        act(() => { window.dispatchEvent(ev("pointerup", { clientX: 130, clientY: 104 })); });
        expect(svg.classList.contains("g-arrastra")).toBe(false);
    });

    it("pulsar un enlace a otra página pone «cargando» hasta que cambia la ruta", async () => {
        vi.useFakeTimers();
        const r = render(<CursorStarseedVivo parpadeaAlClic ruta="/escritorios" />);
        const svg = r.container.querySelector("svg")!;
        const a = document.createElement("a");
        a.href = "/cuenta";
        a.addEventListener("click", (e) => e.preventDefault, { once: true });
        document.body.appendChild(a);
        act(() => { a.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0 })); vi.advanceTimersByTime(1); });
        expect(svg.classList.contains("e-cargando")).toBe(true);
        r.rerender(<CursorStarseedVivo parpadeaAlClic ruta="/cuenta" />);
        expect(svg.classList.contains("e-cargando")).toBe(false);
        a.remove();
    });
});
