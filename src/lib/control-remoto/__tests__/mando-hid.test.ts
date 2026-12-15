import { describe, it, expect } from "vitest";
import {
    MODIFICADORES,
    codigoHidDeTecla,
    informeTeclado,
    informeSoltar,
    informeRaton,
    trocearMovimiento,
} from "../mando-hid";

describe("mando-hid · MODIFICADORES", () => {
    it("define los bits correctos para cada modificador", () => {
        expect(MODIFICADORES.ctrl).toBe(0x01);
        expect(MODIFICADORES.mayus).toBe(0x02);
        expect(MODIFICADORES.alt).toBe(0x04);
        expect(MODIFICADORES.meta).toBe(0x08);
    });
});

describe("mando-hid · codigoHidDeTecla", () => {
    it("mapea letras a-z a 0x04..0x1D (mayúscula igual, el modificador lo añade el llamador)", () => {
        expect(codigoHidDeTecla("a")).toBe(0x04);
        expect(codigoHidDeTecla("z")).toBe(0x1d);
        expect(codigoHidDeTecla("A")).toBe(0x04);
        expect(codigoHidDeTecla("Z")).toBe(0x1d);
        expect(codigoHidDeTecla("m")).toBe(0x10);
    });

    it("mapea dígitos 1-9 a 0x1E..0x26 y 0 a 0x27", () => {
        expect(codigoHidDeTecla("1")).toBe(0x1e);
        expect(codigoHidDeTecla("9")).toBe(0x26);
        expect(codigoHidDeTecla("0")).toBe(0x27);
    });

    it("mapea teclas especiales", () => {
        expect(codigoHidDeTecla("Enter")).toBe(0x28);
        expect(codigoHidDeTecla("Escape")).toBe(0x29);
        expect(codigoHidDeTecla("Backspace")).toBe(0x2a);
        expect(codigoHidDeTecla("Tab")).toBe(0x2b);
        expect(codigoHidDeTecla(" ")).toBe(0x2c);
    });

    it("mapea flechas", () => {
        expect(codigoHidDeTecla("ArrowRight")).toBe(0x4f);
        expect(codigoHidDeTecla("ArrowLeft")).toBe(0x50);
        expect(codigoHidDeTecla("ArrowDown")).toBe(0x51);
        expect(codigoHidDeTecla("ArrowUp")).toBe(0x52);
    });

    it("devuelve null para teclas desconocidas", () => {
        expect(codigoHidDeTecla("F1")).toBeNull();
        expect(codigoHidDeTecla("Control")).toBeNull();
        expect(codigoHidDeTecla("Shift")).toBeNull();
        expect(codigoHidDeTecla("Alt")).toBeNull();
        expect(codigoHidDeTecla("Meta")).toBeNull();
        expect(codigoHidDeTecla("")).toBeNull();
        expect(codigoHidDeTecla("¡")).toBeNull();
    });
});

describe("mando-hid · informeTeclado", () => {
    it("genera informe de 8 bytes [mods, 0, k1..k6]", () => {
        const r = informeTeclado(["a"], 0);
        expect(r).toBeInstanceOf(Uint8Array);
        expect(r.length).toBe(8);
        expect(r[0]).toBe(0);
        expect(r[1]).toBe(0);
        expect(r[2]).toBe(0x04);
        expect(r[3]).toBe(0);
        expect(r[4]).toBe(0);
        expect(r[5]).toBe(0);
        expect(r[6]).toBe(0);
        expect(r[7]).toBe(0);
    });

    it("incluye modificadores en el byte 0", () => {
        const mods = MODIFICADORES.ctrl | MODIFICADORES.mayus;
        const r = informeTeclado(["a"], mods);
        expect(r[0]).toBe(mods);
        expect(r[2]).toBe(0x04);
    });

    it("soporta hasta 6 teclas simultáneas", () => {
        const r = informeTeclado(["a", "b", "c", "d", "e", "f"], 0);
        expect(r[2]).toBe(0x04);
        expect(r[3]).toBe(0x05);
        expect(r[4]).toBe(0x06);
        expect(r[5]).toBe(0x07);
        expect(r[6]).toBe(0x08);
        expect(r[7]).toBe(0x09);
    });

    it("con 7 o más teclas pone rollover (0x01) en las seis posiciones", () => {
        const r = informeTeclado(["a", "b", "c", "d", "e", "f", "g"], 0);
        expect(r[2]).toBe(0x01);
        expect(r[3]).toBe(0x01);
        expect(r[4]).toBe(0x01);
        expect(r[5]).toBe(0x01);
        expect(r[6]).toBe(0x01);
        expect(r[7]).toBe(0x01);
    });

    it("ignora teclas desconocidas", () => {
        const r = informeTeclado(["a", "F1", "b", "Control"], 0);
        expect(r[2]).toBe(0x04);
        expect(r[3]).toBe(0x05);
        expect(r[4]).toBe(0);
        expect(r[5]).toBe(0);
    });

    it("devuelve ceros si no hay teclas válidas", () => {
        const r = informeTeclado(["F1", "Control"], 0);
        expect(r[2]).toBe(0);
        expect(r[3]).toBe(0);
    });
});

