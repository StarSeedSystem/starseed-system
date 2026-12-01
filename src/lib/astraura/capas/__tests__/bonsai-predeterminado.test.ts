import { describe, it, expect } from "vitest";
import {
  leerCatalogo,
  candidatosDe,
  usable,
  type EntradaCapa,
  type CatalogoCapas,
} from "../catalogo";
import {
  planificar,
  type EntradaPlanificador,
  type CapaInstalada,
  type NodoCapas,
} from "../planificador";
import { leerPreferenciaCapas } from "@/lib/astraura/capas-conciencia";

const SHA = "a".repeat(64);
const MOCK_CAPAS: readonly EntradaCapa[] = [
  {
    id: "needle3-reflejo",
    familia: "Cactus-Compute/needle3",
    capa: "reflejo",
    modelo: "Cactus Needle 3",
    version: "3.1.2",
    formato: "cact",
    runtime: "needle-wasm",
    parametros: "121 M",
    disco_mb: 29,
    ram_min_mb: 256,
    sha256: SHA,
    fuente_oficial: "https://huggingface.co/Cactus-Compute/needle3",
    espejos: [],
    estado: "recomendado",
    medios: ["web", "pwa", "nativo", "servidor"],
  },
  {
    id: "bitnet-embedding-0.6b",
    familia: "microsoft/BitNet",
    capa: "memoria",
    modelo: "BitNet-embedding-0.6B",
    version: "2026-07-20",
    formato: "gguf",
    runtime: "bitnet-cpp",
    parametros: "0.6 B",
    disco_mb: 160,
    ram_min_mb: 512,
    sha256: SHA,
    fuente_oficial: "https://huggingface.co/microsoft/bitnet-embedding-0.6b",
    espejos: [],
    estado: "recomendado",
    medios: ["pwa", "nativo", "servidor"],
  },
  {
    id: "ternary-bonsai-1.7b-onnx",
    familia: "onnx-community/Ternary-Bonsai-1.7B-ONNX",
    capa: "palabra",
    modelo: "Ternary Bonsai 1.7B (ONNX WebGPU)",
    version: "1.58",
    formato: "onnx",
    runtime: "webgpu-onnx",
    parametros: "1.7 B",
    disco_mb: 370,
    ram_min_mb: 4096,
    sha256: SHA,
    fuente_oficial: "https://huggingface.co/onnx-community/Ternary-Bonsai-1.7B-ONNX",
    espejos: [],
    estado: "recomendado",
    medios: ["web", "pwa"],
  },
  {
    id: "ternary-bonsai2-2b",
    familia: "prism-ml/Ternary-Bonsai",
    capa: "palabra",
    modelo: "Ternary Bonsai 2 2B",
    version: "2 (2026-11-04)",
    formato: "gguf",
    runtime: "llama-cpp",
    parametros: "2 B",
    disco_mb: 429,
    ram_min_mb: 2048,
    sha256: SHA,
    fuente_oficial: "https://huggingface.co/prism-ml/Ternary-Bonsai-2-2B-gguf",
    espejos: [],
    estado: "recomendado",
    medios: ["nativo", "servidor"],
  },
  {
    id: "ternary-bonsai2-4b",
    familia: "prism-ml/Ternary-Bonsai",
    capa: "palabra",
    modelo: "Ternary Bonsai 2 4B",
    version: "2 (2026-11-04)",
    formato: "gguf",
    runtime: "llama-cpp",
    parametros: "4 B",
    disco_mb: 949,
    ram_min_mb: 2560,
    sha256: SHA,
    fuente_oficial: "https://huggingface.co/prism-ml/Ternary-Bonsai-2-4B-gguf",
    espejos: [],
    estado: "recomendado",
    medios: ["nativo", "servidor"],
  },
  {
    id: "ternary-bonsai2-9b",
    familia: "prism-ml/Ternary-Bonsai",
    capa: "razon",
    modelo: "Ternary Bonsai 2 9B",
    version: "2 (2026-11-04)",
    formato: "gguf",
    runtime: "llama-cpp",
    parametros: "9 B",
    disco_mb: 1997,
    ram_min_mb: 4096,
    sha256: SHA,
    fuente_oficial: "https://huggingface.co/prism-ml/Ternary-Bonsai-2-9B-gguf",
    espejos: [],
    estado: "recomendado",
    medios: ["nativo", "servidor"],
  },
  {
    id: "ternary-bonsai2.5-27b",
    familia: "prism-ml/Ternary-Bonsai",
    capa: "profunda",
    modelo: "Ternary Bonsai 2.5 27B",
    version: "2.5 (2026-11-24)",
    formato: "gguf",
    runtime: "llama-cpp",
    parametros: "27 B",
    disco_mb: 5930,
    ram_min_mb: 8192,
    ram_ok_mb: 10240,
    sha256: SHA,
    fuente_oficial: "https://huggingface.co/prism-ml/Ternary-Bonsai-2.5-27B-GGUF",
    espejos: [],
    estado: "recomendado",
    medios: ["servidor"],
    nota: "Q2_0 7,67 GB CPU / PTQ1_0 5,99 GB Metal-CUDA; mmproj visión; solo servidor ≥10 GB libres",
  },
  {
    id: "bitnet-b1.58-2b-4t",
    familia: "microsoft/BitNet",
    capa: "razon",
    modelo: "BitNet b1.58-2B-4T",
    version": "1.58",
    formato: "gguf",
    runtime: "bitnet-cpp",
    parametros: "2 B",
    disco_mb: 1100,
    ram_min_mb: 2048,
    sha256: SHA,
    fuente_oficial: "https://huggingface.co/microsoft/bitnet-b1.58-2B-4T-gguf",
    espejos: [],
    estado: "recomendado",
    medios: ["nativo", "servidor"],
  },
  {
    id: "colibri-laya",
    familia: "convaiinnovations/laya",
    capa: "juicio",
    modelo: "Laya",
    version: "colibri v2.0.0",
    formato: "safetensors",
    runtime: "colibri",
    parametros: "por-verificar",
    disco_mb: 870,
    ram_min_mb: 1740,
    sha256: SHA,
    fuente_oficial: "https://huggingface.co/convaiinnovations/laya",
    espejos: [],
    estado: "recomendado",
    medios: ["nativo", "servidor"],
  },
  {
    id: "vibeasr-cpp",
    familia: "microsoft/BitNet",
    capa: "voz",
    modelo: "VibeASR.cpp",
    version: "2026-07-23",
    formato: "gguf",
    runtime: "bitnet-cpp",
    parametros: "voz",
    disco_mb: 500,
    ram_min_mb: 1024,
    sha256: SHA,
    fuente_oficial: "https://huggingface.co/microsoft/VibeVoice-ASR-BitNet",
    espejos: [],
    estado: "recomendado",
    medios: ["nativo", "servidor"],
  },
];

