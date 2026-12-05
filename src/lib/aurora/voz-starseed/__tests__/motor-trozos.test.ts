import { describe, it, expect } from "vitest";
import { trocearTexto } from "@/lib/voces/trocear";
import { reproducirTrozosEnOrden, planificarSistema } from "../motor";
import { TIMBRES } from "@/lib/aurora/timbres-catalogo";

const TIMBRE = TIMBRES[0];

/** Texto de ~1500 caracteres con fronteras de frase claras. */
function texto1500(): string {
    return "Esta es una frase de prueba para medir el troceado. ".repeat(30).slice(0, 1500);
}

describe("reproducirTrozosEnOrden · nube por trozos (fetch simulado)", () => {
    it("1500 chars pide 3-4 trozos EN ORDEN y los da por buenos", async () => {
        const trozos = trocearTexto(texto1500(), 500);
        const pedidos: string[] = [];
        const pedir = async (t: string) => { pedidos.push(t); return true; };

        const r = await reproducirTrozosEnOrden(trozos, pedir);

        expect(trozos.length).toBeGreaterThanOrEqual(3);
        expect(trozos.length).toBeLessThanOrEqual(4);
        expect(pedidos).toEqual(trozos); // mismo orden, sin saltos
        expect(r).toEqual({ exitosos: trozos.length, total: trozos.length });
    });

    it("avisa al empezar UNA sola vez, con el primer trozo que suena", async () => {
        const trozos = trocearTexto(texto1500(), 500);
        let avisos = 0;
        const pedir = async () => true;

        await reproducirTrozosEnOrden(trozos, pedir, () => { avisos += 1; });

        expect(avisos).toBe(1);
    });

    it("un trozo que falla una vez se reintenta y la locución sigue", async () => {
        const trozos = ["uno", "dos", "tres"];
        const intentos: Record<string, number> = {};
        const pedir = async (t: string) => {
            intentos[t] = (intentos[t] ?? 0) + 1;
            return !(t === "dos" && intentos[t] === 1); // «dos» falla solo la 1ª vez
        };

        const r = await reproducirTrozosEnOrden(trozos, pedir);

        expect(r).toEqual({ exitosos: 3, total: 3 });
        expect(intentos["dos"]).toBe(2); // reintento único
    });

    it("si un trozo falla tras reintentar, el RESTO no suena (no calla a media frase)", async () => {
        const trozos = ["uno", "dos", "tres", "cuatro"];
        const pedidos: string[] = [];
        const pedir = async (t: string) => { pedidos.push(t); return t === "uno"; };

        const r = await reproducirTrozosEnOrden(trozos, pedir);

        expect(r).toEqual({ exitosos: 1, total: 4 });
        expect(pedidos).toEqual(["uno", "dos", "dos"]); // «dos» se pide 2 veces y se para
    });

    it("reintentar:false hace un solo intento por trozo", async () => {
        const trozos = ["uno", "dos"];
        const pedidos: string[] = [];
        const pedir = async (t: string) => { pedidos.push(t); return false; };

        const r = await reproducirTrozosEnOrden(trozos, pedir, undefined, { reintentar: false });

        expect(r).toEqual({ exitosos: 0, total: 2 });
        expect(pedidos).toEqual(["uno"]); // sin reintento, y no pasa al resto
    });

    it("un fallo por excepción cuenta como fallo y dispara el corte", async () => {
        const trozos = ["uno", "dos"];
        const pedir = async (t: string) => { if (t === "uno") throw new Error("red"); return true; };

        const r = await reproducirTrozosEnOrden(trozos, pedir);

        expect(r).toEqual({ exitosos: 0, total: 2 });
    });
});

describe("planificarSistema · voz del sistema por trozos (speechSynthesis simulado)", () => {
    it("1500 chars produce ~8 trozos EN ORDEN, cada uno ≤ 200", () => {
        const trozos = planificarSistema(texto1500(), TIMBRE);

        expect(trozos.length).toBeGreaterThanOrEqual(7);
        expect(trozos.length).toBeLessThanOrEqual(11);
        for (const t of trozos) {
            expect(t.texto.length).toBeLessThanOrEqual(200);
            expect(t.texto.length).toBeGreaterThan(0);
        }
    });

    it("conserva el orden del texto original", () => {
        const base = "Fragmento de texto para comprobar el orden. ";
        const texto = base.repeat(25).slice(0, 1500);
        const trozos = planificarSistema(texto, TIMBRE).map((t) => t.texto);

        let pos = 0;
        for (const trozo of trozos) {
            const idx = texto.indexOf(trozo, pos);
            expect(idx).toBeGreaterThanOrEqual(pos);
            pos = idx + trozo.length;
        }
    });

    it("cada trozo lleva el tono y el ritmo del timbre y el idioma español", () => {
        const trozos = planificarSistema(texto1500(), TIMBRE);

        for (const t of trozos) {
            expect(t.pitch).toBe(TIMBRE.sistema.pitch);
            expect(t.rate).toBe(TIMBRE.sistema.rate);
            expect(t.lang).toBe("es-ES");
        }
    });

    it("texto corto devuelve un único trozo", () => {
        expect(planificarSistema("Hola mundo", TIMBRE)).toHaveLength(1);
    });
});