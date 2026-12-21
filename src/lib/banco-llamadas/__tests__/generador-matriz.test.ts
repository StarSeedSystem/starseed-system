/**
 * LAB1220G · generador de la matriz de pruebas desde la topología real. Puro: sin red, sin disco, sin `vi.mock`.
 *
 * Topología como la real (21-12): MaggaBook (Mac), Maggabox, Maggaboard (tableta), Maggaphone.
 *   · Maggaboard alcanza a Maggaphone, a la Mac y a la Maggabox (red local).
 *   · Maggaphone llega por Bluetooth a la Mac y a la tableta.
 *   · La Mac y la Maggabox no tienen enlace directo entre sí (solo por relevo).
 */
import { describe, expect, it } from "vitest";
import {
    claveEntrada,
    generarMatriz,
    ordenParaEntrada,
    TOPES_MATRIZ_DEFECTO,
    type TopologiaPruebas,
} from "../generador-matriz";
import { aOrdenMalla, leerOrdenUniversal } from "../orden-universal";

const T0 = Date.parse("2026-12-21T03:00:00Z");
const MAC = "62d50afc-0000-4000-8000-000000000001";
const BOX = "9a543488-0000-4000-8000-000000000002";
const BOARD = "e0b9faf2-0000-4000-8000-000000000003";
const PHONE = "2f497ab2-0000-4000-8000-000000000004";
const AJENA = "aaaaaaaa-0000-4000-8000-0000000000ff";

function topologiaReal(extra: Partial<TopologiaPruebas> = {}): TopologiaPruebas {
    return {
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
            { a: PHONE, b: BOARD, carril: "ble-gatt", vivo: true },
            // Repetido en el otro sentido: no debe duplicar nada.
            { a: MAC, b: BOARD, carril: "lan-tcp", vivo: true },
            // Muerto: no cuenta.
            { a: MAC, b: BOX, carril: "lan-tcp", vivo: false },
        ],
        relevos: [],
        ...extra,
    };
}

const sinTopes = { maxOrdenes: 1000, maxBytes: 10 * 1024 * 1024 * 1024 };

