/**
 * DIR1128I · La prueba-control abre hacia la NEURONA y mide al final.
 *
 * Lo que la dirección encontró al empezar la ronda con la .70: el destino solo podía ser una huella de 64 hex y el
 * ejecutor se la pasaba tal cual a la pantalla (que espera el id de una neurona), y el informe usaba la instantánea de
 * la apertura (0 cuadros → «sin-cuadros» siempre). Solo piezas puras y costuras inyectadas.
 */

import { describe, it, expect } from "vitest";
import { esDestinoDePrueba, neuronaDeDestino, validarArgsPruebaControl } from "../prueba-control";
import { ejecutarPruebaControlCon, type CaminoControlPrueba } from "../ejecutores";

const HUELLA = "a".repeat(64);
const NEURONA = "e0b9faf2-b6d8-44c2-9d6c-a99f000178f7";

describe("DIR1128I · destino de la prueba", () => {
    it("acepta el id de la neurona y la huella de un aparato; rechaza lo demás", () => {
        expect(esDestinoDePrueba(NEURONA)).toBe(true);
        expect(esDestinoDePrueba(HUELLA)).toBe(true);
        expect(esDestinoDePrueba("Maggaboard")).toBe(false);
        expect(esDestinoDePrueba(NEURONA.toUpperCase())).toBe(false);
        expect(esDestinoDePrueba(null)).toBe(false);
        expect(validarArgsPruebaControl({ destino: NEURONA, duracionMs: 30_000, fuente: "auto" })?.destino).toBe(NEURONA);
        expect(validarArgsPruebaControl({ destino: "corto", duracionMs: 30_000, fuente: "auto" })).toBeNull();
    });

    it("neuronaDeDestino: un id pasa tal cual; una huella se busca entre los aparatos de la cuenta", () => {
        const neuronas = [
            { id: "11111111-1111-4111-8111-111111111111", capabilities: { aparatos: { a1: { huella: "b".repeat(64) }, a2: null } } },
            { id: NEURONA, capabilities: { aparatos: { t1: { huella: HUELLA } } } },
            { id: "22222222-2222-4222-8222-222222222222", capabilities: { aparato: { huella: "c".repeat(64) } } },
            { id: "33333333-3333-4333-8333-333333333333" },
        ];
        expect(neuronaDeDestino(NEURONA, [])).toBe(NEURONA);
        expect(neuronaDeDestino(HUELLA, neuronas)).toBe(NEURONA);
        expect(neuronaDeDestino("c".repeat(64), neuronas)).toBe("22222222-2222-4222-8222-222222222222");
        expect(neuronaDeDestino("d".repeat(64), neuronas)).toBeNull();
        expect(neuronaDeDestino(HUELLA, [])).toBeNull();
        expect(neuronaDeDestino("otra cosa", neuronas)).toBeNull();
    });
});

function camino(cambios: Partial<CaminoControlPrueba>) {
    const anotaciones: string[] = [];
    let pendiente: Promise<void> | null = null;
    const c: CaminoControlPrueba = {
        permisoEncendido: true,
        llamadaEnCurso: false,
        id: () => "id-dir1128i",
        abrir: async () => ({ ok: true, cuadros: 0, latenciaMs: 0 }),
        esperar: async () => undefined,
        cerrar: async () => undefined,
        anotar: (linea) => void anotaciones.push(linea),
        enSegundoPlano: (tarea) => {
            pendiente = tarea();
        },
        ...cambios,
    };
    return { c, anotaciones, terminar: async () => { await pendiente; } };
}

describe("DIR1128I · el informe se mide al final de la espera", () => {
    it("con cuadros al final la prueba termina ok aunque al abrir hubiera 0", async () => {
        const m = camino({ medir: () => ({ cuadros: 48, latenciaMs: 21 }) });
        const r = await ejecutarPruebaControlCon({ destino: NEURONA, duracionMs: 30_000, fuente: "auto" }, m.c);
        expect(r.estado).toBe("aceptada");
        await m.terminar();
        expect(m.anotaciones.some((l) => l.startsWith("prueba-control fin") && l.includes("resultado=ok"))).toBe(true);
    });

    it("sin cuadros al final dice «sin-cuadros» (no inventa un ok)", async () => {
        const m = camino({ abrir: async () => ({ ok: true, cuadros: 30, latenciaMs: 20 }), medir: () => ({ cuadros: 0, latenciaMs: 0 }) });
        await ejecutarPruebaControlCon({ destino: NEURONA, duracionMs: 30_000, fuente: "auto" }, m.c);
        await m.terminar();
        expect(m.anotaciones.some((l) => l.startsWith("prueba-control fin") && l.includes("resultado=fallo:sin-cuadros"))).toBe(true);
    });

    it("un destino que no se resuelve acaba en fallo con su motivo", async () => {
        const m = camino({ abrir: async () => ({ ok: false, cuadros: 0, latenciaMs: 0, motivo: "destino-desconocido" }) });
        await ejecutarPruebaControlCon({ destino: HUELLA, duracionMs: 30_000, fuente: "auto" }, m.c);
        await m.terminar();
        expect(m.anotaciones.some((l) => l.startsWith("prueba-control fin") && l.includes("resultado=fallo:destino-desconocido"))).toBe(true);
    });
});
