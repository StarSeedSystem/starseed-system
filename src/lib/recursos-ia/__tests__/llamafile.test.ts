/** llamafile en «Recursos de IA» y en el Taller: catálogo, modo por aparato y alternativa si no corre. */
import { describe, expect, it } from "vitest";
import { catalogoDeclarado, faltanRequisitos, recomendarPara } from "@/lib/agentes/taller";
import { MODELOS_LLAMAFILE, catalogoRecursos, modeloPorId } from "../catalogo";
import { modoLlamafile, verificar } from "../compatibilidad";
import { modeloDeNombre, modelosInstaladosDe } from "../deteccion";
import { SERVIDORES_IA } from "../deteccion-servidor";
import type { DeteccionMaquina } from "../deteccion-tipos";
import type { MedioAlmacen, Procesador } from "../tipos";

const cpu = (so: string, extra: Partial<Procesador> = {}): Procesador => ({
    id: "n1:cpu", neuronaId: "n1", tipo: "cpu", nombre: `Equipo ${so}`, so, arquitectura: "x86_64", nucleos: 8,
    ramGb: 16, aceleradores: ["avx2"], runtimes: [], via: "local", disponible: true, fuente: "detectado", ...extra,
});
const disco: MedioAlmacen = {
    id: "n1:interno", tipo: "neurona-local", etiqueta: "Disco interno", neuronaId: "n1", totalGb: 500, libreGb: 200,
    tipoDisco: "nvme", conexion: "interna", via: "local", persistente: true, privado: true, disponible: true, fuente: "detectado",
};
const MAC = cpu("macOS 26.3", { arquitectura: "arm64", aceleradores: ["neon"] });
const WIN = cpu("Windows 11");
const LINUX = cpu("Ubuntu 24.04");
const [chico, , grande, oido] = MODELOS_LLAMAFILE;

describe("llamafile en el catálogo", () => {
    it("todos entran, con tamaño a la vista y sin darlo por medido", () => {
        for (const m of MODELOS_LLAMAFILE) {
            expect(modeloPorId(m.id, catalogoRecursos()), m.id).toBe(m);
            expect(m.disco.gb).toBeGreaterThan(0);
            expect(m.disco.verificado).toBe(false);
        }
        expect(oido.capacidades).toEqual(["voz-asr"]);
    });

    it("el texto va al puerto que la detección sondea; la voz no promete un servidor que no se publica", () => {
        const sondeados = SERVIDORES_IA.map((s) => s.base as string);
        for (const m of MODELOS_LLAMAFILE.filter((x) => x.formato === "llamafile")) expect(sondeados).toContain(m.servidor?.url);
        expect(oido.servidor).toBeUndefined();
        const taller = catalogoDeclarado().find((x) => x.id === "os:whisperfile");
        expect(taller?.descripcion).not.toContain("http://");
        // Su idioma por defecto es el inglés: las dos fichas dan la orden con el español puesto.
        for (const texto of [taller?.descripcion, oido.notas]) expect(texto).toContain("-l es");
    });
});

describe("un llamafile ya en marcha", () => {
    it("se reconoce como instalado: no se vuelve a pedir su descarga", () => {
        for (const m of MODELOS_LLAMAFILE.filter((x) => x.formato === "llamafile")) {
            const gguf = m.upstream!.split("/").pop()!.replace(/\.llamafile$/, ".gguf");
            expect(modeloDeNombre(gguf), gguf).toBe(m.id);
        }
        const maquina = { runtimes: ["llama-cpp"], servidoresIA: [{ id: "llama-cpp", ok: true, modelos: ["Qwen3.5-0.8B-Q8_0.gguf"] }] } as unknown as DeteccionMaquina;
        expect(modelosInstaladosDe("n1", maquina).map((x) => x.modeloId)).toEqual(["llamafile-qwen3.5-0.8b"]);
    });

    it("el mismo modelo en otra versión sigue siendo el de siempre", () => {
        for (const n of ["qwen3.5:4b", "Qwen3.5-4B-UD-Q4_K_XL.gguf"]) expect(modeloDeNombre(n)).toBe("qwen3.5-4b-q4");
    });
});

describe("modo según el aparato", () => {
    it("un solo archivo en Mac, Linux y Windows si baja de 4 GB", () => {
        for (const p of [MAC, LINUX, WIN]) {
            expect(modoLlamafile(chico, p)).toBe("archivo-unico");
            const c = verificar(chico, p, disco);
            expect(c.motivos.filter((x) => x.bloquea)).toEqual([]);
            expect(c.motivos.find((x) => x.clave === "modo")?.texto).toContain("1,6 GB");
            expect(c.motivos.some((x) => x.texto.includes("Hay que instalar"))).toBe(false);
        }
    });

    it("en un Mac con chip de Apple avisa de las herramientas de Xcode; en los demás, no", () => {
        const modo = (p: Procesador) => verificar(chico, p, disco).motivos.find((x) => x.clave === "modo");
        expect(modo(MAC)?.arreglo).toContain("xcode-select --install");
        expect(modo(MAC)?.texto).not.toContain("sin instalar nada");
        for (const p of [LINUX, WIN]) expect(modo(p)?.arreglo).toBeUndefined();
    });

    it("en Windows, 4 GB o más van con el motor suelto; en Mac sigue siendo un archivo", () => {
        expect(modoLlamafile(grande, MAC)).toBe("archivo-unico");
        expect(modoLlamafile(grande, WIN)).toBe("motor-y-pesos");
        expect(modoLlamafile(chico, WIN, 4)).toBe("motor-y-pesos");
        const c = verificar(grande, WIN, disco);
        expect(c.motivos.some((x) => x.bloquea)).toBe(false);
        expect(c.motivos.find((x) => x.clave === "modo")?.arreglo).toMatch(/350 MB.*\.exe.*-m/);
    });

    it("whisperfile son dos archivos en cualquier sistema", () => {
        for (const p of [MAC, LINUX, WIN]) expect(modoLlamafile(oido, p)).toBe("motor-y-pesos");
    });

    it("móvil, navegador y Windows ARM: se usa desde otro aparato y se explica", () => {
        const fuera = [
            cpu("Android 15", { arquitectura: "arm64" }),
            cpu("iOS 19", { arquitectura: "arm64" }),
            cpu("navegador", { tipo: "webgpu", arquitectura: "wasm", aceleradores: ["webgpu"] }),
            cpu("Windows 11", { arquitectura: "arm64" }),
        ];
        for (const p of fuera) {
            expect(modoLlamafile(chico, p), p.nombre).toBe("otro-aparato");
            const c = verificar(chico, p, disco);
            expect(c.nivel).toBe("incompatible");
            expect(c.motivos.find((x) => x.clave === "runtime")?.arreglo).toMatch(/otra neurona tuya o un servidor propio/);
        }
    });

    it("no toca a los demás modelos", () => {
        expect(modoLlamafile(modeloPorId("qwen3.5-4b-q4")!, WIN)).toBeNull();
    });
});

describe("Taller del agente", () => {
    it("los ofrece para transcribir y pide que estén en marcha", () => {
        const r = catalogoDeclarado().find((x) => x.id === "os:llamafile")!;
        expect(faltanRequisitos(r, [])).toEqual(["LLAMAFILE_EN_MARCHA"]);
        expect(recomendarPara(catalogoDeclarado(), "transcripción de audio sin conexión")[0].id).toBe("os:whisperfile");
    });
});