describe("generarMatriz (LAB1220G)", () => {
    it("genera las parejas × carril vivo × carga, sin enlaces muertos ni duplicados", () => {
        const m = generarMatriz(topologiaReal(), { ahora: T0, historial: [], topes: sinTopes });
        const claves = m.entradas.map((e) => e.clave);
        expect(new Set(claves).size).toBe(claves.length);
        // Mac → Maggaboard por red local: mensaje y archivo con el carril fijado.
        expect(claves).toContain(claveEntrada({ origen: MAC, destino: BOARD, carril: "lan-tcp", relevo: null, carga: "mensaje" }));
        expect(claves).toContain(claveEntrada({ origen: MAC, destino: BOARD, carril: "lan-tcp", relevo: null, carga: "archivo" }));
        // Mac → Maggaphone por Bluetooth, en los dos sentidos.
        expect(claves).toContain(claveEntrada({ origen: MAC, destino: PHONE, carril: "ble-gatt", relevo: null, carga: "archivo" }));
        expect(claves).toContain(claveEntrada({ origen: PHONE, destino: MAC, carril: "ble-gatt", relevo: null, carga: "mensaje" }));
        // Mac ↔ Maggabox: el enlace está muerto, así que no hay prueba directa por lan-tcp.
        expect(m.entradas.some((e) => e.origen === MAC && e.destino === BOX && e.relevo === null && e.carril === "lan-tcp")).toBe(false);
        // Archivo de 1 MB.
        expect(m.entradas.find((e) => e.carga === "archivo")?.bytes).toBe(1_048_576);
    });

    it("propone relevos posibles: Mac → Maggabox por Maggaboard (directo vetado), y por la tabla de relevo", () => {
        const m = generarMatriz(topologiaReal(), { ahora: T0, historial: [], topes: sinTopes });
        const r = m.entradas.find((e) => e.origen === MAC && e.destino === BOX && e.relevo === BOARD && e.carga === "mensaje");
        expect(r).toBeDefined();
        expect(r!.vetarDirecto).toBe(true);
        expect(r!.carril).toBe("auto");
        // Maggaphone no tiene enlace con la Maggabox: no puede ser relevo hacia ella.
        expect(m.entradas.some((e) => e.destino === BOX && e.relevo === PHONE && !e.relevos)).toBe(false);
        // Con la tabla de relevo (Maggaphone anuncia que alcanza a la Maggabox) sí aparece.
        const conTabla = generarMatriz(topologiaReal({ relevos: [{ relevo: PHONE, destino: BOX }] }), { ahora: T0, historial: [], topes: sinTopes });
        expect(conTabla.entradas.some((e) => e.origen === MAC && e.destino === BOX && e.relevo === PHONE)).toBe(true);
    });

    it("INT1221 · ofrece cadenas de dos relevos cuando la topología las permite (solo mensaje, directo vetado, traducibles)", () => {
        const m = generarMatriz(topologiaReal(), { ahora: T0, historial: [], topes: sinTopes });
        // Mac → Maggaphone → Maggaboard → Maggabox: Maggaphone no llega a la Maggabox, pero sí a la tableta, que sí llega.
        const c = m.entradas.find((e) => e.origen === MAC && e.destino === BOX && e.relevos?.join(",") === `${PHONE},${BOARD}`);
        expect(c).toBeDefined();
        expect(c).toMatchObject({ relevo: PHONE, carril: "auto", vetarDirecto: true, carga: "mensaje" });
        expect(c!.noSoportada).toBeUndefined();
        expect(c!.clave).toBe(claveEntrada({ origen: MAC, destino: BOX, carril: "auto", relevo: PHONE, relevos: [PHONE, BOARD], carga: "mensaje" }));
        expect(c!.clave).not.toBe(claveEntrada({ origen: MAC, destino: BOX, carril: "auto", relevo: PHONE, carga: "mensaje" }));
        // Ninguna cadena pasa por el origen o el destino, ni repite relevo, ni lleva archivo.
        const cadenas = m.entradas.filter((e) => e.relevos);
        expect(cadenas.length).toBeGreaterThan(0);
        for (const e of cadenas) {
            expect(e.relevos).toHaveLength(2);
            expect(new Set([e.origen, e.destino, ...e.relevos!]).size).toBe(4);
            expect(e.carga).toBe("mensaje");
        }
        // La orden lleva la cadena entera hasta el banco.
        const l = leerOrdenUniversal(ordenParaEntrada(c!, { ahora: T0, id: "LAB-G-cadena" }), { ahora: T0 });
        expect(l.ok).toBe(true);
        const t = l.ok ? aOrdenMalla(l.orden) : null;
        expect(t?.ok && t.orden).toMatchObject({ via: "rele", relevos: [PHONE, BOARD], vetar: ["directo"] });
        // Van detrás de las de un relevo (más baratas de entender si fallan).
        const idx = (f: (e: (typeof m.entradas)[number]) => boolean) => m.entradas.findIndex(f);
        expect(idx((e) => !!e.relevos)).toBeGreaterThan(idx((e) => !!e.relevo && !e.relevos && e.carga === "mensaje"));
    });

    it("la llamada corta va sin carril fijo (el banco aún no fuerza la ruta de una llamada) y una por pareja", () => {
        const m = generarMatriz(topologiaReal(), { ahora: T0, historial: [], topes: sinTopes });
        const llamadas = m.entradas.filter((e) => e.carga === "llamada");
        expect(llamadas.length).toBeGreaterThan(0);
        expect(llamadas.every((e) => e.carril === "auto" && e.relevo === null)).toBe(true);
        expect(llamadas.filter((e) => e.origen === MAC && e.destino === PHONE)).toHaveLength(1);
        expect(llamadas[0].duracionS).toBeLessThanOrEqual(15);
    });

    it("internet solo si hay puerta, y se marca no soportado por la orden universal (sin fingir)", () => {
        const m = generarMatriz(topologiaReal(), { ahora: T0, historial: [], topes: sinTopes });
        const internet = m.entradas.filter((e) => e.carga === "internet");
        expect(internet.length).toBeGreaterThan(0);
        expect(internet.every((e) => e.destino === BOX)).toBe(true);
        expect(internet.every((e) => e.noSoportada === "no-soportado-aun:carga-internet")).toBe(true);
        const sinPuerta = topologiaReal();
        sinPuerta.neuronas = sinPuerta.neuronas.map((n) => ({ ...n, puerta: false }));
        expect(generarMatriz(sinPuerta, { ahora: T0, historial: [], topes: sinTopes }).entradas.some((e) => e.carga === "internet")).toBe(false);
    });

    it("cada orden generada es una orden universal válida y traducible al banco", () => {
        const m = generarMatriz(topologiaReal(), { ahora: T0, historial: [], topes: sinTopes });
        for (const e of m.entradas) {
            if (e.noSoportada) continue;
            const u = ordenParaEntrada(e, { ahora: T0, id: "LAB-G-0001" });
            const l = leerOrdenUniversal(u, { ahora: T0 });
            expect(l.ok, `${e.clave}: ${l.ok ? "" : l.motivo}`).toBe(true);
            if (!l.ok) continue;
            const t = aOrdenMalla(l.orden);
            expect(t.ok, `${e.clave}: ${t.ok ? "" : t.detalle}`).toBe(true);
            if (t.ok && e.relevo) {
                expect(t.orden.via).toBe("rele");
                expect(t.orden.relevo).toBe(e.relevo);
                expect(t.orden.vetar).toEqual(["directo"]);
            }
            if (t.ok && !e.relevo && e.carril !== "auto") expect(t.orden.via).toBe(e.carril);
        }
    });

    it("prioridad: lo nunca probado y lo que falló antes primero; lo que fue bien hace poco no se repite", () => {
        const base = generarMatriz(topologiaReal(), { ahora: T0, historial: [], topes: sinTopes });
        const [a, b, c] = base.entradas.filter((e) => e.carga === "mensaje");
        const m = generarMatriz(topologiaReal(), {
            ahora: T0,
            topes: sinTopes,
            historial: [
                { clave: a.clave, estado: "ok", t: T0 - 60_000 }, // ok hace un minuto: no se repite
                { clave: b.clave, estado: "fallo", t: T0 - 2 * 60 * 60_000 }, // falló: va delante
                { clave: c.clave, estado: "ok", t: T0 - 3 * 24 * 60 * 60_000 }, // ok hace tres días: al final
            ],
        });
        const claves = m.entradas.map((e) => e.clave);
        expect(claves).not.toContain(a.clave);
        expect(m.omitidas).toContainEqual({ clave: a.clave, motivo: "frecuencia" });
        expect(m.entradas[0].clave).toBe(b.clave);
        expect(m.entradas[0].porque).toBe("fallo-antes");
        expect(claves.indexOf(c.clave)).toBe(claves.length - 1);
        const nuevas = m.entradas.filter((e) => e.porque === "nunca-probada");
        expect(nuevas.length).toBeGreaterThan(0);
        expect(claves.indexOf(nuevas[0].clave)).toBeLessThan(claves.indexOf(c.clave));
    });

    it("respeta los topes de órdenes por tanda y de bytes totales, y dice qué dejó fuera", () => {
        const m = generarMatriz(topologiaReal(), { ahora: T0, historial: [], topes: { maxOrdenes: 5, maxBytes: 2 * 1_048_576 } });
        expect(m.entradas.length).toBeLessThanOrEqual(5);
        const bytes = m.entradas.reduce((s, e) => s + (e.carga === "archivo" ? e.bytes : 0), 0);
        expect(bytes).toBeLessThanOrEqual(2 * 1_048_576);
        expect(m.omitidas.some((o) => o.motivo === "tope-ordenes")).toBe(true);
        expect(m.bytesTotales).toBe(bytes);
        const soloBytes = generarMatriz(topologiaReal(), { ahora: T0, historial: [], topes: { maxOrdenes: 1000, maxBytes: 1_048_576 } });
        expect(soloBytes.entradas.filter((e) => e.carga === "archivo")).toHaveLength(1);
        expect(soloBytes.omitidas.some((o) => o.motivo === "tope-bytes")).toBe(true);
        // Los topes por defecto son modestos.
        expect(TOPES_MATRIZ_DEFECTO.maxOrdenes).toBeLessThanOrEqual(40);
    });

    it("nada con neuronas de otra cuenta ni nodos públicos: no hay registro de consentimiento del dueño y lo dice", () => {
        const t = topologiaReal();
        t.neuronas.push({ id: AJENA, nombre: "Aparato ajeno", propia: false });
        t.enlaces.push({ a: MAC, b: AJENA, carril: "lan-tcp", vivo: true }, { a: AJENA, b: BOX, carril: "lan-tcp", vivo: true });
        const m = generarMatriz(t, { ahora: T0, historial: [], topes: sinTopes });
        expect(m.entradas.some((e) => e.origen === AJENA || e.destino === AJENA || e.relevo === AJENA)).toBe(false);
        expect(m.avisos.join(" ")).toMatch(/consentimiento/);
    });

    it("una topología vacía o de una sola neurona da una matriz vacía y lo explica", () => {
        const m = generarMatriz({ neuronas: [{ id: MAC, nombre: "MaggaBook", propia: true }], enlaces: [], relevos: [] }, { ahora: T0, historial: [] });
        expect(m.entradas).toEqual([]);
        expect(m.avisos.length).toBeGreaterThan(0);
    });

    it("es determinista: la misma topología da la misma matriz", () => {
        const a = generarMatriz(topologiaReal(), { ahora: T0, historial: [] });
        const b = generarMatriz(topologiaReal(), { ahora: T0, historial: [] });
        expect(a).toEqual(b);
    });
});

