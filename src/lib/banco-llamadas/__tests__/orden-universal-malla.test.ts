/**
 * LAB1220F · la orden universal viaja por la malla: un aparato la lanza, otro de la cuenta la verifica, la ejecuta
 * y devuelve el resultado firmado. El «cable» es un bus en memoria (JSON de ida y vuelta, como por la malla).
 */
import { describe, it, expect, beforeAll } from "vitest";
import { leerOrdenUniversal, type OrdenUniversal } from "../orden-universal";
import { crearNodoOrdenes, type NodoOrdenes } from "../orden-universal-malla";
import type { MundoMalla } from "../ordenes-malla";
import { BOARD, CUENTA, MAC, OTRA_CUENTA, crearAparatoPrueba, nonceDePrueba, ordenCruda, type AparatoPrueba } from "./ayudas-orden-universal";

const subtle = globalThis.crypto.subtle;
let board: AparatoPrueba;
let mac: AparatoPrueba;
let ajeno: AparatoPrueba;

beforeAll(async () => {
    board = await crearAparatoPrueba(CUENTA, BOARD);
    mac = await crearAparatoPrueba(CUENTA, MAC);
    ajeno = await crearAparatoPrueba(OTRA_CUENTA, BOARD);
});

function mundoContado(ms = 40) {
    const llamadas: string[] = [];
    const m: MundoMalla = {
        carrilDisponible: (v) => v === "auto" || v === "cuenta",
        enviarMensaje: async (d) => (llamadas.push(`mensaje:${d}`), { ok: true, acuse: true, via: "lan-tcp", ms }),
        enviarArchivo: async (d) => (llamadas.push(`archivo:${d}`), { ok: true, huellaOrigen: "c".repeat(64), huellaDestino: "c".repeat(64), via: "lan-tcp", kbps: 500 }),
        hacerLlamada: async () => ({ ok: false, medio: "webrtc", audio: false, video: false, reanudacionMs: 0, motivo: "sin-uso" }),
    };
    return { m, llamadas };
}

/** Dos aparatos unidos por un bus en memoria. `lanzador` firma con la clave que se le dé (para probar la otra cuenta). */
function malla(o: { firmaLanzador?: AparatoPrueba; cuentaLanzador?: string; mundo?: MundoMalla; pasosAManoHechos?: () => boolean } = {}) {
    const nodos = new Map<string, NodoOrdenes>();
    const anotado: string[] = [];
    const enviar = async (neurona: string, cuerpo: unknown) => {
        const n = nodos.get(neurona);
        if (!n) return false;
        const copia = JSON.parse(JSON.stringify(cuerpo));
        setTimeout(() => void n.recibir(copia), 0);
        return true;
    };
    const claves = () => [board.clave, mac.clave];
    const lanzador = crearNodoOrdenes({
        subtle,
        ahora: () => Date.now(),
        yo: () => BOARD,
        cuentaPropia: () => o.cuentaLanzador ?? CUENTA,
        claves,
        firmar: (o.firmaLanzador ?? board).firmar,
        enviar,
        mundo: () => mundoContado().m,
        nonce: nonceDePrueba,
    });
    const { m, llamadas } = mundoContado();
    const ejecutor = crearNodoOrdenes({
        subtle,
        ahora: () => Date.now(),
        yo: () => MAC,
        cuentaPropia: () => CUENTA,
        claves,
        firmar: mac.firmar,
        enviar,
        mundo: () => o.mundo ?? m,
        nonce: nonceDePrueba,
        pasosAManoHechos: o.pasosAManoHechos,
        anotar: (l) => anotado.push(l),
    });
    nodos.set(BOARD, lanzador);
    nodos.set(MAC, ejecutor);
    return { lanzador, ejecutor, llamadas, anotado };
}

function orden(extra: Record<string, unknown> = {}): OrdenUniversal {
    const r = leerOrdenUniversal(ordenCruda(Date.now(), extra), { ahora: Date.now() });
    if (!r.ok) throw new Error(r.motivo);
    return r.orden;
}

