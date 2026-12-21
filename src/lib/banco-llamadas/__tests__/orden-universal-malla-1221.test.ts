/**
 * LAB1221 · revisión adversarial (8) del nodo de órdenes universales: la espera se limpia al llegar el resultado, un
 * `enviar` que lanza no deja nada esperando, el resultado firmado se valida campo a campo y las respuestas «rechazada»
 * tienen tope (un sobre repetido mil veces no hace de este aparato un altavoz).
 */
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { leerOrdenUniversal, type OrdenUniversal } from "../orden-universal";
import { crearNodoOrdenes, type NodoOrdenes } from "../orden-universal-malla";
import { firmarOrdenUniversal, firmarResultadoUniversal, verificarResultadoUniversal } from "../orden-universal-firma";
import type { MundoMalla } from "../ordenes-malla";
import { BOARD, CUENTA, MAC, crearAparatoPrueba, nonceDePrueba, ordenCruda, type AparatoPrueba } from "./ayudas-orden-universal";

const subtle = globalThis.crypto.subtle;
let board: AparatoPrueba;
let mac: AparatoPrueba;

beforeAll(async () => {
    board = await crearAparatoPrueba(CUENTA, BOARD);
    mac = await crearAparatoPrueba(CUENTA, MAC);
});

afterEach(() => {
    vi.useRealTimers();
});

const mundo: MundoMalla = {
    carrilDisponible: () => true,
    enviarMensaje: async () => ({ ok: true, acuse: true, via: "lan-tcp", ms: 40 }),
    enviarArchivo: async () => ({ ok: false, huellaOrigen: "", huellaDestino: "", via: "lan-tcp", kbps: 0 }),
    hacerLlamada: async () => ({ ok: false, medio: "webrtc", audio: false, video: false, reanudacionMs: 0 }),
};

function orden(): OrdenUniversal {
    const r = leerOrdenUniversal(ordenCruda(Date.now()), { ahora: Date.now() });
    if (!r.ok) throw new Error(r.motivo);
    return r.orden;
}

function nodo(yo: string, a: AparatoPrueba, enviar: (n: string, c: unknown) => Promise<boolean>): NodoOrdenes {
    return crearNodoOrdenes({ subtle, ahora: () => Date.now(), yo: () => yo, cuentaPropia: () => CUENTA, claves: () => [board.clave, mac.clave], firmar: a.firmar, enviar, mundo: () => mundo, nonce: nonceDePrueba });
}

describe("LAB1221 · lanzar y contestar sin cabos sueltos", () => {
    it("al llegar el resultado se limpia el temporizador de espera", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        const nodos = new Map<string, NodoOrdenes>();
        const enviar = async (n: string, c: unknown) => {
            await nodos.get(n)?.recibir(JSON.parse(JSON.stringify(c)));
            return nodos.has(n);
        };
        nodos.set(BOARD, nodo(BOARD, board, enviar));
        nodos.set(MAC, nodo(MAC, mac, enviar));
        const l = await nodos.get(BOARD)!.lanzar(orden(), { esperaMs: 3_600_000 });
        expect(l.veredicto.estado).toBe("ok");
        expect(vi.getTimerCount()).toBe(0);
    });

    it("un `enviar` que lanza (aunque sea síncrono) no deja la orden esperando ni el temporizador vivo", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        const n = nodo(BOARD, board, (() => {
            throw new Error("roto");
        }) as unknown as (n: string, c: unknown) => Promise<boolean>);
        const l = await n.lanzar(orden(), { esperaMs: 3_600_000 });
        expect(l.veredicto).toMatchObject({ estado: "sin-respuesta", motivo: "sin-enlace" });
        expect(vi.getTimerCount()).toBe(0);
    });

    it("el resultado firmado con campos de tipo equivocado no vale («forma»)", async () => {
        const u = orden();
        const nonce = nonceDePrueba();
        const veredicto = { id: u.id, estado: "ok" as const, verde: true, motivo: "ok", criterios: [] };
        const deps = { subtle, ahora: () => Date.now(), yo: () => BOARD, cuentaPropia: () => CUENTA, claves: () => [board.clave, mac.clave] };
        const esperado = { ordenId: u.id, nonceOrden: nonce, ejecutor: MAC };
        const firmar = (resultado: unknown) => firmarResultadoUniversal(mac.firmar, CUENTA, { para: BOARD, ordenId: u.id, nonceOrden: nonce, veredicto, resultado: resultado as never }, Date.now(), nonceDePrueba());
        expect(await verificarResultadoUniversal(await firmar({ ok: true, motivo: "ok", durS: 0.04, ms: 40 }), deps, esperado)).toMatchObject({ ok: true });
        expect(await verificarResultadoUniversal(await firmar({ ok: true, motivo: 7, durS: 0.04 }), deps, esperado)).toMatchObject({ ok: false, motivo: "forma" });
        expect(await verificarResultadoUniversal(await firmar({ ok: true, motivo: "ok", durS: 0.04, ms: "40" }), deps, esperado)).toMatchObject({ ok: false, motivo: "forma" });
        expect(await verificarResultadoUniversal(await firmar({ ok: true, motivo: "ok", durS: "x" }), deps, esperado)).toMatchObject({ ok: false, motivo: "forma" });
        expect(await verificarResultadoUniversal(await firmar({ ok: true, motivo: "ok", durS: 1, via: 3 }), deps, esperado)).toMatchObject({ ok: false, motivo: "forma" });
    });

    it("las respuestas «rechazada» tienen tope por clave: un sobre repetido 20 veces no se contesta 20 veces", async () => {
        const salidas: unknown[] = [];
        const ejecutor = nodo(MAC, mac, async (_n, c) => (salidas.push(c), true));
        const sobre = await firmarOrdenUniversal(board.firmar, CUENTA, orden(), Date.now(), nonceDePrueba());
        for (let i = 0; i < 21; i++) await ejecutor.recibir({ t: "ou.orden", sobre });
        expect(salidas.length).toBeGreaterThanOrEqual(2); // el resultado de la primera y al menos un «rechazada»
        expect(salidas.length).toBeLessThanOrEqual(1 + 6);
    });
});
