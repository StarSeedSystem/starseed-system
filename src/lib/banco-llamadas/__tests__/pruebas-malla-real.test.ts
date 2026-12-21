// @vitest-environment jsdom
/**
 * LAB1220G · la matriz conectada al aparato, con las costuras inyectadas (sin red ni malla): historial local por
 * versión, calidad publicada para el radar, resumen de fallos para la Mac y la tarea programada apagada por defecto.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { evaluarCriterios, type OrdenUniversal } from "../orden-universal";
import { leerCalidadEnlaces } from "../calidad-enlaces-pruebas";
import {
    CLAVE_HISTORIAL,
    correrTanda,
    generarMatrizReal,
    guardarProgramada,
    leerHistorial,
    leerProgramada,
    mirarProgramada,
    rondaAbiertaBanco,
    versionApp,
    type DepsPruebasReal,
} from "../pruebas-malla-real";
import { OS_VERSION } from "@/lib/version/os-release";

const MAC = "62d50afc-0000-4000-8000-000000000001";
const PHONE = "2f497ab2-0000-4000-8000-000000000004";
const T_NOCHE = new Date(2026, 11, 21, 3, 0, 0).getTime(); // 3:00 hora local

function deps(extra: Partial<DepsPruebasReal> = {}): DepsPruebasReal & { enviados: unknown[]; lanzadas: OrdenUniversal[] } {
    const enviados: unknown[] = [];
    const lanzadas: OrdenUniversal[] = [];
    return {
        enviados,
        lanzadas,
        topologia: async () => ({
            neuronas: [
                { id: MAC, nombre: "MaggaBook", propia: true },
                { id: PHONE, nombre: "Maggaphone", propia: true },
            ],
            enlaces: [{ a: MAC, b: PHONE, carril: "ble-gatt", vivo: true }],
            relevos: [],
        }),
        yo: () => MAC,
        lanzador: async () => async (u) => {
            lanzadas.push(u);
            const r = u.carga.tipo === "mensaje" ? { ok: true, motivo: "ok", durS: 0.1, ms: 150, via: "ble-gatt" } : { ok: false, motivo: "carril-no-disponible", durS: 0 };
            return { veredicto: evaluarCriterios(u, r), resultado: r };
        },
        rondaAbierta: async () => false,
        enviarFallos: async (c) => {
            enviados.push(c);
            return true;
        },
        ahora: () => T_NOCHE,
        ...extra,
    };
}

beforeEach(() => window.localStorage.clear());

describe("pruebas de la malla en el aparato (LAB1220G)", () => {
    it("corre la tanda, la guarda con la versión, publica la calidad y manda solo los fallos", async () => {
        const d = deps();
        const m = await generarMatrizReal(d);
        expect(m.entradas.length).toBeGreaterThan(0);
        const r = await correrTanda(m.entradas, d);
        expect(r.motivo).toBe("ok");
        const h = leerHistorial();
        expect(h).toHaveLength(m.entradas.length);
        expect(h.every((x) => x.version === versionApp() && versionApp().startsWith(OS_VERSION))).toBe(true);
        expect(JSON.parse(window.localStorage.getItem(CLAVE_HISTORIAL) ?? "[]")).toHaveLength(m.entradas.length);
        expect(leerCalidadEnlaces().find((q) => q.carril === "ble-gatt")?.ultimoMs).toBe(150);
        expect(d.enviados).toHaveLength(1);
        const env = d.enviados[0] as { tipo: string; resumen: { fallos: Array<{ estado: string }> } };
        expect(env.tipo).toBe("resumen-fallos");
        expect(env.resumen.fallos.length).toBeGreaterThan(0);
        expect(env.resumen.fallos.every((f) => f.estado !== "ok")).toBe(true);
        // La segunda vez, lo que fue bien hace poco no se repite.
        const m2 = await generarMatrizReal(d);
        expect(m2.entradas.some((e) => e.carga === "mensaje" && e.carril === "ble-gatt")).toBe(false);
    });

    it("sin canal arrancado no lanza nada y lo dice", async () => {
        const d = deps({ lanzador: async () => null });
        const m = await generarMatrizReal(d);
        expect((await correrTanda(m.entradas, d)).motivo).toBe("canal-sin-arrancar");
        expect(leerHistorial()).toEqual([]);
    });

    it("la tarea programada viene apagada; activada, solo corre si se sabe que no hay ronda abierta", async () => {
        expect(leerProgramada().activada).toBe(false);
        const d = deps();
        expect(await mirarProgramada(d)).toBe("apagada");
        expect(d.lanzadas).toHaveLength(0);
        guardarProgramada({ activada: true, ultimaTanda: null });
        expect(await mirarProgramada(deps({ rondaAbierta: async () => null }))).toBe("ronda-desconocida");
        expect(await mirarProgramada(deps({ rondaAbierta: async () => true }))).toBe("ronda-abierta");
        const d2 = deps();
        expect(await mirarProgramada(d2)).toBe("ok");
        expect(d2.lanzadas.length).toBeGreaterThan(0);
        expect(await mirarProgramada(deps())).toBe("ya-corrio");
    });

    it("rondaAbiertaBanco: solo sabe en la Mac (ruta disponible); orden en el buzón o serie armada = abierta", async () => {
        const f = (j: unknown, ok = true) => (async () => ({ ok, json: async () => j })) as unknown as typeof fetch;
        expect(await rondaAbiertaBanco(f({ disponible: false }))).toBeNull();
        expect(await rondaAbiertaBanco(f({}, false))).toBeNull();
        expect(await rondaAbiertaBanco(f({ disponible: true, orden: { tipo: "prueba-mensaje" } }))).toBe(true);
        expect(await rondaAbiertaBanco(f({ disponible: true, orden: null, app: { armada: { hasta: 1 } } }))).toBe(true);
    });
});
