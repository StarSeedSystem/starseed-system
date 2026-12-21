/**
 * LAB1220G · ejecutor de tandas, historial por versión, calidad por enlace (para el radar), resumen de fallos para
 * MetaGenesis y la tarea programada de madrugada. Puro: el canal de la orden universal va inyectado.
 */
import { describe, expect, it } from "vitest";
import { generarMatriz, type EntradaMatriz, type TopologiaPruebas } from "../generador-matriz";
import type { Lanzamiento } from "../orden-universal-malla";
import { evaluarCriterios, type OrdenUniversal, type ResultadoUniversal } from "../orden-universal";
import {
    calidadPorEnlace,
    compararVersiones,
    debeCorrerProgramada,
    ejecutarTanda,
    resumenFallos,
    resumenPorVersion,
    ultimosResultados,
    type RegistroPrueba,
} from "../tandas-pruebas";

const T0 = Date.parse("2026-12-21T03:00:00Z");
const MAC = "62d50afc-0000-4000-8000-000000000001";
const BOX = "9a543488-0000-4000-8000-000000000002";
const BOARD = "e0b9faf2-0000-4000-8000-000000000003";
const PHONE = "2f497ab2-0000-4000-8000-000000000004";
const H = (c: string) => c.repeat(64);

const topo: TopologiaPruebas = {
    neuronas: [
        { id: MAC, nombre: "MaggaBook", propia: true },
        { id: BOX, nombre: "Maggabox", propia: true, puerta: true },
        { id: BOARD, nombre: "Maggaboard", propia: true },
        { id: PHONE, nombre: "Maggaphone", propia: true },
    ],
    enlaces: [
        { a: BOARD, b: PHONE, carril: "lan-tcp", vivo: true },
        { a: BOARD, b: MAC, carril: "lan-tcp", vivo: true },
        { a: BOARD, b: BOX, carril: "lan-tcp", vivo: true },
        { a: PHONE, b: MAC, carril: "ble-gatt", vivo: true },
    ],
    relevos: [],
};

/** Un canal de mentira: lo que «mide» cada orden lo decide la prueba; el veredicto es el de verdad. */
function canal(medir: (u: OrdenUniversal) => ResultadoUniversal | "cuelga") {
    const lanzadas: OrdenUniversal[] = [];
    const lanzar = async (u: OrdenUniversal): Promise<Lanzamiento> => {
        lanzadas.push(u);
        const r = medir(u);
        if (r === "cuelga") return new Promise(() => undefined);
        return { veredicto: evaluarCriterios(u, r), resultado: r };
    };
    return { lanzadas, lanzar };
}

const bien = (u: OrdenUniversal): ResultadoUniversal =>
    u.carga.tipo === "archivo"
        ? { ok: true, motivo: "ok", durS: 1, via: "lan-tcp", huellaOrigen: H("a"), huellaDestino: H("a"), kbps: 9000, tramos: [{ de: u.origen, a: u.destino, carril: "lan-tcp", fuente: "propio" }] }
        : u.carga.tipo === "llamada"
          ? { ok: true, motivo: "ok", durS: 10, medio: "webrtc", audio: true, video: false, reanudacionMs: 0 }
          : { ok: true, motivo: "ok", durS: 0.1, via: "ble-gatt", ms: 120 };

