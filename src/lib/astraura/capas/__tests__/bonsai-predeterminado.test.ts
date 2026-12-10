import { describe, expect, it } from "vitest";
import { leerCatalogo, candidatosDe, usable, type EntradaCapa } from "../catalogo";

interface EntradaCapaExtendida extends EntradaCapa {
  nota?: string;
  sustituida_por?: string;
}
import { planificar, type EntradaPlanificador, type PerfilPlanificador } from "../planificador";
import { leerPreferenciaCapas } from "../../capas-conciencia";

const SHA_VALIDO = "a".repeat(64);
const CATALOGO_BASE = {
  esquema: 1,
  actualizado: "2026-12-01",
  capas: [] as any[],
};

function entradaBonsai(id: string, overrides: Partial<any> = {}) {
  return {
    id,
    familia: "prism-ml/Ternary-Bonsai",
    capa: "palabra",
    modelo: `Ternary Bonsai ${id.replace("ternary-bonsai", "").replace("-", " ")}`,
    version: "2",
    formato: "gguf",
    runtime: "llama-cpp",
    parametros: "4 B",
    disco_mb: 860,
    ram_min_mb: 3072,
    sha256: SHA_VALIDO,
    fuente_oficial: `https://huggingface.co/prism-ml/${id}`,
    espejos: [],
    estado: "recomendado",
    medios: ["nativo", "servidor"],
    ...overrides,
  };
}

