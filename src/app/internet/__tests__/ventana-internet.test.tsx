import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { EVENTO_ABRIR_GUIA, pedirAccesoDesdeGuia } from "@/lib/onboarding/guia-acceso";
import { VentanaInternet } from "../ventana-internet";

const FICHA = "abcdefghijklmnopqrstuvwxyz-_0123";
const w = window as unknown as { openStarseedGuide?: () => void };
const assign = vi.fn();
const replace = vi.fn();
const original = window.location;

function abrirEn(hash = "", search = "") {
    Object.defineProperty(window, "location", { configurable: true, value: { hash, search, pathname: "/internet", assign, replace } });
    render(<VentanaInternet />);
}

beforeEach(() => { push.mockReset(); assign.mockReset(); replace.mockReset(); window.sessionStorage.clear(); });
afterEach(() => {
    cleanup();
    vi.useRealTimers();
    delete w.openStarseedGuide;
    Object.defineProperty(window, "location", { configurable: true, value: original });
});

describe("/internet", () => {
    it("lleva el símbolo, el fondo animado, la guía y las opciones de siempre", () => {
        abrirEn(`#ficha=${FICHA}&kbps=4000`);
        expect(screen.getByRole("img", { name: "Símbolo de StarSeed" })).toBeTruthy();
        expect(screen.getByTestId("fondo-ligero")).toBeTruthy();
        expect(screen.getByRole("button", { name: /guía de introducción/ })).toBeTruthy();
        expect(screen.getByRole("link", { name: /abrir StarSeed OS/ }).getAttribute("href")).toBe(`http://10.83.0.1/aceptar?condiciones=si&ficha=${FICHA}&ir=abrir`);
        expect(screen.getByRole("button", { name: /Iniciar sesión/ })).toBeTruthy();
        expect(screen.getByRole("button", { name: /Instalar StarSeed OS/ })).toBeTruthy();
        expect(screen.getByText(/hasta 4 Mb\/s/)).toBeTruthy();
    });

    it("para conectarse gratis hay que aceptar las condiciones", () => {
        abrirEn(`#ficha=${FICHA}`);
        fireEvent.click(screen.getByRole("button", { name: /Conectarme gratis/ }));
        expect(assign).not.toHaveBeenCalled();
        expect(screen.getByRole("alert").textContent).toMatch(/condiciones/);
        fireEvent.click(screen.getByRole("checkbox"));
        fireEvent.click(screen.getByRole("button", { name: /Conectarme gratis/ }));
        expect(assign).toHaveBeenCalledWith(`http://10.83.0.1/aceptar?condiciones=si&ficha=${FICHA}`);
    });

    it("sin nodo no ofrece un botón que no puede funcionar", () => {
        abrirEn();
        expect(screen.queryByRole("button", { name: /Conectarme gratis/ })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: /Instalar StarSeed OS/ }));
        expect(push).toHaveBeenCalledWith("/instalar");
    });

    it("«Ya lo tengo» abre la app desde un navegador y su pantalla si ya se está dentro", () => {
        const enlace = () => screen.getByRole("link", { name: /abrir StarSeed OS/ }).getAttribute("href");
        abrirEn();
        expect(enlace()).toBe("starseed://malla/internet-gratuito");
        cleanup();
        const t = window as unknown as { __TAURI__?: unknown };
        t.__TAURI__ = { core: { invoke: () => Promise.resolve(null) } };
        try {
            abrirEn();
            expect(enlace()).toBe("/red-mesh?vista=internet");
        } finally {
            delete t.__TAURI__;
        }
    });

    it("el botón abre la guía aunque tarde en montarse, y ?guia=1 la abre sola", () => {
        vi.useFakeTimers();
        const abierta = vi.fn();
        window.addEventListener(EVENTO_ABRIR_GUIA, abierta);
        abrirEn("", "?guia=1");
        expect(abierta).not.toHaveBeenCalled();
        w.openStarseedGuide = () => undefined;
        act(() => { vi.advanceTimersByTime(300); });
        expect(abierta).toHaveBeenCalledTimes(1);
        expect((abierta.mock.calls[0][0] as CustomEvent).detail).toEqual({ desde: "internet" });
        window.removeEventListener(EVENTO_ABRIR_GUIA, abierta);
    });

    it("al final de la guía: instalar (abriendo internet en el nodo), crear cuenta o entrar", () => {
        abrirEn(`#ficha=${FICHA}`);
        act(() => { pedirAccesoDesdeGuia("instalar"); });
        expect(assign).toHaveBeenCalledWith(`http://10.83.0.1/aceptar?condiciones=si&ficha=${FICHA}&ir=instalar`);
        act(() => { pedirAccesoDesdeGuia("crear-cuenta"); pedirAccesoDesdeGuia("entrar"); });
        expect(push.mock.calls).toEqual([["/login?cuenta=nueva&next=%2Finternet%3Flisto%3D1"], ["/login?next=%2Finternet%3Flisto%3D1"]]);
    });

    it("al volver de entrar en la cuenta, el nodo lo conecta, y solo una vez", () => {
        abrirEn(`#ficha=${FICHA}`);
        fireEvent.click(screen.getByRole("button", { name: /Iniciar sesión/ }));
        cleanup();
        abrirEn("", "?listo=1");
        expect(replace).toHaveBeenCalledWith(`http://10.83.0.1/aceptar?condiciones=si&ficha=${FICHA}`);
        cleanup();
        abrirEn("", "?listo=1");
        expect(replace).toHaveBeenCalledTimes(1);
    });
});
