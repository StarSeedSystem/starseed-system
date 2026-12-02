import { describe, expect, it } from "vitest";
import { catalogoRecursos, modeloPorId, rutasNubeGratuitas } from "../catalogo";
import { cabeEnServidor, sugerirPlan } from "../sugerencias";
import {
    FAMILIA_AMAZON_ERGO,
    cambiosEnArbolModelo,
    clasificarRamaModelo,
} from "@/lib/actualizaciones/manifiesto";
import type {
    Alcance,
    InventarioRecursos,
    MedioAlmacen,
    NeuronaRecursos,
    Procesador,
    RequisitosModelo,
    Via,
} from "../tipos";

function procesador(p: Partial<Procesador> & Pick<Procesador, "id" | "neuronaId" | "tipo" | "nombre">): Procesador {
    return { aceleradores: [], runtimes: [], via: "local", disponible: true, fuente: "detectado", ...p };
}

function almacen(a: Partial<MedioAlmacen> & Pick<MedioAlmacen, "id" | "tipo" | "etiqueta">): MedioAlmacen {
    return { via: "local", persistente: true, privado: true, disponible: true, fuente: "detectado", ...a };
}

function inventario(neuronas: NeuronaRecursos[]): InventarioRecursos {
    return {
        generado: "2026-12-02T00:00:00.000Z",
        estaNeuronaId: neuronas[0].id,
        neuronas,
        almacenesSueltos: [],
        procesadoresSueltos: [],
        avisos: [],
    };
}

function neuronaMac(): NeuronaRecursos {
    return {
        id: "mac",
        nombre: "Mac de 8 GB",
        online: true,
        esEsta: true,
        vias: ["local"],
        procesadores: [
            procesador({
                id: "mac:cpu",
                neuronaId: "mac",
                tipo: "cpu",
                nombre: "Apple M1",
                so: "macOS 26.3",
                arquitectura: "arm64",
                ramGb: 8,
                aceleradores: ["neon"],
            }),
        ],
        almacenes: [
            almacen({
                id: "mac:interno",
                tipo: "neurona-local",
                etiqueta: "Disco interno",
                neuronaId: "mac",
                libreGb: 9,
                tipoDisco: "nvme",
            }),
        ],
    };
}

function neuronaServidor(gpus = 8, vramGb = 80, libreGb = 800, via: Via = "local"): NeuronaRecursos {
    const base = { neuronaId: "srv", so: "Linux", arquitectura: "x86_64" as const, ramGb: 1024, via };
    return {
        id: "srv",
        nombre: "Servidor de GPU",
        tipo: "servidor",
        online: true,
        esEsta: via === "local",
        vias: [via],
        procesadores: [
            procesador({
                ...base,
                id: "srv:cpu",
                tipo: "cpu",
                nombre: "EPYC",
                nucleos: 64,
                aceleradores: ["avx2"],
            }),
            procesador({
                ...base,
                id: "srv:gpu",
                tipo: "gpu",
                nombre: "8 × H100",
                gpus,
                vramGb,
                aceleradores: ["cuda"],
            }),
        ],
        almacenes: [
            almacen({
                id: "srv:interno",
                tipo: "neurona-local",
                etiqueta: "NVMe del servidor",
                neuronaId: "srv",
                totalGb: 2000,
                libreGb,
                tipoDisco: "nvme",
                via,
            }),
        ],
    };
}

const PRIVADO: Alcance = { tipo: "perfil", id: "maggasukha", visibilidad: "privada" };

function solo(catalogo: RequisitosModelo[]): RequisitosModelo[] {
    return catalogo;
}

function frontera(estado: string, rutas: string[]): unknown {
    return {
        version: 1,
        frontera: {
            ergo: {
                id: "ergo",
                nombre: "Amazon Ergo",
                estado,
                rutas_candidatas: rutas,
                rutas_de_pago_desactivadas: ["openrouter sin sufijo :free", "Amazon Bedrock"],
            },
        },
    };
}

