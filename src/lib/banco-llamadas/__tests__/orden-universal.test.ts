/**
 * LAB1220F · orden de prueba universal: validador estricto, traducción a la orden del banco y criterios.
 * Puro: sin red, sin disco, sin `vi.mock`. El transporte es un `MundoMalla` de prueba.
 */
import { describe, it, expect } from "vitest";
import {
    leerOrdenUniversal,
    aOrdenMalla,
    evaluarCriterios,
    ejecutarOrdenUniversal,
    pasosAMano,
    VIDA_MAX_MS,
    type OrdenUniversal,
} from "../orden-universal";
import { BYTES_MAX, type MundoMalla, type ResultadoMalla } from "../ordenes-malla";

const T0 = Date.parse("2026-12-21T00:00:00Z");
const MAC = "62d50afc-0000-4000-8000-000000000001";
const PHONE = "2f497ab2-0000-4000-8000-000000000004";
const BOARD = "e0b9faf2-0000-4000-8000-000000000003";
const BOX = "9a543488-0000-4000-8000-000000000002";
const H = (c: string) => c.repeat(64);

function cruda(extra: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        v: 1,
        id: "LAB-0001",
        firma: "cuenta",
        caduca: new Date(T0 + 30 * 60_000).toISOString(),
        origen: MAC,
        destino: PHONE,
        ruta: { via: "auto", capa: "privada" },
        carga: { tipo: "archivo", bytes: 1_048_576 },
        criterios: { acuse: true, huellaIgual: true, kbpsMin: 100 },
        ...extra,
    };
}

function leer(extra: Record<string, unknown> = {}): OrdenUniversal {
    const r = leerOrdenUniversal(cruda(extra), { ahora: T0 });
    if (!r.ok) throw new Error(`no debería rechazarse: ${r.motivo}`);
    return r.orden;
}

function mundo(o: Partial<{ mensaje: object; archivo: object; llamada: object; carriles: string[] }> = {}): MundoMalla {
    const carriles = new Set(o.carriles ?? ["auto", "lan-tcp", "cuenta"]);
    return {
        carrilDisponible: (v) => carriles.has(v),
        enviarMensaje: async () => ({ ok: true, acuse: true, via: "lan-tcp", ms: 40, ...o.mensaje }),
        enviarArchivo: async () => ({ ok: true, huellaOrigen: H("a"), huellaDestino: H("a"), via: "lan-tcp", kbps: 900, ...o.archivo }),
        hacerLlamada: async () => ({ ok: true, medio: "webrtc" as const, audio: true, video: false, reanudacionMs: 0, ...o.llamada }),
    };
}

