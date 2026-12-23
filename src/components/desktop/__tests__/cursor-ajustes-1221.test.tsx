// CUR1221B — Configurador del cursor por neurona: capas fábrica ⊕ cuenta ⊕ neurona,
// ajustes vivos (tamaño, aura, mirada, estados, ocio, agitar), acción del clic central,
// y la función «Cursor y clic» del dock y del editor universal.
import React from "react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/escritorios" }));
vi.mock("@/lib/neurons/neurons", () => ({
    nombreEsteAparato: () => "Mac de estudio",
    thisDeviceId: () => "aparato-1",
    listNeurons: async () => [
        { id: "aparato-1", name: "Mac de estudio", isThisDevice: true },
        { id: "aparato-2", name: "Maggabox", isThisDevice: false },
    ],
}));

import {
    AJUSTES_CURSOR_FABRICA,
    CLAVE_AJUSTES_CURSOR,
    almacenVacio,
    cambiarCapa,
    colorValido,
    destinoClicCentral,
    detectarAgitar,
    leerAjustesCursor,
    leerAlmacen,
    olvidarNeurona,
    resolverAjustesCursor,
    sanearCapa,
} from "@/lib/desktop/cursor-ajustes";
import { CursorFxHost, cursorFxEfectivo } from "@/components/desktop/cursor-fx";
import { svgCursorVivo } from "@/components/desktop/cursor-starseed-vivo";
import { CursorConfigurador } from "@/components/desktop/cursor-configurador";
import { puntoCaliente } from "@/lib/desktop/cursor-starseed";
import {
    CATALOGO_FUNCIONES_BASICAS,
    CONFIG_DEFAULTS,
    RUTAS_FUNCIONES,
    estadoFuncionBasica,
    type ContextoFunciones,
} from "@/lib/dock/funciones-basicas";
import { DOCK_ICON_MAP } from "@/components/layout/dock-config";

describe("capas del cursor: fábrica ⊕ cuenta ⊕ neurona", () => {
    it("sin nada guardado quedan los de fábrica", () => {
        const r = resolverAjustesCursor(almacenVacio(), "aparato-1");
        expect(r.ajustes).toEqual(AJUSTES_CURSOR_FABRICA);
        expect(r.cursor).toBeUndefined();
    });

    it("la neurona pisa a la cuenta solo en lo que fija y solo en su aparato", () => {
        let a = cambiarCapa(almacenVacio(), "cuenta", { tamano: 40, aura: "#7c3aed", mirada: false });
        a = cambiarCapa(a, { neurona: "aparato-1" }, { tamano: 56, cursor: "orb", click: "star-burst" });
        const aqui = resolverAjustesCursor(a, "aparato-1");
        expect(aqui.ajustes).toMatchObject({ tamano: 56, aura: "#7c3aed", mirada: false });
        expect(aqui.cursor).toBe("orb");
        expect(aqui.click).toBe("star-burst");
        const otra = resolverAjustesCursor(a, "aparato-2");
        expect(otra.ajustes.tamano).toBe(40);
        expect(otra.cursor).toBeUndefined();
    });

    it("quitar un campo vuelve a heredar, y una neurona vacía desaparece", () => {
        let a = cambiarCapa(almacenVacio(), { neurona: "n" }, { agitar: false });
        expect(a.neuronas.n).toEqual({ agitar: false });
        a = cambiarCapa(a, { neurona: "n" }, { agitar: undefined });
        expect(a.neuronas.n).toBeUndefined();
        a = cambiarCapa(a, { neurona: "n" }, { mirada: false });
        expect(olvidarNeurona(a, "n").neuronas).toEqual({});
    });

    it("lo que llega de otra neurona se sanea: tamaño acotado, color solo #rrggbb", () => {
        expect(sanearCapa({ tamano: 900, aura: "red;}</style><script>", estados: "si", clicCentral: "borrar-todo" })).toEqual({ tamano: 64 });
        expect(sanearCapa({ tamano: 3, aura: "#ABC" })).toEqual({ tamano: 20, aura: "#aabbcc" });
        expect(colorValido("url(x)")).toBeNull();
        expect(leerAlmacen("no es json")).toEqual(almacenVacio());
        expect(leerAlmacen({ cuenta: { mirada: false }, neuronas: { a: { aura: "#FF0000" } } }).neuronas.a).toEqual({ aura: "#ff0000" });
    });
});

