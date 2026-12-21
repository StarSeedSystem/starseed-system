// @vitest-environment jsdom
/**
 * CUR1221E — Pasar el cursor a otra neurona por la orilla: ajustes por aparato,
 * geometría del paso, cola de órdenes, la orden «puntero» en la lista cerrada
 * del control remoto y su entrega dentro de StarSeed.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ACCIONES, validarPuntero } from "@/lib/control-remoto/niveles";
import { CLAVE_ORILLAS, ORILLAS_FABRICA, cambiarOrillas, editarOrillas, leerAlmacenOrillas, leerOrillas, orillasDe } from "../orillas";
import { ColaPuntero, avanzar, golpeDeBoton, orillaTocada, puntoDeEntrada, type ArgsPuntero } from "../paso";
import { EVENTO_PUNTERO_REMOTO, entregarGolpe, entregarRueda, recibirPuntero } from "../recibir";

const ID = "aparato-1";

beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("starseed.neuron.device-id", ID);
});

describe("ajustes de las orillas", () => {
    it("de fábrica: encendido, recibe y sin orillas; lo raro se suelta", () => {
        expect(orillasDe(leerOrillas(), ID)).toEqual(ORILLAS_FABRICA);
        const a = leerAlmacenOrillas(JSON.stringify({ aparatos: { [ID]: { activo: "si", recibir: false, orillas: { izquierda: "n-2", arriba: "<script>", centro: "n-3" } }, "mal id!": {} } }));
        expect(a.aparatos[ID]).toEqual({ activo: true, recibir: false, orillas: { izquierda: "n-2" } });
        expect(Object.keys(a.aparatos)).toEqual([ID]);
    });

    it("una neurona va detrás de una sola orilla y «Nada» la quita", () => {
        let a = cambiarOrillas({ v: 1, aparatos: {} }, ID, { orillas: { izquierda: "n-2" } });
        a = cambiarOrillas(a, ID, { orillas: { derecha: "n-2" } });
        expect(a.aparatos[ID].orillas).toEqual({ derecha: "n-2" });
        a = cambiarOrillas(a, ID, { orillas: { derecha: undefined } });
        expect(a.aparatos[ID].orillas).toEqual({});
    });

    it("se guarda en su clave y avisa", () => {
        const oido = vi.fn();
        window.addEventListener("starseed:cursor-orillas", oido);
        editarOrillas(ID, { orillas: { abajo: "n-9" } });
        expect(JSON.parse(localStorage.getItem(CLAVE_ORILLAS)!).aparatos[ID].orillas).toEqual({ abajo: "n-9" });
        expect(oido).toHaveBeenCalled();
    });
});

describe("geometría del paso", () => {
    it("reconoce cada orilla y nada en el centro", () => {
        expect(orillaTocada(0, 300, 1000, 800)).toBe("izquierda");
        expect(orillaTocada(999, 300, 1000, 800)).toBe("derecha");
        expect(orillaTocada(500, 1, 1000, 800)).toBe("arriba");
        expect(orillaTocada(500, 799, 1000, 800)).toBe("abajo");
        expect(orillaTocada(500, 400, 1000, 800)).toBeNull();
    });

    it("entra por la orilla opuesta, a la misma altura", () => {
        expect(puntoDeEntrada("izquierda", 0, 0.3)).toEqual({ x: 0.996, y: 0.3 });
        expect(puntoDeEntrada("abajo", 0.25, 1)).toEqual({ x: 0.25, y: 0.004 });
    });

    it("avanza con el ratón y vuelve al cruzar de regreso", () => {
        const p = avanzar("izquierda", { x: 0.5, y: 0.5 }, -100, 80, 1000, 800);
        expect(p).toEqual({ x: 0.4, y: 0.6 });
        expect(avanzar("izquierda", { x: 0.99, y: 0.5 }, 30, 0, 1000, 800)).toBe("vuelve");
        expect(avanzar("izquierda", { x: 0.01, y: 0.5 }, -30, 0, 1000, 800)).toEqual({ x: 0, y: 0.5 });
        expect(avanzar("abajo", { x: 0.5, y: 0.001 }, 0, -10, 1000, 800)).toBe("vuelve");
    });

    it("traduce los botones", () => {
        expect(golpeDeBoton("mousedown", 0)).toBe("abajo");
        expect(golpeDeBoton("mousedown", 2)).toBeNull();
        expect(golpeDeBoton("contextmenu", 2)).toBe("derecho");
        expect(golpeDeBoton("auxclick", 1)).toBe("medio");
    });
});

describe("cola de órdenes «puntero»", () => {
    it("una en vuelo, funde movimientos y nunca pierde golpes", async () => {
        const enviados: ArgsPuntero[] = [];
        let soltar: () => void = () => { };
        const mandar = vi.fn((a: ArgsPuntero) => { enviados.push(a); return new Promise<{ ok: boolean }>((ok) => { soltar = () => ok({ ok: true }); }); });
        const cola = new ColaPuntero(mandar);
        cola.poner({ fase: "entra", x: 1, y: 0.5 });
        cola.poner({ fase: "mueve", x: 0.9, y: 0.5 });
        cola.poner({ fase: "mueve", x: 0.8, y: 0.5 });
        cola.poner({ fase: "mueve", x: 0.8, y: 0.5, golpe: "clic" });
        cola.poner({ fase: "mueve", x: 0.7, y: 0.5 });
        expect(mandar).toHaveBeenCalledTimes(1);
        expect(cola.enEspera).toBe(3);
        for (let i = 0; i < 4; i++) { soltar(); await new Promise((r) => setTimeout(r, 0)); }
        expect(enviados.map((a) => [a.fase, a.x, a.golpe ?? ""])).toEqual([
            ["entra", 1, ""], ["mueve", 0.8, ""], ["mueve", 0.8, "clic"], ["mueve", 0.7, ""],
        ]);
    });

    it("si la otra neurona no acepta la entrada, para y avisa una vez", async () => {
        const alFallar = vi.fn();
        const cola = new ColaPuntero(async () => ({ ok: false, motivo: "no-autorizado" }), alFallar);
        cola.poner({ fase: "entra", x: 1, y: 0.5 });
        cola.poner({ fase: "mueve", x: 0.9, y: 0.5 });
        await new Promise((r) => setTimeout(r, 0));
        expect(alFallar).toHaveBeenCalledTimes(1);
        expect(alFallar).toHaveBeenCalledWith("no-autorizado");
        cola.poner({ fase: "mueve", x: 0.5, y: 0.5 });
        expect(cola.enEspera).toBe(0);
    });
});

describe("la orden «puntero» en el control remoto", () => {
    it("pide «controlar», cuenta en el tope rápido y valida sus argumentos", () => {
        expect(ACCIONES.puntero).toMatchObject({ nivel: "controlar", rapida: true });
        expect(ACCIONES.puntero.entrada).toBeUndefined();
        expect(validarPuntero({ fase: "entra", x: 0.123456, y: 1, color: "#00f0ff", nombre: "Mac de Alex", orilla: "izquierda" }))
            .toEqual({ fase: "entra", x: 0.1235, y: 1, color: "#00f0ff", nombre: "Mac de Alex", orilla: "izquierda" });
        expect(validarPuntero({ fase: "mueve", x: 0.5, y: 0.5, golpe: "clic", rueda: [0, -120] })).toMatchObject({ golpe: "clic", rueda: [0, -120] });
        for (const malo of [
            { fase: "mueve", x: 1.2, y: 0 }, { fase: "vuela", x: 0, y: 0 }, { fase: "mueve", x: 0, y: 0, golpe: "teclear" },
            { fase: "mueve", x: 0, y: 0, rueda: [0, 99999] }, { fase: "mueve", x: 0, y: 0, nombre: "<b>x</b>" },
            { fase: "mueve", x: 0, y: 0, color: "red" }, { fase: "mueve", x: 0, y: 0, url: "https://x" },
        ]) expect(validarPuntero(malo)).toBeNull();
    });

    it("este aparato lo recibe como evento, salvo que lo tenga apagado", () => {
        const oido = vi.fn();
        window.addEventListener(EVENTO_PUNTERO_REMOTO, oido);
        expect(recibirPuntero({ fase: "mueve", x: 0.5, y: 0.5 })).toEqual({ recibido: true });
        expect((oido.mock.calls[0][0] as CustomEvent).detail).toMatchObject({ x: 0.5 });
        editarOrillas(ID, { recibir: false });
        expect(() => recibirPuntero({ fase: "mueve", x: 0.5, y: 0.5 })).toThrow("no-acepta-cursor");
        window.removeEventListener(EVENTO_PUNTERO_REMOTO, oido);
    });
});

describe("entrega dentro de StarSeed", () => {
    it("el clic llega al elemento de debajo y el campo toma el foco", () => {
        document.body.innerHTML = `<button id="b">Ok</button><input id="i" />`;
        const b = document.getElementById("b")!;
        const i = document.getElementById("i") as HTMLInputElement;
        const clic = vi.fn();
        b.addEventListener("click", clic);
        const debajo = vi.fn<(x: number, y: number) => Element | null>(() => b);
        Object.defineProperty(document, "elementFromPoint", { configurable: true, value: debajo });
        expect(entregarGolpe(document, 10, 20, "clic")).toBe(b);
        expect(clic).toHaveBeenCalledTimes(1);
        expect((clic.mock.calls[0][0] as MouseEvent).clientX).toBe(10);
        debajo.mockReturnValue(i);
        entregarGolpe(document, 5, 5, "abajo");
        expect(document.activeElement).toBe(i);
    });

    it("la rueda desplaza lo desplazable si nadie la detiene", () => {
        document.body.innerHTML = `<div id="d" style="overflow-y:auto"><p id="p">x</p></div>`;
        const d = document.getElementById("d")!;
        Object.defineProperty(d, "scrollHeight", { value: 1000 });
        Object.defineProperty(d, "clientHeight", { value: 100 });
        const desplazar = vi.fn();
        d.scrollBy = desplazar as unknown as typeof d.scrollBy;
        Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => document.getElementById("p") });
        entregarRueda(document, 1, 1, 0, 120);
        expect(desplazar).toHaveBeenCalledWith({ left: 0, top: 120 });
    });
});
