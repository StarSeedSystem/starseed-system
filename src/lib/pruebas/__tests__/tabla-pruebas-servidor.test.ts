import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
    aplicarEvento,
    carpetaPruebas,
    leerEventosTabla,
    leerTablaPruebas,
    parsePrueba,
    plegarEventos,
    rutaTablaPruebas,
    escribirEventoTabla,
} from "../tabla-pruebas-servidor";

const PRUEBA_BASE = {
    id: "prb-001",
    titulo: "Prueba unitaria de autenticación",
    tipo: "unitaria" as const,
    area: "autenticacion",
    plataforma: "macos",
    version: "1.0.0",
    capa: "servicios",
    estado: "pendiente" as const,
    resultado: "pendiente" as const,
    aprobacion: null,
    notas: [],
    observacionesFuturas: [],
    evidencia: [],
    registradaPor: "alex",
};

const EVENTO_REGISTRAR = {
    accion: { tipo: "registrar" as const, prueba: PRUEBA_BASE },
    t: "2026-12-18T10:00:00Z",
    quien: "alex",
    guardianMando: true,
};

const EVENTO_CAMBIAR_ESTADO = {
    accion: { tipo: "cambiar-estado" as const, id: "prb-001", estado: "en-curso" as const },
    t: "2026-12-18T10:05:00Z",
    quien: "alex",
    guardianMando: true,
};

const EVENTO_ANOTAR = {
    accion: { tipo: "anotar" as const, id: "prb-001", nota: "Iniciando ejecución" },
    t: "2026-12-18T10:10:00Z",
    quien: "alex",
    guardianMando: true,
};

const EVENTO_APROBAR = {
    accion: { tipo: "aprobar" as const, id: "prb-001" },
    t: "2026-12-18T10:15:00Z",
    quien: "alex",
    guardianMando: true,
};

describe("parsePrueba", () => {
    it("parsea una prueba válida completa", () => {
        const r = parsePrueba({ ...PRUEBA_BASE, fecha: "2026-12-18T10:00:00Z" });
        expect(r).not.toBeNull();
        expect(r?.id).toBe("prb-001");
        expect(r?.tipo).toBe("unitaria");
        expect(r?.estado).toBe("pendiente");
        expect(r?.resultado).toBe("pendiente");
        expect(r?.capa).toBe("servicios");
    });

    it("rechaza prueba sin id", () => {
        const r = parsePrueba({ ...PRUEBA_BASE, id: "", fecha: "2026-12-18T10:00:00Z" });
        expect(r).toBeNull();
    });

    it("rechaza prueba con tipo inválido", () => {
        const r = parsePrueba({ ...PRUEBA_BASE, tipo: "invalido", fecha: "2026-12-18T10:00:00Z" });
        expect(r).toBeNull();
    });

    it("rechaza prueba con estado inválido", () => {
        const r = parsePrueba({ ...PRUEBA_BASE, estado: "invalido", fecha: "2026-12-18T10:00:00Z" });
        expect(r).toBeNull();
    });

    it("rechaza prueba con resultado inválido", () => {
        const r = parsePrueba({ ...PRUEBA_BASE, resultado: "invalido", fecha: "2026-12-18T10:00:00Z" });
        expect(r).toBeNull();
    });

    it("rechaza prueba sin fecha válida", () => {
        const r = parsePrueba({ ...PRUEBA_BASE, fecha: "no-es-fecha" });
        expect(r).toBeNull();
    });

    it("recorta textos largos", () => {
        const r = parsePrueba({
            ...PRUEBA_BASE,
            titulo: "x".repeat(300),
            nota: "y".repeat(600),
            fecha: "2026-12-18T10:00:00Z",
        });
        expect(r?.titulo.length).toBeLessThanOrEqual(200);
    });

    it("filtra evidencia inválida", () => {
        const r = parsePrueba({
            ...PRUEBA_BASE,
            evidencia: [
                { tipo: "registro", url: "https://ejemplo.com/log", descripcion: "Log de prueba" },
                { tipo: "", url: "https://ejemplo.com/log2" },
                { tipo: "captura", url: "", descripcion: "Sin URL" },
            ],
            fecha: "2026-12-18T10:00:00Z",
        });
        expect(r?.evidencia).toHaveLength(1);
        expect(r?.evidencia[0].tipo).toBe("registro");
    });

    it("limita notas a 50", () => {
        const muchasNotas = Array.from({ length: 60 }, (_, i) => `nota ${i}`);
        const r = parsePrueba({ ...PRUEBA_BASE, notas: muchasNotas, fecha: "2026-12-18T10:00:00Z" });
        expect(r?.notas.length).toBeLessThanOrEqual(50);
    });
});