describe("cursor y clic efectivos en esta neurona", () => {
    const cuenta = { cursor: "starseed-ojo", click: "parpadeo" } as const;
    it("la neurona puede fijar su cursor y su clic", () => {
        expect(cursorFxEfectivo(cuenta, { cursor: "orb", click: "neon-bubble" })).toEqual({ cursor: "orb", click: "neon-bubble" });
    });
    it("sin capa, o con valores raros, manda la cuenta", () => {
        expect(cursorFxEfectivo(cuenta, {})).toEqual(cuenta);
        expect(cursorFxEfectivo(cuenta, { cursor: "inventado", click: "raro" })).toEqual(cuenta);
        expect(cursorFxEfectivo(cuenta, { cursor: "system" })).toEqual({ cursor: "system", click: "parpadeo" });
    });
});

describe("acciones y agitar", () => {
    it("el clic central abre lo elegido por su bus o su ruta", () => {
        expect(destinoClicCentral("astraura")).toEqual({ tipo: "evento", nombre: "starseed:open-aurora-exocortex" });
        expect(destinoClicCentral("protomolecula")).toMatchObject({ tipo: "evento", nombre: "starseed:protomolecula-abrir" });
        expect(destinoClicCentral("editor")).toMatchObject({ tipo: "evento", nombre: "starseed:open-editor" });
        expect(destinoClicCentral("buscar")).toEqual({ tipo: "ruta", ruta: "/hub?tab=buscador" });
        expect(destinoClicCentral("ninguna")).toBeNull();
    });

    it("agitar a los lados se reconoce; moverse en línea recta no", () => {
        const vaiven = [60, -60, 60, -60, 60, -60].map((dx, i) => ({ t: 1000 + i * 60, dx }));
        expect(detectarAgitar(vaiven, 1400)).toBe(true);
        const recto = Array.from({ length: 10 }, (_, i) => ({ t: 1000 + i * 30, dx: 50 }));
        expect(detectarAgitar(recto, 1300)).toBe(false);
        // Un vaivén viejo (fuera de la ventana) no cuenta.
        expect(detectarAgitar(vaiven, 3000)).toBe(false);
        // Temblores pequeños no cuentan.
        expect(detectarAgitar(vaiven.map((m) => ({ ...m, dx: m.dx / 10 })), 1400)).toBe(false);
    });
});

describe("el dibujo vivo con los ajustes", () => {
    it("lleva el color del aura y nada más del usuario", () => {
        const svg = svgCursorVivo(40, "#ff2bd6", true);
        expect(svg).toContain("#ff2bd6");
        expect(svg).not.toMatch(/#00F0FF/i);
        expect(svgCursorVivo(40, "red\"><script>", true)).not.toContain("<script>");
        expect(svgCursorVivo(40, "#ff2bd6", false)).toContain("sin-ocio");
    });
});

describe("CursorFxHost aplica la capa de esta neurona", () => {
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
        localStorage.setItem("starseed.neuron.device-id", "aparato-1");
    });
    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        localStorage.removeItem(CLAVE_AJUSTES_CURSOR);
        localStorage.removeItem("starseed.neuron.device-id");
        document.getElementById("starseed-cursorfx-style")?.remove();
    });

    it("el cursor de esta neurona pisa al de la cuenta", () => {
        ponPuntero(true);
        localStorage.setItem(CLAVE_AJUSTES_CURSOR, JSON.stringify({ v: 1, cuenta: {}, neuronas: { "aparato-1": { cursor: "orb" } } }));
        const { container } = render(<CursorFxHost />);
        expect(container.querySelector("[data-cursor-starseed-vivo]")).toBeNull();
        expect(document.getElementById("starseed-cursorfx-style")?.textContent).toContain("10 10, auto");
    });

    it("el tamaño y el aura llegan al cursor vivo; sin estados solo hay flecha", () => {
        ponPuntero(true);
        localStorage.setItem(CLAVE_AJUSTES_CURSOR, JSON.stringify({ v: 1, cuenta: { aura: "#39ff14", estados: false }, neuronas: { "aparato-1": { tamano: 48 } } }));
        const { container } = render(
            <div>
                <CursorFxHost />
                <a href="/x" id="enlace">ir</a>
            </div>,
        );
        const capa = container.querySelector("[data-cursor-starseed-vivo]") as HTMLElement;
        const svg = capa.querySelector("svg") as SVGSVGElement;
        expect(svg.getAttribute("height")).toBe("48");
        expect(capa.innerHTML).toContain("#39ff14");
        act(() => { window.dispatchEvent(new MouseEvent("pointermove", { clientX: 300, clientY: 200 })); });
        const p = puntoCaliente(48);
        expect(capa.style.transform).toBe(`translate3d(${300 - p.x}px, ${200 - p.y}px, 0)`);
        act(() => { container.querySelector("#enlace")!.dispatchEvent(new MouseEvent("pointerover", { bubbles: true })); });
        expect(svg.classList.contains("e-enlace")).toBe(false);
        expect(svg.classList.contains("e-reposo")).toBe(true);
    });

    it("agitar el ratón agranda el cursor un momento", () => {
        ponPuntero(true);
        const { container } = render(<CursorFxHost />);
        const svg = container.querySelector("[data-cursor-starseed-vivo] svg") as SVGSVGElement;
        let x = 400;
        act(() => {
            window.dispatchEvent(new MouseEvent("pointermove", { clientX: x, clientY: 200 }));
            for (let i = 0; i < 8; i++) {
                x += i % 2 === 0 ? 80 : -80;
                window.dispatchEvent(new MouseEvent("pointermove", { clientX: x, clientY: 200 }));
                vi.advanceTimersByTime(40);
            }
        });
        expect(svg.classList.contains("g-agita")).toBe(true);
        act(() => { vi.advanceTimersByTime(1000); });
        expect(svg.classList.contains("g-agita")).toBe(false);
    });

    it("el clic central abre Astraura si se eligió", () => {
        ponPuntero(true);
        localStorage.setItem(CLAVE_AJUSTES_CURSOR, JSON.stringify({ v: 1, cuenta: { clicCentral: "astraura" }, neuronas: {} }));
        const oido = vi.fn();
        window.addEventListener("starseed:open-aurora-exocortex", oido);
        render(<CursorFxHost />);
        act(() => { window.dispatchEvent(new MouseEvent("mousedown", { button: 1, cancelable: true })); });
        expect(oido).toHaveBeenCalledTimes(1);
        act(() => { window.dispatchEvent(new MouseEvent("mousedown", { button: 0 })); });
        expect(oido).toHaveBeenCalledTimes(1);
        window.removeEventListener("starseed:open-aurora-exocortex", oido);
    });
});