describe("LAB1220F · orden universal por la malla (emisor y receptor)", () => {
    it("la tableta dirige una prueba de la Mac hacia el móvil: verde, con el resultado firmado por la Mac", async () => {
        const { lanzador, llamadas, anotado } = malla();
        const r = await lanzador.lanzar(orden(), { esperaMs: 2000 });
        expect(r.veredicto).toMatchObject({ estado: "ok", verde: true });
        expect(r.resultado).toMatchObject({ ok: true, ms: 40 });
        expect(r.veredictoEjecutor?.estado).toBe("ok");
        expect(llamadas).toHaveLength(1);
        expect(anotado.some((l) => l.startsWith("orden-universal id=") && l.includes("estado=ok"))).toBe(true);
    });

    it("el que lanza vuelve a evaluar los criterios con lo medido (latencia alta → fallo aunque el ejecutor dijera otra cosa)", async () => {
        const { m } = mundoContado(1500);
        const { lanzador } = malla({ mundo: m });
        const r = await lanzador.lanzar(orden(), { esperaMs: 2000 });
        expect(r.veredicto).toMatchObject({ estado: "fallo", motivo: "criterio:latenciaMaxMs" });
    });

    it("una orden firmada por un aparato de OTRA cuenta no se ejecuta ni se contesta", async () => {
        const { lanzador, llamadas, anotado } = malla({ firmaLanzador: ajeno, cuentaLanzador: OTRA_CUENTA });
        const r = await lanzador.lanzar(orden(), { esperaMs: 300 });
        expect(r.veredicto).toMatchObject({ estado: "sin-respuesta", verde: false });
        expect(llamadas).toHaveLength(0);
        expect(anotado.some((l) => l.includes("motivo=otra-cuenta"))).toBe(true);
    });

    it("la misma orden dos veces: la segunda vuelve «rechazada · repetida» y no se ejecuta", async () => {
        const { lanzador, llamadas } = malla();
        const u = orden();
        expect((await lanzador.lanzar(u, { esperaMs: 2000 })).veredicto.estado).toBe("ok");
        const r = await lanzador.lanzar(u, { esperaMs: 2000 });
        expect(r.veredicto).toMatchObject({ estado: "rechazada", motivo: "repetida", verde: false });
        expect(llamadas).toHaveLength(1);
    });

    it("con condiciones «paso a mano» espera a la persona y no ejecuta nada", async () => {
        const { lanzador, llamadas } = malla();
        const r = await lanzador.lanzar(orden({ condiciones: ["router-apagado"] }), { esperaMs: 2000 });
        expect(r.veredicto).toMatchObject({ estado: "paso-a-mano", pasosAMano: ["router-apagado"] });
        expect(llamadas).toHaveLength(0);
        const { lanzador: l2 } = malla({ pasosAManoHechos: () => true });
        expect((await l2.lanzar(orden({ condiciones: ["router-apagado"] }), { esperaMs: 2000 })).veredicto.estado).toBe("ok");
    });

    it("un tipo sin soporte vuelve «no soportado» con su motivo", async () => {
        const { lanzador, llamadas } = malla();
        const r = await lanzador.lanzar(orden({ carga: { tipo: "video", duracionS: 5 }, criterios: {} }), { esperaMs: 2000 });
        expect(r.veredicto).toMatchObject({ estado: "no-soportado", motivo: "no-soportado-aun:carga-video" });
        expect(llamadas).toHaveLength(0);
    });

    it("una orden mal formada no sale del aparato que la lanza", async () => {
        const { lanzador } = malla();
        const r = await lanzador.lanzar({ ...orden(), caduca: new Date(Date.now() + 5 * 60 * 60_000).toISOString() }, { esperaMs: 300 });
        expect(r.veredicto).toMatchObject({ estado: "rechazada", motivo: "caducidad-larga" });
    });
});