describe("ejecutarTanda (LAB1220G)", () => {
    it("lanza una a una por el canal inyectado, guarda el veredicto y la versión, y salta lo no soportado sin lanzarlo", async () => {
        const m = generarMatriz(topo, { ahora: T0, historial: [], topes: { maxOrdenes: 8 } });
        expect(m.entradas.some((e) => e.noSoportada)).toBe(false); // con 8, las de internet van detrás
        const conInternet = [...m.entradas.slice(0, 3), ...generarMatriz(topo, { ahora: T0, historial: [], topes: { maxOrdenes: 1000 } }).entradas.filter((e) => e.carga === "internet").slice(0, 1)];
        const c = canal(bien);
        let enVuelo = 0;
        let maxEnVuelo = 0;
        const avance: string[] = [];
        const regs = await ejecutarTanda(conInternet, {
            lanzar: async (u) => {
                enVuelo++;
                maxEnVuelo = Math.max(maxEnVuelo, enVuelo);
                const l = await c.lanzar(u);
                enVuelo--;
                return l;
            },
            ahora: () => T0,
            version: "2026.12.13",
            idOrden: (i) => `LAB-G-${i}`,
            alAvance: (a) => avance.push(`${a.hechas}/${a.total}`),
        });
        expect(maxEnVuelo).toBe(1);
        expect(c.lanzadas).toHaveLength(3); // la de internet no se lanza
        expect(regs).toHaveLength(4);
        expect(regs.slice(0, 3).every((r) => r.estado === "ok" && r.verde && r.version === "2026.12.13")).toBe(true);
        expect(regs[3]).toMatchObject({ estado: "no-soportado", verde: false, motivo: "no-soportado-aun:carga-internet" });
        expect(avance.at(-1)).toBe("4/4");
    });

    it("un resultado que no llega a tiempo queda «sin-respuesta» (tope), y no se inventa ninguna medida", async () => {
        const [e] = generarMatriz(topo, { ahora: T0, historial: [] }).entradas;
        const regs = await ejecutarTanda([e], { lanzar: canal(() => "cuelga").lanzar, ahora: () => T0, version: "v", idOrden: () => "LAB-G-1", topeMs: 20 });
        expect(regs[0]).toMatchObject({ estado: "sin-respuesta", motivo: "tiempo-agotado", verde: false });
        expect(regs[0].ms).toBeUndefined();
        expect(regs[0].kbps).toBeUndefined();
    });

    it("el veredicto se vuelve a evaluar con lo medido (no se fía solo del que lo manda)", async () => {
        const [e] = generarMatriz(topo, { ahora: T0, historial: [] }).entradas.filter((x) => x.carga === "archivo");
        const regs = await ejecutarTanda([e], {
            lanzar: async (u) => ({
                veredicto: { id: u.id, estado: "ok", verde: true, motivo: "ok", criterios: [] }, // dice verde…
                resultado: { ok: true, motivo: "ok", durS: 1, huellaOrigen: H("a"), huellaDestino: H("b"), kbps: 100 }, // …pero la huella no cuadra
            }),
            ahora: () => T0,
            version: "v",
            idOrden: () => "LAB-G-1",
        });
        expect(regs[0]).toMatchObject({ estado: "fallo", motivo: "criterio:huellaIgual", verde: false });
    });

    it("se puede parar a mitad: lo que no se lanzó no aparece como hecho", async () => {
        const es = generarMatriz(topo, { ahora: T0, historial: [] }).entradas.slice(0, 4);
        let n = 0;
        const regs = await ejecutarTanda(es, { lanzar: canal(bien).lanzar, ahora: () => T0, version: "v", idOrden: (i) => `X-${i}`, parar: () => ++n > 2 });
        expect(regs).toHaveLength(2);
    });
});

function reg(p: Partial<RegistroPrueba> & { clave: string }): RegistroPrueba {
    return { ordenId: "X", t: T0, version: "v1", origen: MAC, destino: PHONE, carril: "ble-gatt", relevo: null, carga: "mensaje", estado: "ok", verde: true, motivo: "ok", ...p };
}