describe("LAB1220F · leerOrdenUniversal (validador estricto)", () => {
    it("acepta la orden del diseño y rellena los valores por defecto", () => {
        const u = leer();
        expect(u.ruta).toEqual({ via: "auto", relevos: [], vetar: [], capa: "privada" });
        expect(u.carga).toMatchObject({ tipo: "archivo", bytes: 1_048_576, fragmentos: "auto", cifrado: "obligatorio" });
        expect(u.condiciones).toEqual([]);
    });

    const casos: Array<[string, Record<string, unknown>, string]> = [
        ["sin caducidad", { caduca: undefined }, "caduca-falta"],
        ["caducada", { caduca: new Date(T0 - 1).toISOString() }, "caducada"],
        ["caducidad de más de 2 h", { caduca: new Date(T0 + VIDA_MAX_MS + 60_000).toISOString() }, "caducidad-larga"],
        ["firma que no es de la cuenta", { firma: "nodo" }, "forma:firma"],
        ["campo desconocido", { ejecutar: "rm" }, "campo-desconocido:ejecutar"],
        ["bytes por encima del tope", { carga: { tipo: "archivo", bytes: BYTES_MAX + 1 } }, "tope:bytes"],
        ["duración por encima del tope", { carga: { tipo: "llamada", duracionS: 901 }, criterios: {} }, "tope:duracionS"],
        ["bytes en un mensaje", { carga: { tipo: "mensaje", bytes: 10 }, criterios: {} }, "campo-no-aplica:bytes"],
        ["vía desconocida", { ruta: { via: "satelite" } }, "forma:ruta.via"],
        ["vetar fuera de la lista", { ruta: { via: "auto", vetar: ["todo"] } }, "forma:ruta.vetar"],
        ["demasiados relevos", { ruta: { via: "rele", relevos: ["a", "b", "c", "d", "e"] } }, "tope:relevos"],
        ["cifrado apagado", { carga: { tipo: "archivo", cifrado: "no" } }, "forma:carga.cifrado"],
        ["huellaIgual en una llamada", { carga: { tipo: "llamada" }, criterios: { huellaIgual: true } }, "criterio-no-aplica:huellaIgual"],
        ["condición desconocida", { condiciones: ["apagar-la-luz"] }, "condicion-desconocida:apagar-la-luz"],
        ["url como destino de un archivo", { destino: "https://ejemplo.org/x" }, "forma:destino"],
        ["url sin https en internet", { carga: { tipo: "internet" }, destino: "http://ejemplo.org/", criterios: {} }, "forma:destino"],
        ["capa cuenta con un carril fijo", { ruta: { via: "lan-tcp", capa: "cuenta" } }, "ruta-contradictoria"],
    ];
    for (const [nombre, extra, motivo] of casos) {
        it(`rechaza ${nombre} con motivo «${motivo}»`, () => {
            const x = cruda(extra);
            for (const k of Object.keys(x)) if (x[k] === undefined) delete x[k];
            const r = leerOrdenUniversal(x, { ahora: T0 });
            expect(r.ok).toBe(false);
            if (!r.ok) expect(r.motivo).toBe(motivo);
        });
    }

    it("las condiciones conocidas quedan marcadas como «paso a mano» con su texto", () => {
        const u = leer({ condiciones: ["sin-internet-en:origen", "router-apagado"] });
        expect(pasosAMano(u)).toEqual([
            { id: "sin-internet-en:origen", pasoAMano: true, texto: expect.stringContaining("internet") },
            { id: "router-apagado", pasoAMano: true, texto: expect.stringContaining("router") },
        ]);
    });
});