const CATALOGO_MOCK: CatalogoCapas = {
  esquema: 1,
  actualizado: "2026-12-01",
  capas: MOCK_CAPAS,
};

const capaInstalada = (id: string, tipo: CapaInstalada["capa"], ramMinMb = 0): CapaInstalada =>
  ({ id, capa: tipo, sha256: SHA, ramMinMb, profundidad: tipo === "reflejo" ? 20 : undefined });

const TODAS_INSTALADAS: CapaInstalada[] = [
  capaInstalada("needle3-reflejo", "reflejo", 256),
  capaInstalada("bitnet-embedding-0.6b", "memoria", 512),
  capaInstalada("ternary-bonsai2-4b", "palabra", 3072),
  capaInstalada("ternary-bonsai2-9b", "razon", 6144),
  capaInstalada("ternary-bonsai2.5-27b", "profunda", 16384),
];

const nodo = (id: string, tipo: NodoCapas["tipo"], propio = false, latenciaMs = 40): NodoCapas =>
  ({ id, tipo, propio, conectado: true, capas: TODAS_INSTALADAS, latenciaMs });

const NODOS: NodoCapas[] = [
  nodo("par-cuenta", "par", true),
  nodo("par-publico", "par"),
  nodo("starseed", "servidor-starseed"),
  nodo("propio", "servidor-propio", true),
  { id: "api", tipo: "api-gratis", conectado: true, capas: [] },
];