describe("aplicarEvento", () => {
    it("registra una prueba nueva", () => {
        const r = aplicarEvento([], EVENTO_REGISTRAR);
        expect(r).toHaveLength(1);
        expect(r[0].id).toBe("prb-001");
        expect(r[0].estado).toBe("pendiente");
    });

    it("no duplica prueba con mismo id", () => {
        const r1 = aplicarEvento([], EVENTO_REGISTRAR);
        const r2 = aplicarEvento(r1, EVENTO_REGISTRAR);
        expect(r2).toHaveLength(1);
    });

    it("cambia estado de una prueba existente", () => {
        const r1 = aplicarEvento([], EVENTO_REGISTRAR);
        const r2 = aplicarEvento(r1, EVENTO_CAMBIAR_ESTADO);
        expect(r2[0].estado).toBe("en-curso");
    });

    it("cambia resultado al cambiar estado si se proporciona", () => {
        const r1 = aplicarEvento([], EVENTO_REGISTRAR);
        const r2 = aplicarEvento(r1, {
            ...EVENTO_CAMBIAR_ESTADO,
            accion: { tipo: "cambiar-estado" as const, id: "prb-001", estado: "superada" as const, resultado: "bien" as const },
        });
        expect(r2[0].estado).toBe("superada");
        expect(r2[0].resultado).toBe("bien");
    });

    it("añade nota a prueba existente", () => {
        const r1 = aplicarEvento([], EVENTO_REGISTRAR);
        const r2 = aplicarEvento(r1, EVENTO_ANOTAR);
        expect(r2[0].notas).toContain("Iniciando ejecución");
    });

    it("limita notas a 50 al añadir", () => {
        const r1 = aplicarEvento([], EVENTO_REGISTRAR);
        let r = r1;
        for (let i = 0; i < 55; i++) {
            r = aplicarEvento(r, { ...EVENTO_ANOTAR, accion: { tipo: "anotar" as const, id: "prb-001", nota: `nota ${i}` } });
        }
        expect(r[0].notas.length).toBeLessThanOrEqual(50);
    });

    it("aprueba una prueba (cambia estado, resultado y añade aprobación)", () => {
        const r1 = aplicarEvento([], EVENTO_REGISTRAR);
        const r2 = aplicarEvento(r1, EVENTO_CAMBIAR_ESTADO);
        const r3 = aplicarEvento(r2, EVENTO_APROBAR);
        expect(r3[0].estado).toBe("superada");
        expect(r3[0].resultado).toBe("bien");
        expect(r3[0].aprobacion).not.toBeNull();
        expect(r3[0].aprobacion?.por).toBe("alex");
    });

    it("desaprueba una prueba (quita aprobación y vuelve a pendiente)", () => {
        const r1 = aplicarEvento([], EVENTO_REGISTRAR);
        const r2 = aplicarEvento(r1, EVENTO_APROBAR);
        const r3 = aplicarEvento(r2, {
            ...EVENTO_APROBAR,
            accion: { tipo: "desaprobar" as const, id: "prb-001" },
        });
        expect(r3[0].estado).toBe("pendiente");
        expect(r3[0].resultado).toBe("pendiente");
        expect(r3[0].aprobacion).toBeNull();
    });

    it("ignora eventos para id inexistente", () => {
        const r1 = aplicarEvento([], EVENTO_REGISTRAR);
        const r2 = aplicarEvento(r1, { ...EVENTO_CAMBIAR_ESTADO, accion: { tipo: "cambiar-estado" as const, id: "inexistente", estado: "en-curso" as const } });
        expect(r2[0].estado).toBe("pendiente");
    });

    it("no muta el array original", () => {
        const original = [{ ...PRUEBA_BASE, fecha: "2026-12-18T10:00:00Z" }];
        const r = aplicarEvento(original, EVENTO_CAMBIAR_ESTADO);
        expect(original[0].estado).toBe("pendiente");
        expect(r[0].estado).toBe("en-curso");
    });
});