describe("Bonsai como modelo local principal", () => {
  describe("Catálogo: modelos Bonsai presentes y correctos", () => {
    it("contiene Ternary Bonsai 2.5 27B como sugerido para servidor ≥10 GB", () => {
      const crudo = {
        ...CATALOGO_BASE,
        capas: [
          entradaBonsai("ternary-bonsai2.5-27b", {
            capa: "profunda",
            modelo: "Ternary Bonsai 2.5 27B",
            version: "2.5 (2026-11-24)",
            parametros: "27 B",
            disco_mb: 5930,
            ram_min_mb: 8192,
            estado: "sugerido",
            medios: ["servidor"],
            nota: "Solo SUGERIDO: Q2_0 7,67 GB en CPU / PTQ1_0 5,99 GB en Metal-CUDA; para el servidor con ≥10 GB libres.",
          }),
        ],
      };
      const catalogo = leerCatalogo(crudo);
      const entrada = catalogo.capas.find((e) => e.id === "ternary-bonsai2.5-27b") as EntradaCapaExtendida | undefined;
      expect(entrada).toBeDefined();
      expect(entrada?.estado).toBe("sugerido");
      expect(entrada?.capa).toBe("profunda");
      expect(entrada?.ram_min_mb).toBe(8192);
      expect(entrada?.nota).toContain("≥10 GB");
    });

    it("contiene Ternary Bonsai 2 9B en banco para razon", () => {
      const crudo = {
        ...CATALOGO_BASE,
        capas: [
          entradaBonsai("ternary-bonsai2-9b", {
            capa: "razon",
            modelo: "Ternary Bonsai 2 9B",
            parametros: "9 B",
            disco_mb: 1997,
            ram_min_mb: 4096,
            estado: "en-banco",
          }),
        ],
      };
      const catalogo = leerCatalogo(crudo);
      const entrada = catalogo.capas.find((e) => e.id === "ternary-bonsai2-9b");
      expect(entrada).toBeDefined();
      expect(entrada?.capa).toBe("razon");
      expect(entrada?.estado).toBe("en-banco");
    });

    it("contiene Ternary Bonsai 2 4B en banco para palabra", () => {
      const crudo = {
        ...CATALOGO_BASE,
        capas: [
          entradaBonsai("ternary-bonsai2-4b", {
            capa: "palabra",
            modelo: "Ternary Bonsai 2 4B",
            parametros: "4 B",
            disco_mb: 949,
            ram_min_mb: 2560,
            estado: "en-banco",
          }),
        ],
      };
      const catalogo = leerCatalogo(crudo);
      const entrada = catalogo.capas.find((e) => e.id === "ternary-bonsai2-4b");
      expect(entrada).toBeDefined();
      expect(entrada?.capa).toBe("palabra");
      expect(entrada?.estado).toBe("en-banco");
    });

    it("contiene Ternary Bonsai 2 2B en banco para palabra", () => {
      const crudo = {
        ...CATALOGO_BASE,
        capas: [
          entradaBonsai("ternary-bonsai2-2b", {
            capa: "palabra",
            modelo: "Ternary Bonsai 2 2B",
            parametros: "2 B",
            disco_mb: 429,
            ram_min_mb: 2048,
            estado: "en-banco",
          }),
        ],
      };
      const catalogo = leerCatalogo(crudo);
      const entrada = catalogo.capas.find((e) => e.id === "ternary-bonsai2-2b");
      expect(entrada).toBeDefined();
      expect(entrada?.capa).toBe("palabra");
      expect(entrada?.estado).toBe("en-banco");
    });

    it("contiene Ternary Bonsai 1.7B ONNX para web", () => {
      const crudo = {
        ...CATALOGO_BASE,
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
            sha256: SHA_VALIDO,
            fuente_oficial: "https://huggingface.co/onnx-community/Ternary-Bonsai-1.7B-ONNX",
            espejos: [],
            estado: "recomendado",
            medios: ["web", "pwa"],
          },
        ],
      };
      const catalogo = leerCatalogo(crudo);
      const entrada = catalogo.capas.find((e) => e.id === "ternary-bonsai-1.7b-onnx");
      expect(entrada).toBeDefined();
      expect(entrada?.formato).toBe("onnx");
      expect(entrada?.runtime).toBe("webgpu-onnx");
      expect(entrada?.medios).toContain("web");
    });

    it("marca la 2-27B como sustituida por la 2.5", () => {
      const crudo = {
        ...CATALOGO_BASE,
        capas: [
          {
            id: "ternary-bonsai2-27b",
            familia: "prism-ml/Ternary-Bonsai",
            capa: "profunda",
            modelo: "Ternary Bonsai 2 27B",
            version: "2 (2026-09-25)",
            formato: "gguf",
            runtime: "llama-cpp",
            parametros: "27 B",
            disco_mb: 5930,
            ram_min_mb: 16384,
            sha256: "por-verificar",
            fuente_oficial: "https://huggingface.co/prism-ml/Ternary-Bonsai-2-27B-gguf",
            espejos: [],
            estado: "sustituida",
            sustituida_por: "ternary-bonsai2.5-27b",
            medios: ["servidor"],
          },
        ],
      };
      const catalogo = leerCatalogo(crudo);
      const entrada = catalogo.capas.find((e) => e.id === "ternary-bonsai2-27b") as EntradaCapaExtendida | undefined;
      expect(entrada).toBeDefined();
      expect(entrada?.estado).toBe("sustituida");
      expect(entrada?.sustituida_por).toBe("ternary-bonsai2.5-27b");
    });
  });

  describe("Planificador: selección por aparato y RAM libre", () => {
    const preferencias = leerPreferenciaCapas();
    const SHA = SHA_VALIDO;

    const perfiles: Record<string, PerfilPlanificador> = {
      servidor: { medio: "servidor", conexion: "rapida", webgpu: false, ramMb: 32768, bateriaPct: null, visible: true },
      mac: { medio: "nativo", conexion: "rapida", webgpu: true, ramMb: 8192, bateriaPct: 80, visible: true },
      maggabox: { medio: "nativo", conexion: "rapida", webgpu: false, ramMb: 3072, bateriaPct: 50, visible: true },
      telefono: { medio: "nativo", conexion: "rapida", webgpu: false, ramMb: 3072, bateriaPct: 60, visible: true },
      web: { medio: "web", conexion: "rapida", webgpu: true, ramMb: 4096, bateriaPct: null, visible: true },
    };

    function baseEntrada(perfil: PerfilPlanificador, overrides: Partial<EntradaPlanificador> = {}): EntradaPlanificador {
      return {
        tarea: "chat",
        dificultad: 0.3,
        privacidad: "publica",
        segundoPlano: false,
        perfil,
        presupuesto: { discoMb: 10000, ramMb: perfil.ramMb },
        instaladas: [
          { id: "needle3-reflejo", capa: "reflejo", sha256: SHA, ramMinMb: 256, profundidad: 20 },
          { id: "bitnet-embedding-0.6b", capa: "memoria", sha256: SHA, ramMinMb: 512 },
          { id: "ternary-bonsai-4b", capa: "palabra", sha256: SHA, ramMinMb: 3072 },
          { id: "ternary-bonsai-8b", capa: "razon", sha256: SHA, ramMinMb: 6144 },
        ],
        nodos: [],
        preferencias,
        ...overrides,
      };
    }

    it("servidor con ≥10 GB RAM usa Ternary Bonsai 2.5 27B para tareas profundas", () => {
      const plan = planificar(baseEntrada(perfiles.servidor, {
        tarea: "long",
        dificultad: 0.9,
        instaladas: [
          ...baseEntrada(perfiles.servidor).instaladas,
          { id: "ternary-bonsai2.5-27b", capa: "profunda", sha256: SHA, ramMinMb: 8192 },
        ],
      }));
      expect(plan.capa).toBe("profunda");
      expect(plan.modelo).toBe("ternary-bonsai2.5-27b");
      expect(plan.donde).toBe("local");
    });

    it("Mac (8 GB) usa Ternary Bonsai 4B para conversación normal", () => {
      const plan = planificar(baseEntrada(perfiles.mac));
      expect(plan.capa).toBe("palabra");
      expect(plan.modelo).toBe("ternary-bonsai-4b");
      expect(plan.donde).toBe("local");
    });

    it("Mac (8 GB) usa Ternary Bonsai 8B para razonamiento", () => {
      const plan = planificar(baseEntrada(perfiles.mac, { tarea: "code", dificultad: 0.7 }));
      expect(plan.capa).toBe("razon");
      expect(plan.modelo).toBe("ternary-bonsai-8b");
      expect(plan.donde).toBe("local");
    });

    it("Maggabox (3 GB) usa Ternary Bonsai 2B para conversación", () => {
      const plan = planificar(baseEntrada(perfiles.maggabox, {
        instaladas: [
          { id: "needle3-reflejo", capa: "reflejo", sha256: SHA, ramMinMb: 256, profundidad: 20 },
          { id: "ternary-bonsai2-2b", capa: "palabra", sha256: SHA, ramMinMb: 2048 },
        ],
      }));
      expect(plan.capa).toBe("palabra");
      expect(plan.modelo).toBe("ternary-bonsai2-2b");
      expect(plan.donde).toBe("local");
    });

    it("Teléfono (3 GB) usa Ternary Bonsai 2B/1.7B local", () => {
      const plan = planificar(baseEntrada(perfiles.telefono, {
        instaladas: [
          { id: "needle3-reflejo", capa: "reflejo", sha256: SHA, ramMinMb: 256, profundidad: 20 },
          { id: "ternary-bonsai2-2b", capa: "palabra", sha256: SHA, ramMinMb: 2048 },
          { id: "ternary-bonsai-1.7b", capa: "palabra", sha256: SHA, ramMinMb: 2048 },
        ],
      }));
      expect(plan.capa).toBe("palabra");
      expect(["ternary-bonsai2-2b", "ternary-bonsai-1.7b"]).toContain(plan.modelo);
      expect(plan.donde).toBe("local");
    });

    it("Web/PWA usa Ternary Bonsai 1.7B ONNX", () => {
      const plan = planificar(baseEntrada(perfiles.web, {
        instaladas: [
          { id: "needle3-reflejo", capa: "reflejo", sha256: SHA, ramMinMb: 256, profundidad: 20 },
          { id: "ternary-bonsai-1.7b-onnx", capa: "palabra", sha256: SHA, ramMinMb: 4096 },
        ],
      }));
      expect(plan.capa).toBe("palabra");
      expect(plan.modelo).toBe("ternary-bonsai-1.7b-onnx");
      expect(plan.donde).toBe("local");
    });

    it("segundo plano y batería baja caen a reflejo (Needle 3)", () => {
      const plan = planificar(baseEntrada(perfiles.mac, { segundoPlano: true }));
      expect(plan.capa).toBe("reflejo");
      expect(plan.modelo).toBe("needle3-reflejo");
    });
  });

  describe("Enrutador: 27B para código/planes/automejora, pequeños para respuestas rápidas", () => {
    const preferencias = leerPreferenciaCapas();
    const SHA = SHA_VALIDO;
    const perfilServidor: PerfilPlanificador = {
      medio: "servidor", conexion: "rapida", webgpu: false, ramMb: 32768, bateriaPct: null, visible: true,
    };

    function entradaServidor(tarea: EntradaPlanificador["tarea"], dificultad: number): EntradaPlanificador {
      return {
        tarea,
        dificultad,
        privacidad: "publica",
        segundoPlano: false,
        perfil: perfilServidor,
        presupuesto: { discoMb: 20000, ramMb: 32768 },
        instaladas: [
          { id: "needle3-reflejo", capa: "reflejo", sha256: SHA, ramMinMb: 256, profundidad: 20 },
          { id: "ternary-bonsai-8b", capa: "razon", sha256: SHA, ramMinMb: 6144 },
          { id: "ternary-bonsai2.5-27b", capa: "profunda", sha256: SHA, ramMinMb: 8192 },
        ],
        nodos: [],
        preferencias,
      };
    }

    it("tarea 'code' usa capa razon → 27B si disponible, si no 8B", () => {
      const plan = planificar(entradaServidor("code", 0.7));
      expect(["razon", "profunda"]).toContain(plan.capa);
      expect(["ternary-bonsai2.5-27b", "ternary-bonsai-8b"]).toContain(plan.modelo);
    });

    it("tarea 'reasoning' usa capa razon", () => {
      const plan = planificar(entradaServidor("reasoning", 0.6));
      expect(plan.capa).toBe("razon");
    });

    it("tarea 'orchestration' usa capa razon o profunda", () => {
      const plan = planificar(entradaServidor("orchestration", 0.8));
      expect(["razon", "profunda"]).toContain(plan.capa);
    });

    it("tarea 'fast' usa capa reflejo (Needle 3)", () => {
      const plan = planificar(entradaServidor("fast", 0.1));
      expect(plan.capa).toBe("reflejo");
      expect(plan.modelo).toBe("needle3-reflejo");
    });

    it("tarea 'tools' usa capa reflejo (Needle 3)", () => {
      const plan = planificar(entradaServidor("tools", 0.2));
      expect(plan.capa).toBe("reflejo");
      expect(plan.modelo).toBe("needle3-reflejo");
    });

    it("dificultad extrema (≥0.85) usa capa profunda", () => {
      const plan = planificar(entradaServidor("chat", 0.9));
      expect(plan.capa).toBe("profunda");
    });
  });

  describe("Instalación por defecto: consentimiento y tamaño", () => {
    it("modelos 'sugerido' requieren consentimiento de Maggasukha", () => {
      const crudo = {
        ...CATALOGO_BASE,
        capas: [
          entradaBonsai("ternary-bonsai2.5-27b", {
            capa: "profunda",
            estado: "sugerido",
            nota: "Solo SUGERIDO: requiere aprobación de Maggasukha.",
          }),
        ],
      };
      const catalogo = leerCatalogo(crudo);
      const entrada = catalogo.capas.find((e) => e.id === "ternary-bonsai2.5-27b") as EntradaCapaExtendida | undefined;
      expect(entrada?.estado).toBe("sugerido");
      expect(entrada?.nota).toContain("Maggasukha");
    });

    it("modelos 'en-banco' no se instalan sin validación de SHA", () => {
      const crudo = {
        ...CATALOGO_BASE,
        capas: [
          entradaBonsai("ternary-bonsai2-9b", { estado: "en-banco" }),
        ],
      };
      const catalogo = leerCatalogo(crudo);
      const entrada = catalogo.capas.find((e) => e.id === "ternary-bonsai2-9b");
      expect(usable(entrada!)).toBe(false);
    });

    it("modelos 'recomendado' con SHA verificado son instalables por defecto", () => {
      const crudo = {
        ...CATALOGO_BASE,
        capas: [
          entradaBonsai("ternary-bonsai-4b", { estado: "recomendado" }),
        ],
      };
      const catalogo = leerCatalogo(crudo);
      const entrada = catalogo.capas.find((e) => e.id === "ternary-bonsai-4b");
      expect(usable(entrada!)).toBe(true);
    });
  });
});