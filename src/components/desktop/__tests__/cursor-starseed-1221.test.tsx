// CUR1221A — El cursor StarSeed (símbolo sin el círculo del día, el ojo parpadea al
// hacer clic) es el de fábrica, y llega también a las cuentas que guardaron los valores
// de fábrica viejos (puntero del sistema + onda líquida).
import React from "react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import {
    CURSORFX_VERSION,
    CursorFxHost,
    DEFAULT_CONFIG,
    cursorPreviewUri,
    cursorVivoActivo,
    migrarCursorFx,
} from "@/components/desktop/cursor-fx";
import {
    CAJA_CURSOR,
    cssCursorEstatico,
    estadoDeElemento,
    golpeDeClic,
    miradaDeMovimiento,
    puntoCaliente,
    svgCursorStarseed,
    SVG_CURSOR_ESTATICO,
} from "@/lib/desktop/cursor-starseed";
import { CURSOR_LISTINGS, GESTURE_ANIMATION_LISTINGS } from "@/components/desktop/desktop-listings";
import { toggleClickAnimation } from "@/components/control-panel/click-animation-toggle";
import { cleanupTimeoutMs, clickFxEndMs } from "@/lib/desktop/cursor-fx-timing";

describe("el cursor StarSeed es el de fábrica", () => {
    it("la config de fábrica es el cursor StarSeed con el parpadeo", () => {
        expect(DEFAULT_CONFIG).toEqual({ cursor: "starseed-ojo", click: "parpadeo" });
        expect(CURSOR_LISTINGS[0].id).toBe("starseed-ojo");
        expect(GESTURE_ANIMATION_LISTINGS.map((g) => g.id)).toContain("parpadeo");
    });

    it("migra a quien tenía los valores de fábrica viejos y respeta lo elegido a mano", () => {
        expect(migrarCursorFx({ cursor: "system", click: "liquid-ripple" })).toEqual(DEFAULT_CONFIG);
        expect(migrarCursorFx({})).toEqual(DEFAULT_CONFIG);
        expect(migrarCursorFx({ cursor: "orb", click: "star-burst" })).toEqual({ cursor: "orb", click: "star-burst" });
        expect(migrarCursorFx({ cursor: "starseed-triangle", click: "liquid-ripple" })).toEqual({ cursor: "starseed-triangle", click: "parpadeo" });
        expect(migrarCursorFx({ cursor: "system", click: "none" })).toEqual({ cursor: "starseed-ojo", click: "none" });
        // Ya en la versión 2: lo guardado se respeta tal cual, también el puntero del sistema.
        expect(migrarCursorFx({ cursor: "system", click: "liquid-ripple", v: CURSORFX_VERSION })).toEqual({ cursor: "system", click: "liquid-ripple" });
        expect(migrarCursorFx({ cursor: "nada", click: "rara", v: CURSORFX_VERSION } as unknown as Parameters<typeof migrarCursorFx>[0])).toEqual({ cursor: "system", click: "parpadeo" });
    });

    it("al volver a encender la animación de clic vuelve el parpadeo", () => {
        expect(toggleClickAnimation({ cursor: "starseed-ojo", click: "none" })).toEqual({ click: "parpadeo" });
        expect(toggleClickAnimation({ cursor: "starseed-ojo", click: "parpadeo" })).toEqual({ click: "none" });
    });

    it("el ojo pequeño vive hasta que termina su parpadeo", () => {
        expect(cleanupTimeoutMs("parpadeo")).toBeGreaterThan(clickFxEndMs("parpadeo"));
    });
});

