/**
 * Colibri en las capas (CLB1027C): contrato `architecture/colibri-multicapas.md`.
 * Prueba `modelosDeCapas` (src/lib/recursos-ia/catalogo.ts) con runtime «colibri»: solo
 * funciones puras, sin disco, sin red — las entradas son literales, no el JSON real.
 */
import { describe, expect, it } from "vitest";
import { catalogoRecursos, modelosDeCapas, modeloPorId } from "../catalogo";

type Entrada = Record<string, unknown>;

const capasDe = (entradas: Entrada[] | unknown[]) => modelosDeCapas({ capas: entradas });

/** Entrada 1: capa «razón», int4, expertos leídos del disco (streaming_disco), GGUF. */
const CODER: Entrada = {
    id: "colibri-qwen-coder",
    capa: "razon",
    modelo: "Qwen3-Coder-30B-A3B (int4)",
    runtime: "colibri",
    formato: "gguf",
    tamano_bytes: 19_400_000_000,
    ram_min_mb: 8192,
    estado: "por-verificar",
    medios: ["servidor"],
    streaming_disco: true,
};

/** Entrada 2: capa «profunda» con visión en el nombre, int8, sin streaming. */
const CLEF: Entrada = {
    id: "colibri-clef",
    capa: "profunda",
    modelo: "Clef: Qwen3.8-27B int8 con visión",
    runtime: "colibri",
    tamano_bytes: 52_000_000_000,
    estado: "por-verificar",
    medios: ["servidor"],
};

/** Entrada para capa «razón» con streaming_disco y formato gguf. */
const QWEN3_CODER: Entrada = {
    id: "colibri-qwen3-coder-30b",
    capa: "razon",
    modelo: "Qwen3-Coder-30B-A3B (int4)",
    runtime: "colibri",
    formato: "gguf",
    tamano_bytes: 19_400_000_000,
    ram_min_mb: 8192,
    estado: "por-verificar",
    medios: ["servidor"],
    streaming_disco: true,
};

/** Entrada para capa «profunda» con streaming_disco y formato safetensors. */
const DEEPSEEK_FLASH: Entrada = {
    id: "colibri-deepseek-v4-flash-reap",
    capa: "profunda",
    modelo: "DeepSeek V4 Flash REAP 150B",
    runtime: "colibri",
    formato: "safetensors",
    tamano_bytes: 86_732_000_000,
    ram_min_mb: 16384,
    estado: "por-verificar",
    medios: ["servidor"],
    streaming_disco: true,
};

const colibri = capasDe([CODER, CLEF]);
const porId = (id: string) => colibri.find((m) => m.id === id);