describe("el configurador", () => {
    beforeEach(() => {
        localStorage.removeItem("starseed.cursorfx.v1");
        localStorage.removeItem(CLAVE_AJUSTES_CURSOR);
        localStorage.setItem("starseed.neuron.device-id", "aparato-1");
    });
    afterEach(() => {
        cleanup();
        localStorage.removeItem(CLAVE_AJUSTES_CURSOR);
        localStorage.removeItem("starseed.cursorfx.v1");
    });

    it("en «Todas mis neuronas» cambia la cuenta", async () => {
        render(<CursorConfigurador />);
        fireEvent.click(screen.getByRole("switch", { name: "El ojo mira hacia donde vas" }));
        expect(leerAjustesCursor().cuenta).toEqual({ mirada: false });
        fireEvent.click(screen.getAllByTitle(/burbuja/i)[0]);
        expect(JSON.parse(localStorage.getItem("starseed.cursorfx.v1")!).click).toBe("neon-bubble");
    });

    it("en una neurona guarda solo lo suyo y se puede volver a la cuenta", async () => {
        render(<CursorConfigurador />);
        const maggabox = await waitFor(() => screen.getByRole("radio", { name: /Maggabox/ }));
        fireEvent.click(maggabox);
        expect(screen.getAllByText("de la cuenta").length).toBeGreaterThan(0);
        fireEvent.click(screen.getByRole("switch", { name: "Parpadea de vez en cuando en reposo" }));
        expect(leerAjustesCursor().neuronas["aparato-2"]).toEqual({ parpadeoOcioso: false });
        expect(leerAjustesCursor().cuenta).toEqual({});
        fireEvent.click(screen.getByText("solo aquí · deshacer"));
        expect(leerAjustesCursor().neuronas["aparato-2"]).toBeUndefined();
        expect(screen.getByRole("radio", { name: /Esta neurona · Mac de estudio/ })).toBeTruthy();
    });

    it("la vista previa enseña los estados del Cursor StarSeed", () => {
        const { container } = render(<CursorConfigurador />);
        expect(container.querySelectorAll("figure[data-cursor] svg").length).toBe(8);
    });
});

describe("«Cursor y clic» en Funciones", () => {
    const ctx: ContextoFunciones = {
        puedeAtras: true, puedeAdelante: true,
        deshacer: { posible: false }, rehacer: { posible: false }, portapapeles: true,
    };
    it("está en el catálogo, oculta de fábrica, con icono del dock y abre el configurador", () => {
        expect(CATALOGO_FUNCIONES_BASICAS.find((f) => f.id === "cursor")?.icono).toBe("MousePointerClick");
        expect(CONFIG_DEFAULTS.find((c) => c.id === "cursor")).toMatchObject({ visible: false });
        expect(Object.keys(DOCK_ICON_MAP)).toContain("MousePointerClick");
        expect(RUTAS_FUNCIONES.cursor).toBe("/cuenta#cursor");
        expect(estadoFuncionBasica("cursor", ctx).habilitada).toBe(true);
    });
});