describe("dibujo y punto caliente", () => {
    it("la punta del clic es el vértice del prisma sin círculo", () => {
        expect(puntoCaliente(CAJA_CURSOR.alto)).toEqual({ x: 60, y: 50 });
        expect(puntoCaliente(CAJA_CURSOR.alto, true)).toEqual({ x: 555, y: 730 });
        expect(cssCursorEstatico()).toMatch(/^url\("data:image\/svg\+xml,.+"\) 1 1, auto$/);
        expect(cursorPreviewUri("starseed-ojo")).toMatch(/^data:image\/svg\+xml,/);
    });

    it("el dibujo quieto no lleva párpados ni nada que animar; el vivo sí", () => {
        expect(SVG_CURSOR_ESTATICO).toContain('xmlns="http://www.w3.org/2000/svg"');
        expect(SVG_CURSOR_ESTATICO).not.toContain("c-psup");
        const vivo = svgCursorStarseed({ alto: 30, clases: "ssc e-reposo" });
        for (const parte of ["c-psup", "c-pinf", "c-pest", "c-iris", "c-chispa", "c-texto", "c-prisma"]) {
            expect(vivo).toContain(parte);
        }
        // Doce triángulos del prisma, como en el símbolo.
        const prisma = vivo.slice(vivo.indexOf('class="c-prisma"'), vivo.indexOf("</g>", vivo.indexOf('class="c-prisma"')));
        expect((prisma.match(/<path/g) ?? []).length).toBe(12);
    });

    it("clic, doble clic y botón derecho", () => {
        expect(golpeDeClic(0, null)).toBe("clic");
        expect(golpeDeClic(0, 200)).toBe("doble");
        expect(golpeDeClic(0, 900)).toBe("clic");
        expect(golpeDeClic(2, 100)).toBe("derecho");
    });

    it("el iris mira hacia el movimiento sin salirse del ojo", () => {
        expect(miradaDeMovimiento(0, 0)).toEqual({ x: 0, y: 0 });
        const m = miradaDeMovimiento(500, 500);
        expect(Math.abs(m.x)).toBeLessThanOrEqual(80);
        expect(Math.abs(m.y)).toBeLessThanOrEqual(50);
        expect(miradaDeMovimiento(3, 0).x).toBeGreaterThan(0);
    });
});

describe("el estado del cursor según lo que hay debajo", () => {
    afterEach(() => {
        document.body.innerHTML = "";
    });
    const pon = (html: string): Element => {
        document.body.innerHTML = html;
        return document.querySelector("#x") as Element;
    };

    it("lee enlaces, texto, prohibido, carga, mover, precisión y los data-cursor", () => {
        expect(estadoDeElemento(null)).toBe("reposo");
        expect(estadoDeElemento(pon('<div id="x">hola</div>'))).toBe("reposo");
        expect(estadoDeElemento(pon('<a href="/"><span id="x">ir</span></a>'))).toBe("enlace");
        expect(estadoDeElemento(pon('<button><b id="x">ok</b></button>'))).toBe("enlace");
        expect(estadoDeElemento(pon('<input id="x" type="text">'))).toBe("texto");
        expect(estadoDeElemento(pon('<textarea id="x"></textarea>'))).toBe("texto");
        expect(estadoDeElemento(pon('<input id="x" type="checkbox">'))).toBe("enlace");
        expect(estadoDeElemento(pon('<button disabled><b id="x">no</b></button>'))).toBe("prohibido");
        expect(estadoDeElemento(pon('<div aria-busy="true"><b id="x">...</b></div>'))).toBe("cargando");
        expect(estadoDeElemento(pon('<div id="x" class="absolute cursor-nwse-resize"></div>'))).toBe("mover");
        expect(estadoDeElemento(pon('<div id="x" class="cursor-crosshair"></div>'))).toBe("precision");
        expect(estadoDeElemento(pon('<div data-cursor="astraura"><a href="/"><i id="x"></i></a></div>'))).toBe("astraura");
        expect(estadoDeElemento(pon('<div data-cursor="remoto"><i id="x"></i></div>'))).toBe("remoto");
    });
});

