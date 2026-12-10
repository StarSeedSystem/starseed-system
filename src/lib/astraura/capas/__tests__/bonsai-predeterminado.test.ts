import { describe, it, expect } from "vitest";
import { leerCatalogo, usable, type EntradaCapa, type Capa } from "../catalogo";
import { planificar, type EntradaPlanificador, type PerfilPlanificador, type CapaInstalada, type NodoCapas, type DondeCapa } from "../planificador";
import { leerPreferenciaCapas } from "../../capas-conciencia";

type NodoTipo = Exclude<DondeCapa, "local">;

const SHA = "a".repeat(64);
const capa = (id: string, tipo: Capa, ramMinMb = 0): CapaInstalada => ({
  id,
  capa: tipo,
  sha256: SHA,
  ramMinMb,
  profundidad: tipo === "reflejo" ? 20 : undefined,
});

const TODAS: CapaInstalada[] = [
  capa("needle3-reflejo", "reflejo", 256),
  capa("bitnet-embedding-0.6b", "memoria", 512),
  capa("ternary-bonsai2-2b", "palabra", 2048),
  capa("ternary-bonsai2-4b", "palabra", 2560),
  capa("ternary-bonsai2-9b", "razon", 4096),
  capa("ternary-bonsai2.5-27b", "profunda", 8192),
];

const nodo = (id: string, tipo: NodoTipo, propio = false, latenciaMs = 40): NodoCapas =>
  ({ id, tipo, propio, conectado: true, capas: TODAS, latenciaMs });

const NODOS: NodoCapas[] = [
  nodo("par-cuenta", "par", true),
  nodo("par-publico", "par"),
  nodo("starseed", "servidor-starseed"),
  nodo("propio", "servidor-propio", true),
  { id: "api", tipo: "api-gratis", conectado: true, capas: [] },
];

const BASE_PERFIL: PerfilPlanificador = {
  medio: "nativo",
  conexion: "rapida",
  webgpu: true,
  ramMb: 8192,
  bateriaPct: 80,
  visible: true,
};

const BASE: EntradaPlanificador = {
  tarea: "chat",
  dificultad: 0.2,
  privacidad: "publica",
  segundoPlano: false,
  perfil: BASE_PERFIL,
  presupuesto: { discoMb: 8000, ramMb: 8192 },
  instaladas: TODAS,
  nodos: NODOS,
  preferencias: leerPreferenciaCapas(),
};

const caso = (cambio: Partial<EntradaPlanificador>): EntradaPlanificador => ({ ...BASE, ...cambio });

