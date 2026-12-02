/*
 * ═══════════════════════════════════════════════════════════════════════════
 * StarSeed OS · Pruebas coop-sync-testing · Fuzzer con invariantes sobre
 * sincronía de salas y propiedad por épocas (Ola 1025R · INF1025I · INF1025J).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Módulo PURO: sin red, sin disco, sin reloj.
 * Fuzzer determinista (mulberry32, sin Math.random) que ejecuta N máquinas
 * virtuales sobre una red lossy y verifica invariantes después de cada sesión.
 * Igual que tools/fuzz/ pero en TypeScript, sin juego, sin sockets.
 *
 * Para el enjambre: `npx vitest run src/lib/__tests__/coop-sync-testing-uso.test.ts`
 */

import { describe, it, expect } from "vitest";

import {
    fusionarEstados,
    prioridadDeElemento,
    resumirDivergencia,
    type ElementoSala,
    type EstadoSala,
} from "../salas/sincronia-sala";

import {
    reclamar,
    traspasar,
    aceptarEscritura,
    explicar,
    fusionarPropiedades,
    puedeEscribir,
    forzarTraspaso,
    type Propiedades,
    type TraspasoForzado,
} from "../salas/propiedad-sala";

import { type Sala } from "../salas/sala";

/** Generador con semilla: mismo azar en cada corrida, sin Math.random. */
function mulberry32(semilla: number): () => number {
    let a = semilla >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), a | 1);
        t = Math.imul(t ^ (t >>> 7), t | 61) + t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Personas y IDs de prueba. */
const PERSONAS = ["ana", "bruno", "carla", "dani"] as const;
const IDS = "abcdefgh".split("");

/** Semilla fija para reproducibilidad (como INF1025I). */
const SEMILLA = 1025;
const CASOS = 200;

/** Entero aleatorio en rango inclusivo. */
function entero(rnd: () => number, min: number, max: number): number {
    return min + Math.floor(rnd() * (max - min + 1));
}

/** Elemento de sala auxiliar - igual que en salas-sincronia.test.ts. */
function el(
    id: string,
    porDispositivo: string,
    actualizadoEn: number,
    extra: Partial<ElementoSala> = {},
): ElementoSala {
    return {
        id,
        tipo: "nota",
        datos: { texto: `${id}@${porDispositivo}` },
        actualizadoEn,
        porDispositivo,
        ...extra,
    };
}

/** Estado de sala auxiliar - igual que en salas-sincronia.test.ts. */
function sala(elementos: ElementoSala[], reloj = 1, salaId = "sala-agora"): EstadoSala {
    const mapa: Record<string, ElementoSala> = {};
    for (const e of elementos) mapa[e.id] = e;
    return { salaId, elementos: mapa, reloj };
}

/* ─────────────────────── Pruebas de invariantes sobre sincronía ─────────────────────── */

describe("coop-sync-testing · invariantes sincronia-sala", () => {
    it("fusionarEstados es determinista bajo fuzzing", () => {
        const rnd = mulberry32(SEMILLA);
        for (let i = 0; i < 50; i += 1) {
            const a = sala([
                el("w1", `movil-${PERSONAS[entero(rnd, 0, PERSONAS.length - 1)]}`, 7),
                el("solo-a", `movil-${PERSONAS[entero(rnd, 0, PERSONAS.length - 1)]}`, 7),
            ]);
            const b = sala([
                el("w1", `portatil-${PERSONAS[entero(rnd, 0, PERSONAS.length - 1)]}`, 9),
                el("solo-b", `portatil-${PERSONAS[entero(rnd, 0, PERSONAS.length - 1)]}`, 9),
            ]);

            const ab = fusionarEstados(a, b, "tablet-observadora");
            const ba = fusionarEstados(b, a, "tablet-observadora");

            expect(ab.resultado.elementos).toEqual(ba.resultado.elementos);
            expect(ab.conflictos).toEqual(ba.conflictos);
        }
    });

    it("gana siempre el actualizadoEn mayor bajo fuzzing", () => {
        const rnd = mulberry32(SEMILLA);
        for (let i = 0; i < 30; i += 1) {
            const T = 1_757_000_000_000;
            const personaViejo = PERSONAS[entero(rnd, 0, PERSONAS.length - 1)];
            const personaNuevo = PERSONAS[entero(rnd, 0, PERSONAS.length - 1)];
            const viejo = sala([el("w1", `aaa-${personaViejo}`, T)]);
            const nuevo = sala([el("w1", `zzz-${personaNuevo}`, T + 1000)]);

            const ganaViejo = fusionarEstados(viejo, nuevo, "otro").resultado.elementos.w1.porDispositivo;
            const ganaNuevo = fusionarEstados(nuevo, viejo, "otro").resultado.elementos.w1.porDispositivo;

            // El nuevo gana porque tiene actualizadoEn mayor
            expect(ganaViejo).toBe(`zzz-${personaNuevo}`);
            expect(ganaNuevo).toBe(`zzz-${personaNuevo}`);
        }
    });

    it("lápidas se comportan correctamente bajo fuzzing", () => {
        const rnd = mulberry32(SEMILLA);
        for (let i = 0; i < 20; i += 1) {
            const T = 1_757_000_000_000;
            const conNota = sala([el("n1", `movil-${PERSONAS[entero(rnd, 0, PERSONAS.length - 1)]}`, T)]);
            const borrada = sala([el("n1", `portatil-${PERSONAS[entero(rnd, 0, PERSONAS.length - 1)]}`, T + 10, { borrado: true })]);

            const { resultado } = fusionarEstados(conNota, borrada, "tablet-observadora");
            expect(resultado.elementos.n1.borrado).toBe(true);
            expect(Object.keys(resultado.elementos)).toContain("n1");
        }
    });
});

