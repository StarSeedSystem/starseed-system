/**
 * INT1222-O · `/internet` responde antes de que cargue el sistema: se pone en la página el HTML del servidor, se
 * ejecuta su guion y se toca, sin React; después llega React y sigue donde la persona iba.
 */
import { act, fireEvent } from "@testing-library/react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { GUION_VENTANA } from "@/lib/malla/internet-gratuito/ventana-arranque";
import { leerVisita, recogerVisita } from "@/lib/malla/internet-gratuito/ventana-web";
import { EVENTO_ABRIR_GUIA } from "@/lib/onboarding/guia-acceso";
import PaginaInternet from "../page";

const FICHA = "abcdefghijklmnopqrstuvwxyz-_0123";
const NODO = `http://10.83.0.1/aceptar?condiciones=si&ficha=${FICHA}`;
const original = window.location;
const w = window as unknown as { openStarseedGuide?: () => void; __igRelevado?: boolean };
const assign = vi.fn();
let caja: HTMLElement;
let raiz: Root | null = null;
let oyentes: [string, EventListener, boolean][] = [];

/** Lo que manda el servidor, con su hoja de estilo, y el guion ya ejecutado. */
function llega(hash = "") {
    Object.defineProperty(window, "location", { configurable: true, value: { hash, search: "", pathname: "/internet", assign, replace: vi.fn() } });
    caja = document.createElement("div");
    caja.innerHTML = renderToString(<PaginaInternet />);
    document.body.append(caja);
    new Function(GUION_VENTANA)();
}

const boton = (q: string) => caja.querySelector<HTMLElement>(`[data-ig="${q}"]`)!;
const seVe = (sel: string) => getComputedStyle(caja.querySelector(sel)!).display !== "none";
const llegaReact = () => act(async () => { raiz = hydrateRoot(caja, <PaginaInternet />); });

beforeEach(() => {
    push.mockReset();
    assign.mockReset();
    window.sessionStorage.clear();
    for (const donde of [window, document]) {
        const poner = donde.addEventListener.bind(donde);
        vi.spyOn(donde, "addEventListener").mockImplementation((t: string, f: unknown, o?: unknown) => {
            if (donde === window && t === "click" || donde === document && t === "change") oyentes.push([t, f as EventListener, true]);
            poner(t, f as EventListener, o as boolean);
        });
    }
});
afterEach(() => {
    act(() => raiz?.unmount());
    raiz = null;
    vi.restoreAllMocks();
    for (const [t, f, c] of oyentes) { window.removeEventListener(t, f, c); document.removeEventListener(t, f, c); }
    oyentes = [];
    caja.remove();
    delete w.openStarseedGuide;
    delete w.__igRelevado;
    for (const a of [...document.documentElement.attributes]) if (a.name.startsWith("data-ig")) document.documentElement.removeAttribute(a.name);
    Object.defineProperty(window, "location", { configurable: true, value: original });
});

describe("/internet antes de que cargue el sistema", () => {
    it("quien viene de un nodo ve el botón gratuito y se conecta tras aceptar", () => {
        llega(`#ficha=${FICHA}&kbps=4000`);
        expect(seVe("[data-ig-sin]")).toBe(false);
        expect(seVe("div[data-ig-con]")).toBe(true);
        fireEvent.click(boton("conectar"));
        expect(assign).not.toHaveBeenCalled();
        expect(seVe("#ig-faltan")).toBe(true);
        fireEvent.click(caja.querySelector("#ig-condiciones")!);
        expect(seVe("#ig-faltan")).toBe(false);
        fireEvent.click(boton("conectar"));
        expect(assign.mock.calls).toEqual([[NODO]]);
    });

    it("abrir, instalar y entrar en la cuenta pasan por el nodo; la visita queda guardada para la vuelta", () => {
        llega(`#ficha=${FICHA}&kbps=4000`);
        for (const q of ["abrir", "instalar", "cuenta"]) fireEvent.click(boton(q).querySelector("svg")!);
        expect(assign.mock.calls).toEqual([[`${NODO}&ir=abrir`], [`${NODO}&ir=instalar`], ["/login?next=%2Finternet%3Flisto%3D1"]]);
        expect(recogerVisita()).toEqual({ ficha: FICHA, kbps: 4000 });
    });

    it("por internet normal, o con una ficha que no vale, no ofrece el botón gratuito", () => {
        llega("#ficha=corta");
        expect(leerVisita("#ficha=corta")).toBeNull();
        expect(seVe("[data-ig-sin]")).toBe(true);
        expect(seVe("div[data-ig-con]")).toBe(false);
        fireEvent.click(boton("instalar"));
        fireEvent.click(boton("cuenta"));
        expect(assign.mock.calls).toEqual([["/instalar"], ["/login"]]);
    });

    it("la guía dice que se está abriendo y se abre al cargar, también si la página se recarga", async () => {
        const abierta = vi.fn();
        window.addEventListener(EVENTO_ABRIR_GUIA, abierta);
        const fallos = vi.spyOn(console, "error");
        llega();
        expect(seVe("[data-ig-guia-espera]")).toBe(false);
        fireEvent.click(boton("guia"));
        expect(seVe("[data-ig-guia-normal]")).toBe(false);
        expect(seVe("[data-ig-guia-espera]")).toBe(true);
        document.documentElement.removeAttribute("data-ig-espera");
        caja.remove();
        llega();
        expect(seVe("[data-ig-guia-espera]")).toBe(true);

        w.openStarseedGuide = () => undefined;
        await llegaReact();
        expect(abierta).toHaveBeenCalledTimes(1);
        expect(seVe("[data-ig-guia-normal]")).toBe(true);
        expect(fallos).not.toHaveBeenCalled();
        window.removeEventListener(EVENTO_ABRIR_GUIA, abierta);
    });

    it("al llegar React se conserva lo marcado y los toques ya no se atienden dos veces", async () => {
        const fallos = vi.spyOn(console, "error");
        llega(`#ficha=${FICHA}&kbps=4000`);
        fireEvent.click(caja.querySelector("#ig-condiciones")!);
        await llegaReact();
        expect(caja.querySelector<HTMLInputElement>("#ig-condiciones")!.checked).toBe(true);
        expect(seVe("div[data-ig-con]")).toBe(true);
        expect(caja.textContent).toContain("hasta 4 Mb/s");
        fireEvent.click(boton("conectar"));
        expect(assign.mock.calls).toEqual([[NODO]]);
        fireEvent.click(boton("cuenta"));
        expect(assign).toHaveBeenCalledTimes(1);
        expect(push).toHaveBeenCalledTimes(1);
        expect(fallos).not.toHaveBeenCalled();
    });
});