describe("mando-hid · informeSoltar", () => {
    it("devuelve 8 ceros", () => {
        const r = informeSoltar();
        expect(r).toBeInstanceOf(Uint8Array);
        expect(r.length).toBe(8);
        for (let i = 0; i < 8; i++) {
            expect(r[i]).toBe(0);
        }
    });
});

describe("mando-hid · informeRaton", () => {
    it("genera 4 bytes [botones, dx, dy, rueda]", () => {
        const r = informeRaton(0, 0, 0);
        expect(r).toBeInstanceOf(Uint8Array);
        expect(r.length).toBe(4);
    });

    it("codifica botones: bit 0 izq, 1 der, 2 central", () => {
        expect(informeRaton(0, 0, 0b001)[0]).toBe(0b001);
        expect(informeRaton(0, 0, 0b010)[0]).toBe(0b010);
        expect(informeRaton(0, 0, 0b100)[0]).toBe(0b100);
        expect(informeRaton(0, 0, 0b111)[0]).toBe(0b111);
    });

    it("recorta dx, dy y rueda a -127..127 en complemento a dos", () => {
        const r = informeRaton(-5, 3, 1);
        expect(r[0]).toBe(1);
        expect(r[1]).toBe(251);
        expect(r[2]).toBe(3);
        expect(r[3]).toBe(0);
    });

    it("recorta valores > 127 a 127", () => {
        const r = informeRaton(200, -200, 0);
        expect(r[1]).toBe(127);
        expect(r[2]).toBe(129);
    });

    it("recorta valores < -127 a -127 (129 en u8)", () => {
        const r = informeRaton(-200, 200, 0);
        expect(r[1]).toBe(129);
        expect(r[2]).toBe(127);
    });

    it("incluye rueda con mismo recorte", () => {
        const r = informeRaton(0, 0, 0, 5);
        expect(r[3]).toBe(5);
        const r2 = informeRaton(0, 0, 0, -3);
        expect(r2[3]).toBe(253);
    });
});

describe("mando-hid · trocearMovimiento", () => {
    it("parte movimientos > 127 en pasos ≤ 127", () => {
        const pasos = trocearMovimiento(300, -200);
        let sumX = 0;
        let sumY = 0;
        for (const p of pasos) {
            expect(Math.abs(p.dx)).toBeLessThanOrEqual(127);
            expect(Math.abs(p.dy)).toBeLessThanOrEqual(127);
            sumX += p.dx;
            sumY += p.dy;
        }
        expect(sumX).toBe(300);
        expect(sumY).toBe(-200);
    });

    it("movimientos pequeños se devuelven en un solo paso", () => {
        const pasos = trocearMovimiento(10, -5);
        expect(pasos.length).toBe(1);
        expect(pasos[0]).toEqual({ dx: 10, dy: -5 });
    });

    it("movimiento cero devuelve array vacío", () => {
        const pasos = trocearMovimiento(0, 0);
        expect(pasos.length).toBe(0);
    });

    it("solo dx grande se trocea", () => {
        const pasos = trocearMovimiento(300, 0);
        let sumX = 0;
        for (const p of pasos) {
            expect(Math.abs(p.dx)).toBeLessThanOrEqual(127);
            expect(p.dy).toBe(0);
            sumX += p.dx;
        }
        expect(sumX).toBe(300);
    });

    it("solo dy grande se trocea", () => {
        const pasos = trocearMovimiento(0, -250);
        let sumY = 0;
        for (const p of pasos) {
            expect(p.dx).toBe(0);
            expect(Math.abs(p.dy)).toBeLessThanOrEqual(127);
            sumY += p.dy;
        }
        expect(sumY).toBe(-250);
    });
});