describe("Amazon Ergo · ficha de la Biblioteca", () => {
    const ergo = modeloPorId("ergo", catalogoRecursos())!;

    it("entra en el catálogo como modelo de servidor de frontera", () => {
        expect(ergo).toBeDefined();
        expect(ergo.clase).toBe("servidor");
        expect(ergo.capacidades).toContain("razon");
        expect(ergo.capacidades).toContain("texto");
        expect(ergo.capacidades as string[]).toContain("codigo");
        expect(ergo.medios).toEqual(["servidor"]);
        expect(ergo.origen).toBe("biblioteca");
    });

    it("conserva los datos de la ficha: MoE, contexto, licencia y variantes", () => {
        expect(ergo.parametrosB).toBe(1100);
        expect(ergo.activosB).toBe(55);
        expect(ergo.bits).toBe(4);
        expect(ergo.upstream).toBe("https://huggingface.co/Amazon-FMR/Ergo");
        expect(ergo.licencia).toMatch(/Amazon Ergo Open-Weights License/);
        expect(ergo.licencia).toMatch(/comercial/);
        expect(ergo.notas).toMatch(/256 expertos/);
        expect(ergo.notas).toMatch(/1M/);
        expect(ergo.notas).toMatch(/128K/);
        expect(ergo.notas).toMatch(/junio de 2026/);
        expect(ergo.notas).toMatch(/SGLang/);
        expect(ergo.notas).toMatch(/vLLM/);
        expect(ergo.notas).toMatch(/626 GB/);
        expect(ergo.notas).toMatch(/1,17 TB/);
        expect(ergo.notas).toMatch(/2,22 TB/);
        expect(ergo.notas).toMatch(/frontera\/código/);
        expect(ergo.notas).toMatch(/huggingface\.co\/Amazon-FMR\/Ergo-mxfp8/);
        expect(ergo.notas).toMatch(/huggingface\.co\/Amazon-FMR\/Ergo-bf16/);
    });

    it("declara sus requisitos de servidor y no promete instalación en una neurona", () => {
        expect(ergo.servidorRequisitos).toEqual({ gpusMin: 8, vramMinGbPorGpu: 80, libreMinGb: 700 });
        expect(ergo.servidorRequisitos!.libreMinGb).toBeGreaterThanOrEqual(700);
        expect(ergo.disco.gb).toBe(626);
        expect(ergo.notas).toMatch(/ninguna neurona/i);
    });
});

describe("sugerencias · modelos de servidor", () => {
    const ergo = modeloPorId("ergo", catalogoRecursos())!;

    it("no cabe en una neurona normal", () => {
        const inv = inventario([neuronaMac()]);
        const p = inv.neuronas[0].procesadores[0];
        const a = inv.neuronas[0].almacenes[0];
        expect(cabeEnServidor(ergo, p, a)).toBe(false);
    });

    it("cabe en un servidor con 8 GPU de 80 GB y 800 GB libres", () => {
        const inv = inventario([neuronaServidor()]);
        const p = inv.neuronas[0].procesadores[1];
        const a = inv.neuronas[0].almacenes[0];
        expect(cabeEnServidor(ergo, p, a)).toBe(true);
    });

    it("un servidor con pocas GPU o poco disco no lo admite", () => {
        const p = procesador({ id: "srv:gpu", neuronaId: "srv", tipo: "gpu", nombre: "2 × H100", gpus: 2, vramGb: 80, aceleradores: ["cuda"] });
        const a = almacen({ id: "srv:disco", tipo: "neurona-local", etiqueta: "NVMe", neuronaId: "srv", libreGb: 800, tipoDisco: "nvme" });
        expect(cabeEnServidor(ergo, p, a)).toBe(false);
        const p8 = { ...p, gpus: 8 };
        const aPoco = { ...a, libreGb: 300 };
        expect(cabeEnServidor(ergo, p8, aPoco)).toBe(false);
    });

    it("en la Mac no lo sugiere: lo dice y ofrece la ruta gratuita de la nube", () => {
        const plan = sugerirPlan(inventario([neuronaMac()]), solo([ergo]), {
            capacidades: ["razon"],
            alcance: PRIVADO,
            frontera: frontera("disponible", ["nvidia", "openrouter:free"]),
        });
        expect(plan.sugerencias).toEqual([]);
        expect(plan.sinOpcion).toHaveLength(1);
        expect(plan.sinOpcion[0].motivo).toMatch(/nube/i);
        expect(plan.sinOpcion[0].motivo).toMatch(/nvidia/);
    });

    it("en un servidor que cumple lo sugiere como modelo de servidor", () => {
        const plan = sugerirPlan(inventario([neuronaServidor()]), solo([ergo]), {
            capacidades: ["razon"],
            alcance: PRIVADO,
        });
        expect(plan.sugerencias).toHaveLength(1);
        expect(plan.sugerencias[0].modelo.id).toBe("ergo");
        expect(plan.sugerencias[0].procesador.id).toBe("srv:gpu");
    });
});