describe("entradaManual (LAB1220G · la prueba elegida a mano en la sección «Pruebas»)", () => {
    it("arma la entrada con su clave y dice lo que la orden universal no puede expresar", async () => {
        const { entradaManual } = await import("../generador-matriz");
        const e = entradaManual({ origen: MAC, destino: BOX, carril: "auto", relevo: BOARD, vetarDirecto: true, carga: "archivo" }, { ahora: T0, historial: [] });
        expect(e.clave).toBe(claveEntrada({ origen: MAC, destino: BOX, carril: "auto", relevo: BOARD, carga: "archivo" }));
        expect(e.bytes).toBe(1_048_576);
        expect(e.noSoportada).toBeUndefined();
        expect(entradaManual({ origen: MAC, destino: BOX, carril: "lan-tcp", relevo: BOARD, vetarDirecto: true, carga: "mensaje" }, { ahora: T0, historial: [] }).noSoportada).toBe(
            "no-soportado-aun:relevo-con-carril-fijo",
        );
        expect(entradaManual({ origen: MAC, destino: BOX, carril: "lan-tcp", relevo: null, vetarDirecto: false, carga: "llamada" }, { ahora: T0, historial: [] }).noSoportada).toBe(
            "no-soportado-aun:llamada-con-carril-fijo",
        );
        expect(entradaManual({ origen: MAC, destino: BOX, carril: "auto", relevo: null, vetarDirecto: false, carga: "internet" }, { ahora: T0, historial: [] }).noSoportada).toBe(
            "no-soportado-aun:carga-internet",
        );
    });
});