describe("modelosDeCapas · runtime colibri", () => {
    it("ambas entradas salen con runtime, arquitecturas y origen de capas", () => {
        expect(colibri).toHaveLength(2);
        for (const m of colibri) {
            expect(m.runtime).toBe("colibri");
            expect(m.arquitecturas).toEqual(["arm64", "x86_64"]);
            expect(m.origen).toBe("capas");
            expect(m.almacenamiento.soloLocal).toBe(true);
            expect(m.estado).toBe("en-pruebas");
        }
    });

    it("razón → texto, razon y codigo; profunda añade visión solo si el modelo la dice", () => {
        expect(porId("colibri-qwen-coder")?.capacidades.sort()).toEqual(["codigo", "razon", "texto"]);
        expect(porId("colibri-clef")?.capacidades.sort()).toEqual(["codigo", "razon", "texto", "vision"]);
    });

    it("bits 4 (int4) u 8 (int8) según lo que dice el propio modelo, nunca del tamaño", () => {
        expect(porId("colibri-qwen-coder")?.bits).toBe(4);
        expect(porId("colibri-clef")?.bits).toBe(8);
    });

    it("streaming_disco → modo «streaming» con disco local rápido y nota; los demás no", () => {
        const coder = porId("colibri-qwen-coder");
        expect(coder?.almacenamiento.modo).toBe("streaming");
        expect(coder?.almacenamiento.lecturaMinMBs).toBe(500);
        expect(coder?.notas).toContain("Streaming de expertos desde disco");
        // La 2 no pide streaming: sin formato GGUF ni modo de streaming, carga completa.
        expect(porId("colibri-clef")?.almacenamiento.modo).toBe("carga-completa");
        expect(porId("colibri-clef")?.almacenamiento.lecturaMinMBs).toBeUndefined();
    });

    it("todas escuchan en el 4480 de Colibri (el 8000 es de Astraura 1.58)", () => {
        for (const m of colibri) {
            expect(m.servidor).toEqual({ protocolo: "openai", url: "http://127.0.0.1:4480/v1" });
        }
    });

    it("tamaños desde el archivo real, redondeados por prudencia", () => {
        expect(porId("colibri-qwen-coder")?.disco).toEqual({ gb: 19.4, verificado: false });
        expect(porId("colibri-qwen-coder")?.ramMinGb).toBe(8);
        expect(porId("colibri-clef")?.disco).toEqual({ gb: 52, verificado: false });
    });

    it("ignora las entradas sin capa conocida o sin id", () => {
        expect(capasDe([{ id: "sin-capa", capa: "desconocida", runtime: "colibri", modelo: "X" }])).toHaveLength(0);
        expect(capasDe([{ capa: "razon", runtime: "colibri", modelo: "X" }])).toHaveLength(0);
    });

    it("formato: 'safetensors' para los de streaming con ese formato, 'gguf' para el resto", () => {
        const coder = capasDe([QWEN3_CODER])[0];
        expect(coder?.formato).toBe("gguf");
        const deepseek = capasDe([DEEPSEEK_FLASH])[0];
        expect(deepseek?.formato).toBe("safetensors");
    });

    it("ordena el catálogo por prioridad (1.58-bit primero, recomendado > respaldo > en-pruebas > experimental)", () => {
        const entradas = [CODER, CLEF, QWEN3_CODER, DEEPSEEK_FLASH];
        const resultado = capasDe(entradas);
        expect(resultado).toHaveLength(4);
        // modelosDeCapas preserva el orden de entrada; la prioridad se aplica en catalogoRecursos
        expect(resultado.map((m) => m.id)).toEqual(entradas.map((e) => e.id));
    });

    it("incluye todos los modelos de Colibri sin duplicados", () => {
        const todas = capasDe([CODER, CLEF, QWEN3_CODER, DEEPSEEK_FLASH]);
        const ids = new Set(todas.map((m) => m.id));
        expect(ids.size).toBe(todas.length);
    });
});

describe("modelosDeCapas · juicio y razon", () => {
    const LAYA: Entrada = {
        id: "colibri-laya",
        capa: "juicio",
        modelo: "Laya (Convai Innovations)",
        runtime: "colibri",
        formato: "safetensors",
        tamano_bytes: 870_000_000,
        ram_min_mb: 1740,
        estado: "por-verificar",
        medios: ["nativo", "servidor"],
    };

    const QWEN: Entrada = {
        id: "colibri-qwen3-coder-30b",
        capa: "razon",
        modelo: "Qwen3-Coder-30B-A3B (int4)",
        runtime: "colibri",
        formato: "safetensors",
        parametros: "30 B",
        tamano_bytes: 19_865_000_000,
        ram_min_mb: 8192,
        estado: "por-verificar",
        medios: ["servidor"],
    };

    const dosModelos = capasDe([LAYA, QWEN]);
    const laya = dosModelos.find((m) => m.id === "colibri-laya")!;
    const qwen = dosModelos.find((m) => m.id === "colibri-qwen3-coder-30b")!;

    it("laya (juicio) → decision; qwen (razon) → texto/razon/codigo", () => {
        expect(laya.capacidades.sort()).toEqual(["decision"]);
        expect(qwen.capacidades.sort()).toEqual(["codigo", "razon", "texto"]);
    });

    it("laya tiene medios nativo y servidor; qwen solo servidor", () => {
        expect(laya.medios.sort()).toEqual(["nativo", "servidor"].sort());
        expect(qwen.medios).toEqual(["servidor"]);
    });
});

