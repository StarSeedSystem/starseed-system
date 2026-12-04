import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leerDatosLLMRouter, obtenerOrdenRutasPorSalud, rutaPenalizada, __setSaludPathForTest } from "../llm-router-salud";
import { writeFile, mkdir, rm } from "fs/promises";
import { join } from "path";

const RAIZ_TEST = join(process.cwd(), "starseed_memory_root", "salud");
const ARCHIVO_TEST = join(RAIZ_TEST, "estado.json");

const fetchOriginal = globalThis.fetch;

beforeEach(async () => {
    await rm(RAIZ_TEST, { recursive: true, force: true });
    await mkdir(RAIZ_TEST, { recursive: true });
    __setSaludPathForTest(ARCHIVO_TEST);
});

afterEach(async () => {
    await rm(RAIZ_TEST, { recursive: true, force: true });
    __setSaludPathForTest(null);
    globalThis.fetch = fetchOriginal;
});

function escribirEstado(estado: Record<string, unknown>) {
    return writeFile(ARCHIVO_TEST, JSON.stringify(estado, null, 1) + "\n", "utf-8");
}

describe("llm-router-salud", () => {
    it("devuelve estructura por defecto si no existe el archivo", async () => {
        const datos = await leerDatosLLMRouter();
        expect(datos.modelos).toEqual({});
        expect(datos.rutas).toHaveProperty("freellmapi");
        expect(datos.rutas).toHaveProperty("nim");
        expect(datos.rutas).toHaveProperty("openrouter_free");
        expect(datos.rutas).toHaveProperty("hermes");
        expect(datos.rutas).toHaveProperty("antigravity");
        expect(datos.ultimoExitoGlobal).toBeNull();
        expect(datos.generadoEn).toBeDefined();
    });

    it("lee últimos éxitos y fallos de modelos", async () => {
        await escribirEstado({
            modelos_llm: {
                ultimo_exito: { modelo: "minimax-m3.1-flash", ruta: "nim", timestamp: "2026-11-20T10:00:00Z" },
                fallos_consecutivos: { "nemotron-3.5-lightning": 2, "gpt-oss-120b": 1 },
            },
            rutas_llm: {},
        });

        const datos = await leerDatosLLMRouter();
        expect(datos.ultimoExitoGlobal).toEqual({
            modelo: "minimax-m3.1-flash",
            ruta: "nim",
            timestamp: "2026-11-20T10:00:00Z",
        });
        expect(datos.modelos["minimax-m3.1-flash"]).toEqual({
            modelo: "minimax-m3.1-flash",
            ruta: "nim",
            timestamp: "2026-11-20T10:00:00Z",
            fallosConsecutivos: 0,
        });
        expect(datos.modelos["nemotron-3.5-lightning"].fallosConsecutivos).toBe(2);
        expect(datos.modelos["gpt-oss-120b"].fallosConsecutivos).toBe(1);
    });

    it("lee estado de rutas con penalización", async () => {
        const ahora = new Date();
        const penalizadoHasta = new Date(ahora.getTime() + 45 * 60 * 1000).toISOString(); // 45 min

        await escribirEstado({
            modelos_llm: {},
            rutas_llm: {
                freellmapi: { fallos_consecutivos: 0, ultimo_exito: "2026-11-20T09:00:00Z" },
                nim: { fallos_consecutivos: 3, ultimo_fallo: "2026-11-20T09:30:00Z", penalizado_hasta: penalizadoHasta },
                openrouter_free: { fallos_consecutivos: 1 },
            },
        });

        const datos = await leerDatosLLMRouter();
        expect(datos.rutas.freellmapi.fallosConsecutivos).toBe(0);
        expect(datos.rutas.nim.fallosConsecutivos).toBe(3);
        expect(datos.rutas.nim.penalizadoHasta).toBe(penalizadoHasta);
        expect(datos.rutas.openrouter_free.fallosConsecutivos).toBe(1);
    });

    it("rutaPenalizada devuelve true si está dentro de la ventana", () => {
        const ahora = new Date("2026-11-20T10:00:00Z");
        const ruta = { fallosConsecutivos: 3, ultimoExito: null, ultimoFallo: null, penalizadoHasta: "2026-11-20T10:30:00Z" };
        expect(rutaPenalizada(ruta, ahora)).toBe(true);
    });

    it("rutaPenalizada devuelve false si ya pasó la ventana", () => {
        const ahora = new Date("2026-11-20T11:00:00Z");
        const ruta = { fallosConsecutivos: 3, ultimoExito: null, ultimoFallo: null, penalizadoHasta: "2026-11-20T10:30:00Z" };
        expect(rutaPenalizada(ruta, ahora)).toBe(false);
    });

    it("rutaPenalizada devuelve false si no hay penalización", () => {
        const ahora = new Date();
        const ruta = { fallosConsecutivos: 0, ultimoExito: null, ultimoFallo: null, penalizadoHasta: null };
        expect(rutaPenalizada(ruta, ahora)).toBe(false);
    });

    it("obtenerOrdenRutasPorSalud ordena por éxito reciente y penaliza", () => {
        const ahora = new Date("2026-11-20T10:00:00Z");
        const rutas = {
            freellmapi: { fallosConsecutivos: 0, ultimoExito: "2026-11-20T09:55:00Z", ultimoFallo: null, penalizadoHasta: null },
            nim: { fallosConsecutivos: 0, ultimoExito: "2026-11-20T09:00:00Z", ultimoFallo: null, penalizadoHasta: null },
            openrouter_free: { fallosConsecutivos: 3, ultimoExito: null, ultimoFallo: "2026-11-20T09:30:00Z", penalizadoHasta: "2026-11-20T10:30:00Z" },
            hermes: { fallosConsecutivos: 1, ultimoExito: "2026-11-20T09:30:00Z", ultimoFallo: null, penalizadoHasta: null },
            antigravity: { fallosConsecutivos: 0, ultimoExito: null, ultimoFallo: null, penalizadoHasta: null },
        };

        const orden = obtenerOrdenRutasPorSalud(rutas, ahora);
        // freellmapi éxito hace 5 min → mayor puntuación
        // nim éxito hace 60 min → menor
        // hermes 1 fallo, éxito hace 30 min
        // antigravity sin éxito
        // openrouter_free penalizada → al final
        expect(orden[0]).toBe("freellmapi");
        expect(orden[orden.length - 1]).toBe("openrouter_free");
    });
});