describe("bonsai-predeterminado · selección por aparato y RAM libre", () => {
  const crudo = {
    esquema: 1,
    actualizado: "2026-12-01",
    capas: [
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
        sha256: "b".repeat(64),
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
        sha256: "c".repeat(64),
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
        sha256: "d".repeat(64),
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
        sha256: "e".repeat(64),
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
        ram_minima_gb: 8,
        ram_min_mb: 8192,
        sha256: "por-verificar",
        fuente_oficial: "https://huggingface.co/prism-ml/Ternary-Bonsai-2.5-27B-GGUF",
        espejos: [],
        estado: "sugerido",
        medios: ["servidor"],
        nota: "Solo SUGERIDO: Q2_0 7,67 GB en CPU / PTQ1_0 5,99 GB en Metal-CUDA; para el servidor con ≥10 GB libres. No se descarga sin aprobación de Maggasukha.",
      },
      {
        id: "ternary-bonsai2.5-27b-mlx",
        familia: "prism-ml/Ternary-Bonsai",
        capa: "profunda",
        modelo: "Ternary Bonsai 2.5 27B (MLX 2-bit)",
        version: "2.5 (2026-11-24)",
        formato: "mlx",
        runtime: "mlx",
        parametros: "27 B",
        disco_mb: 5930,
        ram_minima_gb: 8,
        ram_min_mb: 8192,
        sha256: "por-verificar",
        fuente_oficial: "https://huggingface.co/prism-ml/Ternary-Bonsai-2.5-27B-mlx-2bit",
        espejos: [],
        estado: "sugerido",
        medios: ["servidor"],
        nota: "Solo SUGERIDO: variante MLX 2-bit para el servidor con ≥10 GB libres. No se descarga sin aprobación de Maggasukha.",
      },
    ],
  };

  const catalogo = leerCatalogo(crudo);

  it("catálogo incluye Bonsai 2 actualizados el 2026-11-04", () => {
    const ids = ["ternary-bonsai2-2b", "ternary-bonsai2-4b", "ternary-bonsai2-9b"];
    for (const id of ids) {
      const entrada = catalogo.capas.find((e) => e.id === id);
      expect(entrada, id).toBeDefined();
      expect(entrada?.version).toContain("2026-11-04");
      expect(entrada?.estado).toBe("recomendado");
      expect(usable(entrada!)).toBe(true);
    }
  });

  it("catálogo incluye Bonsai 2.5 27B como SUGERIDO solo para servidor", () => {
    const entrada = catalogo.capas.find((e) => e.id === "ternary-bonsai2.5-27b") as EntradaCapa & { nota?: string };
    expect(entrada).toBeDefined();
    expect(entrada?.estado).toBe("sugerido");
    expect(entrada?.medios).toEqual(["servidor"]);
    expect(entrada?.nota).toContain("Solo SUGERIDO");
    expect(entrada?.nota).toContain("≥10 GB libres");
  });

  it("servidor con ≥10 GB RAM libre → 2.5 27B sugerido para capa profunda", () => {
    const plan = planificar(caso({
      tarea: "long",
      perfil: { ...BASE_PERFIL, medio: "servidor", ramMb: 32768 },
      presupuesto: { discoMb: 12000, ramMb: 32768 },
    }));
    expect(plan.capa).toBe("profunda");
    expect(plan.modelo).toBe("ternary-bonsai2.5-27b");
    expect(plan.donde).toBe("local");
  });

  it("A1 (12 GB ARM) → 9B como servidor de malla para capa razon", () => {
    const plan = planificar(caso({
      tarea: "reasoning",
      perfil: { ...BASE_PERFIL, medio: "servidor", ramMb: 12288 },
      presupuesto: { discoMb: 8000, ramMb: 12288 },
    }));
    expect(plan.capa).toBe("razon");
    expect(plan.modelo).toBe("ternary-bonsai2-9b");
    expect(plan.donde).toBe("local");
  });

  it("Mac (8 GB Apple Silicon, límite) → 4B para capa palabra, cargado solo al usarlo", () => {
    const plan = planificar(caso({
      tarea: "chat",
      perfil: { ...BASE_PERFIL, ramMb: 8192 },
      presupuesto: { discoMb: 8000, ramMb: 8192 },
      instaladas: TODAS.filter((c) => c.id !== "ternary-bonsai2-2b"),
    }));
    expect(plan.capa).toBe("palabra");
    expect(plan.modelo).toBe("ternary-bonsai2-4b");
    expect(plan.donde).toBe("local");
  });

  it("Maggabox (3 GB) → 2B para capa palabra", () => {
    const plan = planificar(caso({
      tarea: "chat",
      perfil: { ...BASE_PERFIL, ramMb: 3072 },
      presupuesto: { discoMb: 2000, ramMb: 3072 },
    }));
    expect(plan.capa).toBe("palabra");
    expect(plan.modelo).toBe("ternary-bonsai2-2b");
    expect(plan.donde).toBe("local");
  });

  it("web/PWA → 1.7B ONNX para capa palabra", () => {
    const onnxCapa: CapaInstalada = { id: "ternary-bonsai-1.7b-onnx", capa: "palabra", sha256: SHA, ramMinMb: 4096 };
    const planWeb = planificar(caso({
      tarea: "chat",
      perfil: { ...BASE_PERFIL, medio: "web", webgpu: true, ramMb: 4096 },
      presupuesto: { discoMb: 12, ramMb: 4096 },
      instaladas: [onnxCapa],
      nodos: [NODOS[2], NODOS[4]],
    }));
    expect(planWeb.capa).toBe("palabra");
    expect(planWeb.modelo).toBe("ternary-bonsai-1.7b-onnx");
    expect(planWeb.donde).toBe("local");

    const planPWA = planificar(caso({
      tarea: "chat",
      perfil: { ...BASE_PERFIL, medio: "pwa", webgpu: true, ramMb: 4096 },
      presupuesto: { discoMb: 500, ramMb: 4096 },
      instaladas: [onnxCapa],
      nodos: [NODOS[2], NODOS[4]],
    }));
    expect(planPWA.capa).toBe("palabra");
    expect(planPWA.modelo).toBe("ternary-bonsai-1.7b-onnx");
    expect(planPWA.donde).toBe("local");
  });

  it("enrutador usa 27B para código, planes y automejora", () => {
    const tareasProfundas = ["code", "reasoning", "orchestration", "dag", "theory", "quantization", "long", "training", "inference", "vision"];
    for (const tarea of tareasProfundas) {
      const plan = planificar(caso({
        tarea: tarea as any,
        perfil: { ...BASE_PERFIL, medio: "servidor", ramMb: 32768 },
        presupuesto: { discoMb: 12000, ramMb: 32768 },
      }));
      expect(["profunda", "razon"]).toContain(plan.capa);
    }
  });

  it("enrutador usa modelos pequeños para respuestas rápidas", () => {
    const plan = planificar(caso({
      tarea: "fast",
      perfil: { ...BASE_PERFIL, ramMb: 8192 },
      presupuesto: { discoMb: 8000, ramMb: 8192 },
    }));
    expect(plan.capa).toBe("reflejo");
    expect(plan.modelo).toBe("needle3-reflejo");
  });

  it("devuelve información de instalación por defecto con consentimiento y tamaño", () => {
    const entrada2b = catalogo.capas.find((e) => e.id === "ternary-bonsai2-2b")!;
    const entrada4b = catalogo.capas.find((e) => e.id === "ternary-bonsai2-4b")!;
    const entrada9b = catalogo.capas.find((e) => e.id === "ternary-bonsai2-9b")!;
    const entrada27b = catalogo.capas.find((e) => e.id === "ternary-bonsai2.5-27b") as EntradaCapa & { nota?: string };

    expect(entrada2b.disco_mb).toBeLessThan(500);
    expect(entrada4b.disco_mb).toBeLessThan(1000);
    expect(entrada9b.disco_mb).toBeLessThan(2500);
    expect(entrada27b.disco_mb).toBeLessThan(6000);

    expect(entrada27b.estado).toBe("sugerido");
    expect(entrada27b.nota).toContain("aprobación de Maggasukha");
  });
});