describe("CursorFxHost con el cursor StarSeed", () => {
    const ponPuntero = (fino: boolean) => {
        Object.defineProperty(window, "matchMedia", {
            configurable: true,
            value: (q: string) => ({
                matches: q.includes("pointer: fine") ? fino : false,
                addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
            }),
        });
    };
    beforeEach(() => {
        vi.useFakeTimers();
        localStorage.removeItem("starseed.cursorfx.v1");
    });
    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        document.getElementById("starseed-cursorfx-style")?.remove();
    });

    it("solo se dibuja vivo con ratón, sin movimiento reducido y sin el Mausbot como cursor", () => {
        const o = { punteroFino: true, reducido: false, mausbotCursor: false };
        expect(cursorVivoActivo(DEFAULT_CONFIG, o)).toBe(true);
        expect(cursorVivoActivo(DEFAULT_CONFIG, { ...o, punteroFino: false })).toBe(false);
        expect(cursorVivoActivo(DEFAULT_CONFIG, { ...o, reducido: true })).toBe(false);
        expect(cursorVivoActivo(DEFAULT_CONFIG, { ...o, mausbotCursor: true })).toBe(false);
        expect(cursorVivoActivo({ cursor: "orb", click: "parpadeo" }, o)).toBe(false);
    });

    it("con ratón: oculta el nativo, sigue al puntero y el ojo parpadea al hacer clic", () => {
        ponPuntero(true);
        const { container } = render(<CursorFxHost />);
        const capa = container.querySelector("[data-cursor-starseed-vivo]") as HTMLElement;
        expect(capa).toBeTruthy();
        expect(document.getElementById("starseed-cursorfx-style")?.textContent).toContain("cursor: none !important");
        expect(capa.style.visibility).toBe("hidden");

        act(() => {
            window.dispatchEvent(new MouseEvent("pointermove", { clientX: 200, clientY: 100 }));
        });
        expect(capa.style.visibility).toBe("visible");
        // La punta (no la esquina del dibujo) queda en el puntero.
        const p = puntoCaliente(30);
        expect(capa.style.transform).toBe(`translate3d(${200 - p.x}px, ${100 - p.y}px, 0)`);

        const svg = capa.querySelector("svg") as SVGSVGElement;
        act(() => {
            window.dispatchEvent(new MouseEvent("pointerdown", { clientX: 200, clientY: 100, button: 0 }));
        });
        expect(svg.classList.contains("g-clic")).toBe(true);
        // El parpadeo lo hace el propio cursor: no se pinta el ojo pequeño aparte.
        expect(container.querySelectorAll(".ss-cfx-ojo").length).toBe(0);
        act(() => {
            vi.advanceTimersByTime(500);
        });
        expect(svg.classList.contains("g-clic")).toBe(false);
        expect(svg.classList.contains("g-mantener")).toBe(true);
        act(() => {
            window.dispatchEvent(new MouseEvent("pointerup", { clientX: 200, clientY: 100, button: 0 }));
        });
        expect(svg.classList.contains("g-mantener")).toBe(false);
    });

    it("sobre un enlace el cursor cambia de estado", () => {
        ponPuntero(true);
        const { container } = render(
            <div>
                <CursorFxHost />
                <a href="/x" id="enlace">ir</a>
            </div>,
        );
        const svg = container.querySelector("[data-cursor-starseed-vivo] svg") as SVGSVGElement;
        act(() => {
            container.querySelector("#enlace")!.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
        });
        expect(svg.classList.contains("e-enlace")).toBe(true);
        expect(svg.classList.contains("e-reposo")).toBe(false);
    });

    it("sin ratón: queda el dibujo quieto y un ojo pequeño parpadea donde tocas", () => {
        ponPuntero(false);
        const { container } = render(<CursorFxHost />);
        expect(container.querySelector("[data-cursor-starseed-vivo]")).toBeNull();
        expect(document.getElementById("starseed-cursorfx-style")?.textContent).toContain('url("data:image/svg+xml,');
        act(() => {
            window.dispatchEvent(new MouseEvent("pointerdown", { clientX: 50, clientY: 60, button: 0 }));
        });
        expect(container.querySelectorAll(".ss-cfx-ojo").length).toBe(1);
        act(() => {
            vi.advanceTimersByTime(cleanupTimeoutMs("parpadeo") + 5);
        });
        expect(container.querySelectorAll(".ss-cfx-ojo").length).toBe(0);
    });
});