const BASE: EntradaPlanificador = {
  tarea: "chat",
  dificultad: 0.2,
  privacidad: "publica",
  segundoPlano: false,
  perfil: { medio: "nativo", conexion: "rapida", webgpu: true, ramMb: 8192, bateriaPct: 80, visible: true },
  presupuesto: { discoMb: 8000, ramMb: 8192 },
  instaladas: TODAS_INSTALADAS,
  nodos: NODOS,
  preferencias: leerPreferenciaCapas(),
};

const caso = (cambio: Partial<EntradaPlanificador>): EntradaPlanificador => ({ ...BASE, ...cambio });

describe("Catálogo Bonsai 2 · entradas actualizadas", () => {
  it("incluye Ternary Bonsai 2 2B, 4B, 9B con versión 2 (2026-11-04)", () => {
    const c = CATALOGO_MOCK;
    const ids = ["ternary-bonsai2-2b", "ternary-bonsai2-4b", "ternary-bonsai2-9b"];
    for (const id of ids) {
      const e = c.capas.find((x) => x.id === id);
      expect(e).toBeDefined();
      expect(e?.version).toContain("2026-11-04");
      expect(e?.familia).toBe("prism-ml/Ternary-Bonsai");
      expect(e?.estado).toBe("recomendado");
    }
  });

  it("incluye Ternary Bonsai 2.5 27B con Q2_0 y PTQ1_0 y mmproj visión", () => {
    const e = CATALOGO_MOCK.capas.find((x) => x.id === "ternary-bonsai2.5-27b");
    expect(e).toBeDefined();
    expect(e?.capa).toBe("profunda");
    expect(e?.version).toContain("2.5");
    expect(e?.ram_min_mb).toBe(8192);
    expect(e?.nota).toContain("Q2_0");
    expect(e?.nota).toContain("PTQ1_0");
    expect(e?.nota).toContain("mmproj");
    expect(e?.medios).toEqual(["servidor"]);
  });

  it("marca Bonsai 2 como recomendado y usable", () => {
    for (const id of ["ternary-bonsai2-2b", "ternary-bonsai2-4b", "ternary-bonsai2-9b", "ternary-bonsai2.5-27b"]) {
      const e = CATALOGO_MOCK.capas.find((x) => x.id === id)!;
      expect(usable(e)).toBe(true);
    }
  });
});