describe("LAB1220F · aOrdenMalla (traducción a la orden del banco)", () => {
    it("archivo → prueba-archivo con vía, bytes y caducidad", () => {
        const t = aOrdenMalla(leer({ ruta: { via: "lan-tcp" } }));
        expect(t).toEqual({
            ok: true,
            orden: { v: 1, tipo: "prueba-archivo", id: "LAB-0001", origen: MAC, destino: PHONE, caduca_ms: T0 + 30 * 60_000, via: "lan-tcp", bytes: 1_048_576 },
        });
    });
    it("mensaje → prueba-mensaje; capa cuenta → vía cuenta", () => {
        const t = aOrdenMalla(leer({ carga: { tipo: "mensaje" }, criterios: { acuse: true }, ruta: { via: "auto", capa: "cuenta" } }));
        expect(t.ok && t.orden).toMatchObject({ tipo: "prueba-mensaje", via: "cuenta" });
    });
    it("llamada → prueba-llamada con duracion_ms", () => {
        const t = aOrdenMalla(leer({ carga: { tipo: "llamada", duracionS: 30 }, criterios: {} }));
        expect(t.ok && t.orden).toMatchObject({ tipo: "prueba-llamada", duracion_ms: 30_000 });
    });
    const sinSoporte: Array<[string, Record<string, unknown>, string]> = [
        ["vídeo", { carga: { tipo: "video", duracionS: 10 }, criterios: {} }, "carga-video"],
        ["control", { carga: { tipo: "control" }, criterios: {} }, "carga-control"],
        ["internet", { carga: { tipo: "internet" }, destino: "https://ejemplo.org/prueba", criterios: {} }, "carga-internet"],
        ["capa pública", { ruta: { via: "auto", capa: "publica" } }, "capa-publica"],
        ["vetar un carril concreto", { ruta: { via: "auto", vetar: ["lan-tcp"] } }, "vetar-carril"],
        ["relevo con carril fijo", { ruta: { via: "ble-gatt", relevos: [BOARD] } }, "relevo-con-carril-fijo"],
        ["relevo en la capa de la cuenta", { ruta: { via: "auto", capa: "cuenta", relevos: [BOARD] } }, "relevo-en-capa-cuenta"],
        ["fragmentos fijos", { carga: { tipo: "archivo", fragmentos: 8 } }, "fragmentos-fijos"],
    ];
    // LAB1220A ya lleva relevo y vetar al transporte: la universal los pasa a la orden del banco (un solo relevo).
    it("un relevo elegido → prueba del banco con via «rele» y ese relevo", () => {
        const t = aOrdenMalla(leer({ ruta: { via: "rele", relevos: [BOARD] } }));
        expect(t).toEqual({
            ok: true,
            orden: { v: 1, tipo: "prueba-archivo", id: "LAB-0001", origen: MAC, destino: PHONE, caduca_ms: T0 + 30 * 60_000, via: "rele", relevo: BOARD, bytes: 1_048_576 },
        });
    });
    it("relevo con via «auto» y directo vetado → via «rele», relevo y vetar ['directo']", () => {
        const t = aOrdenMalla(leer({ carga: { tipo: "mensaje" }, criterios: { acuse: true }, ruta: { via: "auto", relevos: ["E0B9FAF2"], vetar: ["directo"] } }));
        expect(t.ok && t.orden).toMatchObject({ tipo: "prueba-mensaje", via: "rele", relevo: "e0b9faf2", vetar: ["directo"] });
    });
    // LAB1220C: la cadena de relevos pasa entera a la orden del banco (el primero también como `relevo`, por compatibilidad).
    it("dos relevos (multisalto) → prueba del banco con via «rele» y la cadena entera", () => {
        const t = aOrdenMalla(leer({ ruta: { via: "rele", relevos: [BOARD, BOX.slice(0, 8).toUpperCase()], vetar: ["directo"] } }));
        expect(t).toEqual({
            ok: true,
            orden: { v: 1, tipo: "prueba-archivo", id: "LAB-0001", origen: MAC, destino: PHONE, caduca_ms: T0 + 30 * 60_000, via: "rele", relevo: BOARD, relevos: [BOARD, "9a543488"], vetar: ["directo"], bytes: 1_048_576 },
        });
        expect(aOrdenMalla(leer({ ruta: { via: "rele", relevos: [BOARD, "Maggabox"] } }))).toEqual({ ok: false, motivo: "no-traducible", detalle: "ruta.relevos" });
    });
    it("la cadena de relevos llega hasta el transporte en el plan de la orden", async () => {
        const planes: unknown[] = [];
        const m: MundoMalla = {
            ...mundo(),
            carrilDisponible: (_v, _d, plan) => {
                planes.push(plan);
                return true;
            },
            enviarMensaje: async (_d, plan) => {
                planes.push(plan);
                return { ok: true, acuse: true, via: "rele", ms: 90, relevo: BOARD };
            },
        };
        await ejecutarOrdenUniversal(leer({ carga: { tipo: "mensaje" }, criterios: { acuse: true }, ruta: { via: "rele", relevos: [BOARD, BOX] } }), m);
        expect(planes).toEqual([
            { via: "rele", relevo: BOARD, relevos: [BOARD, BOX], hasta: T0 + 30 * 60_000 },
            { via: "rele", relevo: BOARD, relevos: [BOARD, BOX], hasta: T0 + 30 * 60_000 },
        ]);
    });
    it("vetar el directo sin relevo nombrado → via «rele» (cualquier relevo de la cuenta), sin relevo", () => {
        const t = aOrdenMalla(leer({ ruta: { via: "auto", vetar: ["directo"] } }));
        expect(t.ok && t.orden).toMatchObject({ via: "rele", vetar: ["directo"] });
        expect(t.ok && "relevo" in t.orden).toBe(false);
    });
    it("un relevo nombrado por su nombre (no uuid ni 8 hex) no se traduce: el banco no lo resolvería", () => {
        expect(aOrdenMalla(leer({ ruta: { via: "rele", relevos: ["Maggaboard"] } }))).toEqual({ ok: false, motivo: "no-traducible", detalle: "ruta.relevos" });
    });
    it("la orden del banco lleva el plan hasta el transporte (relevo y vetar llegan al mundo)", async () => {
        const planes: unknown[] = [];
        const m: MundoMalla = {
            ...mundo(),
            carrilDisponible: (_v, _d, plan) => {
                planes.push(plan);
                return true;
            },
            enviarArchivo: async (_d, _b, plan) => {
                planes.push(plan);
                return { ok: true, huellaOrigen: H("a"), huellaDestino: H("a"), via: "rele", kbps: 900, relevo: BOARD };
            },
        };
        const { veredicto, resultado } = await ejecutarOrdenUniversal(leer({ ruta: { via: "rele", relevos: [BOARD], vetar: ["directo"] } }), m);
        expect(planes).toEqual([
            { via: "rele", relevo: BOARD, vetar: ["directo"], hasta: T0 + 30 * 60_000 },
            { via: "rele", relevo: BOARD, vetar: ["directo"], hasta: T0 + 30 * 60_000 },
        ]);
        expect(resultado).toMatchObject({ ok: true, relevo: BOARD });
        expect(veredicto.verde).toBe(true);
    });
    for (const [nombre, extra, detalle] of sinSoporte) {
        it(`${nombre}: «no soportado aún» con motivo, sin fingir`, () => {
            const t = aOrdenMalla(leer(extra));
            expect(t).toEqual({ ok: false, motivo: "no-soportado-aun", detalle });
        });
    }
});

