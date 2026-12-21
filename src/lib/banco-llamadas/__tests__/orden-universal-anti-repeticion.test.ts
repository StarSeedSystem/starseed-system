/**
 * LAB1221 · revisión adversarial (2): la anti-repetición sobrevive a un reinicio. Los ids vistos (con su caducidad) y el
 * último `seq` aceptado de cada clave emisora se guardan en un almacén; un verificador NUEVO con el mismo almacén rechaza
 * el sobre ya visto y cualquier `seq` que no sea estrictamente mayor. Claves ECDSA P-256 reales (WebCrypto).
 */
import { describe, it, expect, beforeAll } from "vitest";
import { leerOrdenUniversal, type OrdenUniversal } from "../orden-universal";
import {
    almacenLocalAntiRepeticion,
    firmarOrdenUniversal,
    VerificadorOrdenUniversal,
    type AlmacenAntiRepeticion,
    type EstadoAntiRepeticion,
} from "../orden-universal-firma";
import { crearNodoOrdenes } from "../orden-universal-malla";
import type { MundoMalla } from "../ordenes-malla";
import { BOARD, CUENTA, MAC, crearAparatoPrueba, nonceDePrueba, ordenCruda, type AparatoPrueba } from "./ayudas-orden-universal";

const T0 = Date.parse("2026-12-21T00:00:00Z");
const subtle = globalThis.crypto.subtle;
let board: AparatoPrueba;

beforeAll(async () => {
    board = await crearAparatoPrueba(CUENTA, BOARD);
});

function orden(extra: Record<string, unknown> = {}): OrdenUniversal {
    const r = leerOrdenUniversal(ordenCruda(T0, extra), { ahora: T0 });
    if (!r.ok) throw new Error(r.motivo);
    return r.orden;
}

function almacenEnMemoria(): AlmacenAntiRepeticion & { estado: EstadoAntiRepeticion | null } {
    const a = {
        estado: null as EstadoAntiRepeticion | null,
        leer: () => (a.estado ? JSON.parse(JSON.stringify(a.estado)) : null),
        guardar: (e: EstadoAntiRepeticion) => {
            a.estado = JSON.parse(JSON.stringify(e));
        },
    };
    return a;
}

const verificador = (almacen?: AlmacenAntiRepeticion, ahora = () => T0) =>
    new VerificadorOrdenUniversal({ subtle, ahora, yo: () => MAC, cuentaPropia: () => CUENTA, claves: () => [board.clave] }, { porMinuto: 10, porHora: 60, memoria: 1024 }, almacen);

describe("LAB1221 · anti-repetición persistente", () => {
    it("tras un reinicio (verificador nuevo, mismo almacén) el sobre capturado sigue siendo «repetida»", async () => {
        const almacen = almacenEnMemoria();
        const sobre = await firmarOrdenUniversal(board.firmar, CUENTA, orden(), T0, nonceDePrueba());
        expect((await verificador(almacen).verificar(sobre)).ok).toBe(true);
        expect(await verificador(almacen).verificar(sobre)).toMatchObject({ ok: false, motivo: "repetida" });
    });

    it("un `seq` menor (o igual) que el último aceptado de esa clave → «repetida», aunque el id sea nuevo; también tras reiniciar", async () => {
        const almacen = almacenEnMemoria();
        const viejo = await firmarOrdenUniversal(board.firmar, CUENTA, orden(), T0, nonceDePrueba());
        const nuevo = await firmarOrdenUniversal(board.firmar, CUENTA, orden(), T0, nonceDePrueba());
        expect((await verificador(almacen).verificar(nuevo)).ok).toBe(true);
        expect(await verificador(almacen).verificar(viejo)).toMatchObject({ ok: false, motivo: "repetida" });
        const v = verificador();
        expect((await v.verificar(nuevo)).ok).toBe(true);
        expect(await v.verificar(viejo)).toMatchObject({ ok: false, motivo: "repetida" });
    });

    it("lo caducado se olvida del almacén al cargar (no crece sin fin)", async () => {
        const almacen = almacenEnMemoria();
        const u = orden({ caduca: new Date(T0 + 60_000).toISOString() });
        expect((await verificador(almacen).verificar(await firmarOrdenUniversal(board.firmar, CUENTA, u, T0, nonceDePrueba()))).ok).toBe(true);
        expect(almacen.estado?.vistas.map(([id]) => id)).toEqual([u.id]);
        verificador(almacen, () => T0 + 120_000);
        expect(almacen.estado?.vistas).toEqual([]);
        expect(almacen.estado?.seq.length).toBe(1); // el `seq` se recuerda: es lo que frena un sobre viejo con otro id
    });

    it("almacén local: guarda en el almacenamiento dado, con tope, y tolera datos rotos", () => {
        const datos = new Map<string, string>();
        const ls = { getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => void datos.set(k, v) };
        const a = almacenLocalAntiRepeticion(ls, 3);
        expect(a.leer()).toBeNull();
        a.guardar({ vistas: [["a", 1], ["b", 2], ["c", 3], ["d", 4]], seq: [["h", 5]] });
        expect(a.leer()).toEqual({ vistas: [["b", 2], ["c", 3], ["d", 4]], seq: [["h", 5]] });
        datos.set([...datos.keys()][0], "{roto");
        expect(a.leer()).toBeNull();
        datos.set([...datos.keys()][0], JSON.stringify({ vistas: [["x", "no-numero"], ["y", 9]], seq: [["h", 2], [3, 4]] }));
        expect(a.leer()).toEqual({ vistas: [["y", 9]], seq: [["h", 2]] });
    });

    it("el nodo de la malla usa el almacén: tras reiniciar el aparato, el sobre capturado no se ejecuta otra vez", async () => {
        const almacen = almacenEnMemoria();
        let ejecutadas = 0;
        const mundo: MundoMalla = {
            carrilDisponible: () => true,
            enviarMensaje: async () => (ejecutadas++, { ok: true, acuse: true, via: "lan-tcp", ms: 40 }),
            enviarArchivo: async () => ({ ok: false, huellaOrigen: "", huellaDestino: "", via: "lan-tcp", kbps: 0, motivo: "sin-uso" }),
            hacerLlamada: async () => ({ ok: false, medio: "webrtc", audio: false, video: false, reanudacionMs: 0, motivo: "sin-uso" }),
        } as MundoMalla;
        const anotado: string[] = [];
        const nodo = () =>
            crearNodoOrdenes({
                subtle,
                ahora: () => Date.now(),
                yo: () => MAC,
                cuentaPropia: () => CUENTA,
                claves: () => [board.clave],
                firmar: board.firmar,
                enviar: async () => true,
                mundo: () => mundo,
                nonce: nonceDePrueba,
                anotar: (l) => anotado.push(l),
                almacen,
            });
        const r = leerOrdenUniversal(ordenCruda(Date.now()), { ahora: Date.now() });
        if (!r.ok) throw new Error(r.motivo);
        const sobre = await firmarOrdenUniversal(board.firmar, CUENTA, r.orden, Date.now(), nonceDePrueba());
        await nodo().recibir({ t: "ou.orden", sobre });
        await nodo().recibir({ t: "ou.orden", sobre });
        expect(ejecutadas).toBe(1);
        expect(anotado.some((l) => l.includes("motivo=repetida"))).toBe(true);
    });
});