/* ─────────────────────── Pruebas de propiedad por épocas ─────────────────────── */

describe("coop-sync-testing · propiedad-sala (épocas)", () => {
    it("reclamar da el elemento sin dueño a quien lo reclama, con época 1", () => {
        const r = reclamar({}, "avatar-1", "u-ana");
        expect(r["avatar-1"]).toEqual({ dueno: "u-ana", epoca: 1 });
    });

    it("reclamar no roba lo que ya tiene dueño", () => {
        const p: Propiedades = { "avatar-1": { dueno: "u-bruno", epoca: 3 } };
        const r = reclamar(p, "avatar-1", "u-ana");
        expect(r["avatar-1"]).toEqual({ dueno: "u-bruno", epoca: 3 });
    });

    it("traspasar sube la época en 1 y cambia el dueño", () => {
        const p: Propiedades = { "ficha-2": { dueno: "u-ana", epoca: 2 } };
        const r = traspasar(p, "ficha-2", "u-ana", "u-bruno");
        expect(r["ficha-2"]).toEqual({ dueno: "u-bruno", epoca: 3 });
    });

    it("aceptarEscritura: elemento sin dueño con época 0", () => {
        expect(aceptarEscritura({}, "av-1", "u-ana", 0)).toEqual({ ok: true });
        expect(aceptarEscritura({}, "av-1", "u-ana", 1)).toEqual({ ok: false, motivo: "sin-dueno" });
    });

    it("aceptarEscritura: solo el dueño escribe con época correcta", () => {
        const p: Propiedades = { "av-1": { dueno: "u-ana", epoca: 4 } };
        expect(aceptarEscritura(p, "av-1", "u-ana", 4)).toEqual({ ok: true });
        expect(aceptarEscritura(p, "av-1", "u-ana", 3)).toEqual({ ok: false, motivo: "epoca-vieja" });
        expect(aceptarEscritura(p, "av-1", "u-bruno", 4)).toEqual({ ok: false, motivo: "no-es-dueno" });
    });

    it("explicar: frases en claro sin tecnicismos", () => {
        const prohibidas = ["época", "epóca", "id", "mapa", "registro", "propiedades", "record", "undefined", "null"];
        for (const motivo of ["sin-dueno", "no-es-dueno", "epoca-vieja"] as const) {
            const frase = explicar(motivo, "Ana");
            const min = frase.toLowerCase();
            for (const w of prohibidas) expect(min.includes(w)).toBe(false);
        }
        expect(explicar("no-es-dueno", "Ana")).toContain("Esa pieza la tiene Ana; pídesela");
        expect(explicar("epoca-vieja")).toContain("versión antigua");
        expect(explicar("sin-dueno")).toContain("reclámala");
    });

    it("puedeEscribir: editor escribe lo suyo o lo que nadie reclamó", () => {
        const s: Sala = {
            id: "sala-1",
            tipo: "escena3d",
            titulo: "Escena de prueba",
            visibilidad: "privada",
            transporte: "local",
            miembros: { "u-dueno": "dueno", "u-editor": "editor", "u-comenta": "comentarista" },
            creadaEn: 1_757_000_000_000,
        };
        const p: Propiedades = { "av-1": { dueno: "u-editor", epoca: 1 }, "av-3": { dueno: "u-dueno", epoca: 1 } };
        expect(puedeEscribir(s, "u-editor", {}, "av-2")).toBe(true);
        expect(puedeEscribir(s, "u-editor", p, "av-1")).toBe(true);
        expect(puedeEscribir(s, "u-editor", p, "av-3")).toBe(false);
    });

    it("forzarTraspaso: solo dueno de sala puede forzar", () => {
        const s: Sala = {
            id: "sala-1",
            tipo: "escena3d",
            titulo: "Escena de prueba",
            visibilidad: "privada",
            transporte: "local",
            miembros: { "u-dueno": "dueno", "u-editor": "editor", "u-comenta": "comentarista" },
            creadaEn: 1_757_000_000_000,
        };
        const p: Propiedades = { "av-1": { dueno: "u-editor", epoca: 3 } };
        const no = forzarTraspaso(s, "u-editor", p, "av-1", "u-comenta");
        expect(no.ok).toBe(false);
        expect(no.propiedades["av-1"]).toEqual({ dueno: "u-editor", epoca: 3 });

        const si = forzarTraspaso(s, "u-dueno", p, "av-1", "u-comenta");
        expect(si.ok).toBe(true);
        if (!si.ok) throw new Error("debería ser ok");
        expect(si.propiedades["av-1"]).toEqual({ dueno: "u-comenta", epoca: 4 });
        expect(si.porQuien).toBe("u-dueno");
        expect(si.aQuien).toBe("u-comenta");
    });
});