describe("plegarEventos", () => {
    it("aplica secuencia de eventos en orden", () => {
        const eventos = [EVENTO_REGISTRAR, EVENTO_CAMBIAR_ESTADO, EVENTO_ANOTAR, EVENTO_APROBAR];
        const r = plegarEventos(eventos);
        expect(r).toHaveLength(1);
        expect(r[0].estado).toBe("superada");
        expect(r[0].notas).toContain("Iniciando ejecución");
        expect(r[0].aprobacion?.por).toBe("alex");
    });

    it("varios eventos de registrar crean múltiples pruebas", () => {
        const otraPrueba = { ...PRUEBA_BASE, id: "prb-002", titulo: "Otra prueba" };
        const eventos = [
            EVENTO_REGISTRAR,
            { ...EVENTO_REGISTRAR, accion: { tipo: "registrar" as const, prueba: otraPrueba } },
        ];
        const r = plegarEventos(eventos);
        expect(r).toHaveLength(2);
        expect(r.map((p) => p.id).sort()).toEqual(["prb-001", "prb-002"]);
    });

    it("eventos fuera de orden: el último manda para el mismo campo", () => {
        const eventos = [
            EVENTO_REGISTRAR,
            { ...EVENTO_CAMBIAR_ESTADO, accion: { tipo: "cambiar-estado" as const, id: "prb-001", estado: "en-curso" as const } },
            { ...EVENTO_CAMBIAR_ESTADO, accion: { tipo: "cambiar-estado" as const, id: "prb-001", estado: "superada" as const } },
        ];
        const r = plegarEventos(eventos);
        expect(r[0].estado).toBe("superada");
    });
});

describe("carpetaPruebas y rutaTablaPruebas", () => {
    it("usa STARSEED_PRODUCCION_DIR si está definida", () => {
        vi.stubEnv("STARSEED_PRODUCCION_DIR", "/custom/path");
        expect(carpetaPruebas()).toBe("/custom/path");
        expect(rutaTablaPruebas()).toBe("/custom/path/pruebas-tabla.jsonl");
        vi.unstubAllEnvs();
    });

    it("usa directorio por defecto si no hay variable", () => {
        vi.stubEnv("STARSEED_PRODUCCION_DIR", "");
        const esperada = path.join(os.homedir(), ".starseed", "produccion");
        expect(carpetaPruebas()).toBe(esperada);
        expect(rutaTablaPruebas()).toBe(path.join(esperada, "pruebas-tabla.jsonl"));
        vi.unstubAllEnvs();
    });
});