describe("LAB1220F · evaluarCriterios", () => {
    const archivo = leer({ criterios: { acuse: true, huellaIgual: true, kbpsMin: 100 } });
    const okArchivo: ResultadoMalla = { ok: true, motivo: "ok", durS: 1, via: "lan-tcp", huellaOrigen: H("a"), huellaDestino: H("a"), kbps: 900 };

    it("todo medido y dentro de los criterios → ok y verde", () => {
        const v = evaluarCriterios(archivo, okArchivo);
        expect(v).toMatchObject({ estado: "ok", verde: true, motivo: "ok" });
        expect(v.criterios.map((c) => [c.nombre, c.estado])).toEqual([["acuse", "ok"], ["huellaIgual", "ok"], ["kbpsMin", "ok"]]);
    });
    it("latencia alta → fallo del criterio latenciaMaxMs", () => {
        const u = leer({ carga: { tipo: "mensaje" }, criterios: { acuse: true, latenciaMaxMs: 800 } });
        const v = evaluarCriterios(u, { ok: true, motivo: "ok", durS: 1.2, via: "ble-gatt", ms: 1200 });
        expect(v).toMatchObject({ estado: "fallo", verde: false, motivo: "criterio:latenciaMaxMs" });
        expect(v.criterios.find((c) => c.nombre === "latenciaMaxMs")).toMatchObject({ estado: "fallo", pedido: 800, medido: 1200 });
    });
    it("kbps bajo → fallo del criterio kbpsMin", () => {
        const v = evaluarCriterios(archivo, { ...okArchivo, kbps: 40 });
        expect(v).toMatchObject({ estado: "fallo", verde: false, motivo: "criterio:kbpsMin" });
    });
    it("huella distinta → fallo del criterio huellaIgual (aunque el banco ya lo diga)", () => {
        const v = evaluarCriterios(archivo, { ...okArchivo, ok: false, motivo: "huella-distinta", huellaDestino: H("b") });
        expect(v).toMatchObject({ estado: "fallo", verde: false, motivo: "huella-distinta" });
        expect(v.criterios.find((c) => c.nombre === "huellaIgual")?.estado).toBe("fallo");
    });
    it("huella del destino sin medir → «sin medir», nunca verde", () => {
        const { huellaDestino: _, ...sinHuella } = okArchivo;
        const v = evaluarCriterios(archivo, sinHuella);
        expect(v).toMatchObject({ estado: "sin-medir", verde: false, motivo: "sin-medir:acuse" });
        expect(v.criterios.find((c) => c.nombre === "huellaIgual")?.estado).toBe("sin-medir");
    });
    it("kbps sin medir en un mensaje → «sin medir»", () => {
        const u = leer({ carga: { tipo: "mensaje" }, criterios: { kbpsMin: 10 } });
        const v = evaluarCriterios(u, { ok: true, motivo: "ok", durS: 0, ms: 30 });
        expect(v).toMatchObject({ estado: "sin-medir", verde: false, motivo: "sin-medir:kbpsMin" });
    });
    it("sinDuplicados sin dato → «sin medir»; con 0 duplicados → ok; con 2 → fallo", () => {
        const u = leer({ carga: { tipo: "mensaje" }, criterios: { sinDuplicados: true } });
        const r: ResultadoMalla = { ok: true, motivo: "ok", durS: 0, ms: 30 };
        expect(evaluarCriterios(u, r).estado).toBe("sin-medir");
        expect(evaluarCriterios(u, { ...r, duplicados: 0 }).estado).toBe("ok");
        expect(evaluarCriterios(u, { ...r, duplicados: 2 })).toMatchObject({ estado: "fallo", motivo: "criterio:sinDuplicados" });
    });
    it("el fallo de la ejecución manda sobre los criterios y dice su motivo", () => {
        const v = evaluarCriterios(archivo, { ok: false, motivo: "carril-no-disponible", durS: 0, via: "ble-l2cap" });
        expect(v).toMatchObject({ estado: "fallo", verde: false, motivo: "carril-no-disponible" });
    });
});