describe("historial por versión", () => {
    it("ultimosResultados toma lo más reciente por clave; resumen y comparación entre versiones", () => {
        const h = [
            reg({ clave: "a", version: "v1", estado: "ok", t: T0 }),
            reg({ clave: "b", version: "v1", estado: "fallo", verde: false, motivo: "carril-no-disponible", t: T0 }),
            reg({ clave: "a", version: "v2", estado: "fallo", verde: false, motivo: "sin-acuse", t: T0 + 10 }),
            reg({ clave: "b", version: "v2", estado: "ok", t: T0 + 10 }),
            reg({ clave: "c", version: "v2", estado: "ok", t: T0 + 10 }),
        ];
        expect(ultimosResultados(h).find((u) => u.clave === "a")?.estado).toBe("fallo");
        const res = resumenPorVersion(h);
        expect(res.find((r) => r.version === "v1")).toMatchObject({ ok: 1, fallo: 1, total: 2 });
        expect(res.find((r) => r.version === "v2")).toMatchObject({ ok: 2, fallo: 1, total: 3 });
        const cmp = compararVersiones(h, "v1", "v2");
        expect(cmp.find((x) => x.clave === "a")?.cambio).toBe("empeora");
        expect(cmp.find((x) => x.clave === "b")?.cambio).toBe("mejora");
        expect(cmp.find((x) => x.clave === "c")?.cambio).toBe("nueva");
    });

    it("calidad por enlace (para el radar): solo lo medido, por pareja y carril, con la última medida", () => {
        const h = [
            reg({ clave: "a", carril: "ble-gatt", ms: 120, t: T0 }),
            reg({ clave: "b", carril: "lan-tcp", destino: BOARD, carga: "archivo", kbps: 9000, t: T0 + 5, via: "lan-tcp" }),
            reg({ clave: "c", carril: "auto", relevo: BOARD, destino: BOX, ms: 300, t: T0 + 6 }), // por relevo: no es un enlace directo
            reg({ clave: "d", carril: "ble-gatt", estado: "fallo", verde: false, motivo: "sin-acuse", t: T0 + 7 }),
        ];
        const q = calidadPorEnlace(h);
        const ble = q.find((x) => x.carril === "ble-gatt");
        expect(ble).toMatchObject({ a: [MAC, PHONE].sort()[0], b: [MAC, PHONE].sort()[1], ok: 1, fallos: 1, ultimoMs: 120 });
        expect(ble?.ultimoKbps).toBeNull();
        expect(q.find((x) => x.carril === "lan-tcp")?.ultimoKbps).toBe(9000);
        expect(q.some((x) => (x.carril as string) === "auto")).toBe(false);
    });

    it("resumen de fallos para MetaGenesis: solo fallos, ids recortados a 8 hex, sin nombres ni huellas", () => {
        const h = [
            reg({ clave: "a", estado: "ok" }),
            reg({ clave: "b", estado: "fallo", verde: false, motivo: "carril-no-disponible", relevo: BOARD }),
            reg({ clave: "c", estado: "sin-medir", verde: false, motivo: "sin-medir:acuse" }),
        ];
        const r = resumenFallos(h, { version: "v1", ahora: T0 });
        expect(r.fallos).toHaveLength(2);
        expect(r.fallos[0]).toEqual({ origen: MAC.slice(0, 8), destino: PHONE.slice(0, 8), carril: "ble-gatt", relevo: BOARD.slice(0, 8), carga: "mensaje", estado: "fallo", motivo: "carril-no-disponible" });
        const texto = JSON.stringify(r);
        expect(texto).not.toContain(MAC);
        expect(texto).not.toMatch(/[0-9a-f]{64}/);
        expect(texto.length).toBeLessThan(4000);
    });
});

describe("tarea programada de madrugada", () => {
    const base = { activada: true, horaLocal: 3, ultimaTanda: null as number | null, ahora: T0, rondaAbierta: false as boolean | null };
    it("solo corre de madrugada, activada, sin ronda abierta y una vez por noche", () => {
        expect(debeCorrerProgramada(base)).toEqual({ correr: true, motivo: "ok" });
        expect(debeCorrerProgramada({ ...base, activada: false }).motivo).toBe("apagada");
        expect(debeCorrerProgramada({ ...base, horaLocal: 14 }).motivo).toBe("fuera-de-hora");
        expect(debeCorrerProgramada({ ...base, rondaAbierta: true }).motivo).toBe("ronda-abierta");
        expect(debeCorrerProgramada({ ...base, ultimaTanda: T0 - 60 * 60_000 }).motivo).toBe("ya-corrio");
    });
    it("si no se puede saber si hay ronda abierta, no corre (y lo dice)", () => {
        expect(debeCorrerProgramada({ ...base, rondaAbierta: null })).toEqual({ correr: false, motivo: "ronda-desconocida" });
    });
});

// Para que el tipo de las entradas se use en el archivo (y no quede huérfano en la prueba).
export type _E = EntradaMatriz;
