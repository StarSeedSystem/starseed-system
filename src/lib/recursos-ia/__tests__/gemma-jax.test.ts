import { describe, expect, it } from "vitest";
import { MODELOS_GEMMA_JAX, catalogoRecursos, modeloPorId } from "../catalogo";
import { verificar } from "../compatibilidad";
import type { MedioAlmacen, Procesador } from "../tipos";

const disco: MedioAlmacen = {
    id: "n:interno", tipo: "neurona-local", etiqueta: "Disco interno", neuronaId: "n", libreGb: 200,
    via: "local", persistente: true, privado: true, disponible: true, fuente: "detectado",
};
const procesador = (p: Partial<Procesador>): Procesador => ({
    id: "n:cpu", neuronaId: "n", tipo: "cpu", nombre: "Equipo", so: "Linux", arquitectura: "x86_64",
    ramGb: 32, aceleradores: [], runtimes: [], via: "local", disponible: true, fuente: "detectado", ...p,
});
const dosB = modeloPorId("gemma-jax-2-2b")!;
const ver = (p: Partial<Procesador>) => verificar(dosB, procesador(p), disco, { tamanoConfirmadoGb: 5 });
const bloqueos = (p: Partial<Procesador>) => ver(p).motivos.filter((m) => m.bloquea).map((m) => m.clave);

describe("Gemma con JAX en Recursos de IA", () => {
    it("entra en el catálogo y pregunta el tamaño antes de reservar sitio", () => {
        for (const m of MODELOS_GEMMA_JAX) {
            expect(catalogoRecursos().map((x) => x.id)).toContain(m.id);
            expect(m.disco.gb).toBeNull();
            expect(verificar(m, procesador({}), disco).nivel).toBe("preguntar");
        }
    });

    it("corre en la CPU de Mac, Windows y Linux sin exigir memoria de vídeo", () => {
        for (const so of ["macOS 26", "Windows 11", "Linux"]) expect(bloqueos({ so }), so).toEqual([]);
    });

    it("en GPU usa CUDA o ROCm en Linux y explica cómo instalarlo", () => {
        const gpu = { tipo: "gpu" as const, aceleradores: ["cuda" as const], vramGb: 12 };
        expect(bloqueos(gpu)).toEqual([]);
        expect(ver(gpu).motivos.find((m) => m.clave === "runtime")?.arreglo).toContain('pip install "jax[cuda12]" gemma');
        expect(bloqueos({ ...gpu, vramGb: 4 })).toEqual(["vram"]);
    });

    it("descarta con su motivo la GPU de Mac, la de Windows nativo y el móvil", () => {
        const gpu = { tipo: "gpu" as const, vramGb: 16 };
        expect(bloqueos({ ...gpu, so: "macOS 26", aceleradores: ["metal"] })).toEqual(["runtime"]);
        expect(bloqueos({ ...gpu, so: "Windows 11", aceleradores: ["cuda"] })).toEqual(["runtime"]);
        expect(bloqueos({ so: "Android 15", arquitectura: "arm64" })).toEqual(["runtime"]);
    });
});