describe("LAB1220F · ejecutarOrdenUniversal", () => {
    it("traduce, ejecuta con ejecutarOrdenMalla y evalúa", async () => {
        const r = await ejecutarOrdenUniversal(leer(), mundo());
        expect(r.veredicto).toMatchObject({ estado: "ok", verde: true });
        expect(r.resultado).toMatchObject({ ok: true, kbps: 900 });
    });
    it("tipo sin soporte: no se ejecuta nada y se dice", async () => {
        let llamado = false;
        const m = { ...mundo(), enviarArchivo: async () => ((llamado = true), { ok: true, huellaOrigen: "", huellaDestino: "", via: "", kbps: 0 }) };
        const r = await ejecutarOrdenUniversal(leer({ carga: { tipo: "video", duracionS: 5 }, criterios: {} }), m);
        expect(r.veredicto).toMatchObject({ estado: "no-soportado", verde: false, motivo: "no-soportado-aun:carga-video" });
        expect(r.resultado).toBeUndefined();
        expect(llamado).toBe(false);
    });
    it("con condiciones «paso a mano» no se ejecuta hasta que la persona diga que están hechas", async () => {
        const u = leer({ condiciones: ["sin-wifi-en:destino"] });
        const r = await ejecutarOrdenUniversal(u, mundo());
        expect(r.veredicto).toMatchObject({ estado: "paso-a-mano", verde: false, motivo: "espera-paso-a-mano", pasosAMano: ["sin-wifi-en:destino"] });
        const r2 = await ejecutarOrdenUniversal(u, mundo(), { pasosAManoHechos: () => true });
        expect(r2.veredicto.estado).toBe("ok");
    });
});