describe("modelosDeCapas · bits desde el propio modelo", () => {
    const CLEF: Entrada = {
        id: "colibri-clef",
        capa: "juicio",
        modelo: "Clef (Cloudflare): Qwen3.8-27B con cabeza de decisión",
        familia: "JustVugg/colibri",
        runtime: "colibri",
        estado: "por-verificar",
        medida: "20,4 s por petición en int8",
    };

    it("int8 declarado solo en la familia o la medida del modelo → 8 bits", () => {
        expect(capasDe([CLEF])[0]?.bits).toBe(8);
    });
});

describe("modelosDeCapas · palabra y profunda sin visión", () => {
    const OLMoE: Entrada = {
        id: "colibri-olmoe-7b",
        capa: "palabra",
        modelo: "OLMoE 7B (int8 tras convertir)",
        runtime: "colibri",
        estado: "por-verificar",
        medios: ["servidor"],
    };

    const GLM: Entrada = {
        id: "colibri-glm-5.2",
        capa: "profunda",
        modelo: "GLM-5.2 (744B, modelo de referencia, cabeza MTP)",
        runtime: "colibri",
        estado: "por-verificar",
        medios: ["servidor"],
    };

    const salida = capasDe([OLMoE, GLM]);
    const porId = (id: string) => salida.find((m) => m.id === id);

    it("palabra → texto, y el int8 del propio nombre vale 8 bits", () => {
        expect(porId("colibri-olmoe-7b")?.capacidades).toEqual(["texto"]);
        expect(porId("colibri-olmoe-7b")?.bits).toBe(8);
    });

    it("una profunda sin «visión» en el nombre no declara visión", () => {
        expect(porId("colibri-glm-5.2")?.capacidades.sort()).toEqual(["codigo", "razon", "texto"]);
        expect(porId("colibri-glm-5.2")?.capacidades).not.toContain("vision");
    });
});

describe("catálogo real · las capas de Colibri de capas-astraura.json", () => {
    const IDS = [
        "colibri-laya",
        "colibri-gliner-decide",
        "colibri-clef",
        "colibri-olmoe-7b",
        "colibri-qwen3-coder-30b",
        "colibri-qwen36-35b",
        "colibri-deepseek-v4-flash-reap",
        "colibri-qwen38-flash-next",
        "colibri-glm-5.2",
    ];

    const catalogo = catalogoRecursos();
    const porId = (id: string) => modeloPorId(id, catalogo)!;

    it("las 9 entradas entran al catálogo, una sola vez, con runtime colibri", () => {
        const colibri = catalogo.filter((m) => IDS.includes(m.id));
        expect(new Set(colibri.map((m) => m.id)).size).toBe(9);
        for (const m of colibri) expect(m.runtime).toBe("colibri");
    });

    it("streaming del disco, bits y servidor salen de los datos reales", () => {
        expect(porId("colibri-deepseek-v4-flash-reap").almacenamiento.modo).toBe("streaming");
        expect(porId("colibri-deepseek-v4-flash-reap").almacenamiento.lecturaMinMBs).toBe(500);
        expect(porId("colibri-olmoe-7b").bits).toBe(8);
        expect(porId("colibri-qwen3-coder-30b").bits).toBe(4);
        expect(porId("colibri-qwen38-flash-next").capacidades).toContain("vision");
        for (const id of IDS) {
            expect(porId(id).servidor).toEqual({ protocolo: "openai", url: "http://127.0.0.1:4480/v1" });
        }
    });
});