describe("Planificador · selección Bonsai por dispositivo y RAM", () => {
  it("servidor con ≥10 GB elige Ternary Bonsai 2.5 27B para capa profunda", () => {
    const plan = planificar(caso({
      tarea: "inference",
      perfil: { ...BASE.perfil, medio: "servidor", ramMb: 16384 },
      presupuesto: { discoMb: 12000, ramMb: 16384 },
    }));
    expect(plan.capa).toBe("profunda");
    expect(plan.modelo).toBe("ternary-bonsai2.5-27b");
    expect(plan.donde).toBe("local");
  });

  it("computadora 8 GB (Mac) elige Ternary Bonsai 2 4B para palabra y 9B para razon", () => {
    const planPalabra = planificar(caso({ tarea: "chat", perfil: { ...BASE.perfil, ramMb: 8192 } }));
    expect(planPalabra.capa).toBe("palabra");
    expect(planPalabra.modelo).toBe("ternary-bonsai2-4b");

    const planRazon = planificar(caso({ tarea: "reasoning", dificultad: 0.7, perfil: { ...BASE.perfil, ramMb: 8192 } }));
    expect(planRazon.capa).toBe("razon");
    expect(planRazon.modelo).toBe("ternary-bonsai2-9b");
  });

  it("teléfono 3 GB elige Ternary Bonsai 2 2B para palabra", () => {
    const plan = planificar(caso({
      tarea: "chat",
      perfil: { ...BASE.perfil, medio: "nativo", ramMb: 3072 },
      presupuesto: { discoMb: 2000, ramMb: 3072 },
    }));
    expect(plan.capa).toBe("palabra");
    expect(plan.modelo).toBe("ternary-bonsai2-2b");
  });

  it("web/PWA sin WebGPU usa Ternary Bonsai 1.7B ONNX", () => {
    const plan = planificar(caso({
      tarea: "chat",
      perfil: { ...BASE.perfil, medio: "web", webgpu: false, ramMb: 8192 },
      instaladas: [],
    }));
    expect(plan.capa).toBe("palabra");
    expect(plan.donde).toBe("par");
  });

  it("web/PWA con WebGPU usa Ternary Bonsai 1.7B ONNX local", () => {
    const plan = planificar(caso({
      tarea: "chat",
      perfil: { ...BASE.perfil, medio: "pwa", webgpu: true, ramMb: 8192 },
      instaladas: [capaInstalada("ternary-bonsai-1.7b-onnx", "palabra", 4096)],
    }));
    expect(plan.capa).toBe("palabra");
    expect(plan.modelo).toBe("ternary-bonsai-1.7b-onnx");
    expect(plan.donde).toBe("local");
  });

  it("A1 (12 GB ARM) como servidor de malla usa Ternary Bonsai 2 9B", () => {
    const plan = planificar(caso({
      tarea: "reasoning",
      perfil: { ...BASE.perfil, medio: "servidor", ramMb: 12288 },
      presupuesto: { discoMb: 5000, ramMb: 12288 },
    }));
    expect(plan.capa).toBe("razon");
    expect(plan.modelo).toBe("ternary-bonsai2-9b");
  });

  it("27B solo SUGERIDO para servidor ≥10 GB; no se usa si no cabe", () => {
    const plan = planificar(caso({
      tarea: "inference",
      perfil: { ...BASE.perfil, medio: "servidor", ramMb: 8192 },
      presupuesto: { discoMb: 8000, ramMb: 8192 },
    }));
    expect(plan.modelo).not.toBe("ternary-bonsai2.5-27b");
  });
});

describe("Instalación por defecto · consentimiento y tamaño", () => {
  it("devuelve información de instalación para modelos instalables", () => {
    const e27b = CATALOGO_MOCK.capas.find((x) => x.id === "ternary-bonsai2.5-27b")!;
    expect(e27b.disco_mb).toBe(5930);
    expect(e27b.ram_min_mb).toBe(8192);
    expect(e27b.nota).toContain("solo servidor ≥10 GB libres");

    const e2b = CATALOGO_MOCK.capas.find((x) => x.id === "ternary-bonsai2-2b")!;
    expect(e2b.disco_mb).toBe(429);
    expect(e2b.ram_min_mb).toBe(2048);

    const e4b = CATALOGO_MOCK.capas.find((x) => x.id === "ternary-bonsai2-4b")!;
    expect(e4b.disco_mb).toBe(949);
    expect(e4b.ram_min_mb).toBe(2560);

    const e9b = CATALOGO_MOCK.capas.find((x) => x.id === "ternary-bonsai2-9b")!;
    expect(e9b.disco_mb).toBe(1997);
    expect(e9b.ram_min_mb).toBe(4096);
  });
});

describe("Enrutador usa 27B para código, planes y automejora; pequeños para respuestas rápidas", () => {
  it("tarea code en servidor ≥10 GB usa 27B", () => {
    const plan = planificar(caso({
      tarea: "code",
      dificultad: 0.8,
      perfil: { ...BASE.perfil, medio: "servidor", ramMb: 16384 },
      presupuesto: { discoMb: 12000, ramMb: 16384 },
    }));
    expect(plan.capa).toBe("profunda");
    expect(plan.modelo).toBe("ternary-bonsai2.5-27b");
  });

  it("tarea fast usa reflejo (Needle)", () => {
    const plan = planificar(caso({ tarea: "fast" }));
    expect(plan.capa).toBe("reflejo");
    expect(plan.modelo).toBe("needle3-reflejo");
  });

  it("tarea tools usa reflejo (Needle)", () => {
    const plan = planificar(caso({ tarea: "tools" }));
    expect(plan.capa).toBe("reflejo");
    expect(plan.modelo).toBe("needle3-reflejo");
  });
});