describe("rutas en la nube · gratis primero", () => {
    it("mientras MetaGenesis no detecte nada, no propone ninguna ruta", () => {
        expect(rutasNubeGratuitas(frontera("por detectar", ["nvidia", "openrouter:free"]))).toEqual([]);
        expect(rutasNubeGratuitas(null)).toEqual([]);
        expect(rutasNubeGratuitas({ frontera: {} })).toEqual([]);
    });

    it("detectada la ruta, quita las de pago y deja las gratis", () => {
        const rutas = rutasNubeGratuitas(
            frontera("disponible", ["nvidia", "xkiro", "openrouter:free", "openrouter", "Amazon Bedrock", "de pago"]),
        );
        expect(rutas).toHaveLength(1);
        expect(rutas[0].modeloId).toBe("ergo");
        expect(rutas[0].rutas).toEqual(["nvidia", "xkiro", "openrouter:free"]);
    });

    it("una lista explícita de rutas gratis manda sobre el estado", () => {
        const json = {
            frontera: {
                ergo: { id: "ergo", nombre: "Amazon Ergo", estado: "por detectar", rutas_gratis: ["huggingface"] },
            },
        };
        expect(rutasNubeGratuitas(json)).toEqual([{ modeloId: "ergo", nombre: "Amazon Ergo", rutas: ["huggingface"] }]);
    });
});

describe("manifiesto · vigilancia del árbol de Amazon-FMR/Ergo", () => {
    it("la familia vigilada es Amazon-FMR/Ergo", () => {
        expect(FAMILIA_AMAZON_ERGO.organizacion).toBe("Amazon-FMR");
        expect(FAMILIA_AMAZON_ERGO.modelo).toBe("Ergo");
        expect(FAMILIA_AMAZON_ERGO.ramas).toEqual(expect.arrayContaining(["mxfp4", "mxfp8", "bf16"]));
    });

    it("clasifica versiones, cuantizaciones y ajustes finos", () => {
        expect(clasificarRamaModelo("Ergo-mxfp8")).toContain("cuantizacion");
        expect(clasificarRamaModelo("Ergo-bf16")).toContain("cuantizacion");
        expect(clasificarRamaModelo("Ergo-2")).toContain("version");
        expect(clasificarRamaModelo("Ergo-v1.1")).toContain("version");
        expect(clasificarRamaModelo("Ergo-code")).toContain("ajuste-fino");
        expect(clasificarRamaModelo("Ergo-instruct-mxfp4")).toEqual(
            expect.arrayContaining(["cuantizacion", "ajuste-fino"]),
        );
        expect(clasificarRamaModelo("otro-modelo")).toEqual([]);
    });

    it("solo avisa de lo nuevo, no de lo que ya se conocía", () => {
        const conocidos = ["Ergo", "Ergo-mxfp4"];
        const cambios = cambiosEnArbolModelo(
            ["Ergo", "Ergo-mxfp4", "Ergo-mxfp8", "Ergo-2-mxfp4", "Ergo-code"],
            conocidos,
        );
        expect(cambios.map((c) => c.repo).sort()).toEqual(["Ergo-2-mxfp4", "Ergo-code", "Ergo-mxfp8"].sort());
        expect(cambios.find((c) => c.repo === "Ergo-2-mxfp4")!.clases).toEqual(
            expect.arrayContaining(["version", "cuantizacion"]),
        );
        expect(cambios.find((c) => c.repo === "Ergo-code")!.clases).toContain("ajuste-fino");
    });

    it("un árbol sin novedades no produce cambios", () => {
        expect(cambiosEnArbolModelo(["Ergo", "Ergo-mxfp4"], ["Ergo", "Ergo-mxfp4"])).toEqual([]);
        expect(cambiosEnArbolModelo(null, ["Ergo"])).toEqual([]);
    });
});