describe("leerEventosTabla y leerTablaPruebas (con carpeta temporal)", () => {
    const tmp: string[] = [];
    afterEach(() => {
        for (const d of tmp.splice(0)) rmSync(d, { recursive: true, force: true });
    });

    const preparar = () => {
        const base = mkdtempSync(path.join(os.tmpdir(), "tabla-pruebas-"));
        tmp.push(base);
        const produccion = path.join(base, "prod");
        mkdirSync(produccion, { recursive: true });
        vi.stubEnv("STARSEED_PRODUCCION_DIR", produccion);
        return { produccion };
    };

    it("sin archivo devuelve array vacío", async () => {
        preparar();
        const eventos = await leerEventosTabla();
        expect(eventos).toEqual([]);
        const pruebas = await leerTablaPruebas();
        expect(pruebas).toEqual([]);
        vi.unstubAllEnvs();
    });

    it("lee eventos válidos y salta líneas corruptas", async () => {
        const { produccion } = preparar();
        const archivo = path.join(produccion, "pruebas-tabla.jsonl");
        writeFileSync(archivo, [
            JSON.stringify(EVENTO_REGISTRAR),
            "{linea corrupta",
            JSON.stringify(EVENTO_CAMBIAR_ESTADO),
            "",
            JSON.stringify(EVENTO_APROBAR),
        ].join("\n") + "\n");

        const eventos = await leerEventosTabla();
        expect(eventos).toHaveLength(3);
        expect(eventos.map((e) => e.accion.tipo)).toEqual(["registrar", "cambiar-estado", "aprobar"]);

        const pruebas = await leerTablaPruebas();
        expect(pruebas).toHaveLength(1);
        expect(pruebas[0].estado).toBe("superada");
        vi.unstubAllEnvs();
    });

    it("solo lee la cola del archivo grande", async () => {
        const { produccion } = preparar();
        const archivo = path.join(produccion, "pruebas-tabla.jsonl");
        const relleno = JSON.stringify({ ...EVENTO_REGISTRAR, accion: { tipo: "registrar" as const, prueba: { ...PRUEBA_BASE, id: `prb-${String.fromCharCode(97 + Math.floor(Math.random() * 26))}001` } } }) + "\n";
        writeFileSync(archivo, relleno.repeat(5000) + JSON.stringify(EVENTO_REGISTRAR) + "\n" + JSON.stringify(EVENTO_APROBAR) + "\n");

        const pruebas = await leerTablaPruebas();
        const prb001 = pruebas.find((p) => p.id === "prb-001");
        expect(prb001).toBeDefined();
        expect(prb001?.estado).toBe("superada");
        vi.unstubAllEnvs();
    });
});

describe("escribirEventoTabla (con carpeta temporal)", () => {
    const tmp: string[] = [];
    afterEach(() => {
        for (const d of tmp.splice(0)) rmSync(d, { recursive: true, force: true });
    });

    const preparar = () => {
        const base = mkdtempSync(path.join(os.tmpdir(), "tabla-pruebas-"));
        tmp.push(base);
        const produccion = path.join(base, "prod");
        mkdirSync(produccion, { recursive: true });
        vi.stubEnv("STARSEED_PRODUCCION_DIR", produccion);
        return { produccion };
    };

    it("escribe evento y crea carpeta si no existe", async () => {
        const { produccion } = preparar();
        await escribirEventoTabla(EVENTO_REGISTRAR);
        const archivo = path.join(produccion, "pruebas-tabla.jsonl");
        const contenido = await import("node:fs/promises").then((m) => m.readFile(archivo, "utf-8"));
        expect(contenido).toContain("registrar");
        vi.unstubAllEnvs();
    });

    it("escribe varios eventos en líneas separadas", async () => {
        const { produccion } = preparar();
        await escribirEventoTabla(EVENTO_REGISTRAR);
        await escribirEventoTabla(EVENTO_CAMBIAR_ESTADO);
        const archivo = path.join(produccion, "pruebas-tabla.jsonl");
        const lineas = (await import("node:fs/promises").then((m) => m.readFile(archivo, "utf-8"))).trim().split("\n");
        expect(lineas).toHaveLength(2);
        expect(JSON.parse(lineas[0]).accion.tipo).toBe("registrar");
        expect(JSON.parse(lineas[1]).accion.tipo).toBe("cambiar-estado");
        vi.unstubAllEnvs();
    });
});