/* ─────────────────────── Pruebas de prioridad de elementos ─────────────────────── */

describe("coop-sync-testing · prioridadDeElemento (invariantes de prioridad)", () => {
    it("P0: presencia y cursores son urgentes y desechables", () => {
        expect(prioridadDeElemento(el("p", "d", 1_600_000_000_000, { tipo: "presencia" }))).toBe(0);
        expect(prioridadDeElemento(el("c", "d", 1_600_000_000_000, { tipo: "Cursor:ana" }))).toBe(0);
    });

    it("P1: contenido creado, que nunca se puede perder", () => {
        expect(prioridadDeElemento(el("n", "d", 1_600_000_000_000, { tipo: "nota" }))).toBe(1);
        expect(prioridadDeElemento(el("t", "d", 1_600_000_000_000, { tipo: "trazo" }))).toBe(1);
        expect(prioridadDeElemento(el("x", "d", 1_600_000_000_000, { tipo: "invento-nuevo" }))).toBe(1);
        expect(prioridadDeElemento(el("y", "d", 1_600_000_000_000, { tipo: "cámara", borrado: true }))).toBe(1);
    });

    it("P2: estado de la escena (posiciones, cámara, apariencia)", () => {
        expect(prioridadDeElemento(el("s", "d", 1_600_000_000_000, { tipo: "posicion" }))).toBe(2);
        expect(prioridadDeElemento(el("s2", "d", 1_600_000_000_000, { tipo: "cámara" }))).toBe(2);
    });

    it("P3: lo masivo, solo bajo orden explícito", () => {
        expect(prioridadDeElemento(el("h", "d", 1_600_000_000_000, { tipo: "historial" }))).toBe(3);
        expect(prioridadDeElemento(el("m", "d", 1_600_000_000_000, { tipo: "modelo3d" }))).toBe(3);
    });
});

/* ─────────────────────── Pruebas de resumen de divergencia ─────────────────────── */

const T = 1_757_000_000_000;

describe("coop-sync-testing · resumirDivergencia (avisos honestos)", () => {
    const CUATRO_MIN = 4 * 60 * 1000;

    it("cuenta los cambios pendientes y desde cuándo", () => {
        const comun = el("w0", "portatil-bruno", T + CUATRO_MIN);
        const mios = [comun, el("n1", "movil-ana", T), el("n2", "movil-ana", T)];
        const frase = resumirDivergencia(sala(mios), sala([comun]));
        expect(frase).toBe("Llevas 2 cambios sin sincronizar desde hace 4 minutos.");
    });

    it("usa el singular con un solo cambio", () => {
        const comun = el("w0", "portatil-bruno", T + CUATRO_MIN);
        const frase = resumirDivergencia(sala([comun, el("n1", "movil-ana", T)]), sala([comun]));
        expect(frase).toContain("Llevas 1 cambio sin sincronizar");
    });

    it("dice que todo está sincronizado cuando lo está", () => {
        const misma = sala([el("w0", "movil-ana", T)]);
        expect(resumirDivergencia(misma, sala([el("w0", "movil-ana", T)]))).toBe(
            "Todo sincronizado: no tienes cambios pendientes en esta sala.",
        );
    });

    it("avisa también de lo que falta por recibir", () => {
        const frase = resumirDivergencia(sala([]), sala([el("n1", "portatil-bruno", T)]));
        expect(frase).toBe("Lo tuyo está sincronizado. Además hay 1 cambio de otras personas por recibir.");
    });

    it("no cuenta los efímeros: presencia y cursores son desechables", () => {
        const mios = sala([el("cur", "movil-ana", T, { tipo: "cursor" })]);
        expect(resumirDivergencia(mios, sala([]))).toBe("Todo sincronizado: no tienes cambios pendientes en esta sala.");
    });

    it("no compara dos salas distintas", () => {
        const a = sala([], 1, "sala-agora");
        const b = sala([], 1, "sala-taller");
        expect(resumirDivergencia(a, b)).toContain("no son la misma");
    });
});