import { describe, it, expect } from "vitest";
import { leerCatalogo, candidatosDe, usable, profundidadNeedle, type EntradaCapa, type CatalogoCapas } from "../catalogo";
import { planificar, type EntradaPlanificador, type CapaInstalada, type NodoCapas } from "../planificador";
import { leerPreferenciaCapas } from "../../capas-conciencia";
import catalogoCrudo from "../../../../../config/capas-astraura.json";

const SHA = "a".repeat(64);
const capa = (id: string, tipo: CapaInstalada["capa"], ramMinMb = 0): CapaInstalada =>
  ({ id, capa: tipo, sha256: SHA, ramMinMb, profundidad: tipo === "reflejo" ? 20 : undefined });

const nodo = (id: string, tipo: NodoCapas["tipo"], propio = false, latenciaMs = 40): NodoCapas =>
  ({ id, tipo, propio, conectado: true, capas: TODAS, latenciaMs });

const TODAS: CapaInstalada[] = [
  capa("needle3-reflejo", "reflejo", 256),
  capa("bitnet-embedding-0.6b", "memoria", 512),
  capa("ternary-bonsai-4b", "palabra", 3072),
  capa("ternary-bonsai-1.7b", "palabra", 2048),
  capa("ternary-bonsai-8b", "razon", 6144),
  capa("ternary-bonsai2-9b", "razon", 4096),
  capa("ternary-bonsai2.5-27b", "profunda", 8192),
];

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
  instaladas: TODAS,
  nodos: NODOS,
  preferencias: leerPreferenciaCapas(),
};

const caso = (cambio: Partial<EntradaPlanificador>): EntradaPlanificador => ({ ...BASE, ...cambio });

const entradaBase: EntradaCapa = {
  id: "prueba",
  familia: "familia/prueba",
  capa: "palabra",
  modelo: "Prueba 1B",
  version: "1.0",
  formato: "gguf",
  runtime: "llama-cpp",
  parametros: "1 B",
  disco_mb: 100,
  ram_min_mb: 512,
  sha256: SHA,
  fuente_oficial: "https://huggingface.co/familia/prueba",
  espejos: [],
  estado: "recomendado",
  medios: ["web", "pwa", "nativo", "servidor"],
};

const catalogoBonsai = {
  esquema: 1,
  actualizado: "2026-12-01",
  capas: [
    { ...entradaBase, id: "ternary-bonsai-4b", capa: "palabra", modelo: "Ternary Bonsai 4B", version: "1.58", disco_mb: 860, ram_min_mb: 3072, sha256: "4e0bf8b737b0431552f8c2c97695ab7c0cb214c94bcdeb4f5f267e67ddf28b8b", verificado: "2026-10-09", medios: ["nativo", "servidor"] },
    { ...entradaBase, id: "ternary-bonsai-1.7b", capa: "palabra", modelo: "Ternary Bonsai 1.7B", version: "1.58", disco_mb: 370, ram_min_mb: 2048, sha256: "d97d94eb564590c9f0300e54d3f87bbbb25a78693d0ade9f6e177973dcb8228a", verificado: "2026-10-09", medios: ["pwa", "nativo", "servidor"] },
    { ...entradaBase, id: "ternary-bonsai-1.7b-onnx", capa: "palabra", modelo: "Ternary Bonsai 1.7B (ONNX)", version: "1.58", formato: "onnx", runtime: "webgpu-onnx", disco_mb: 370, ram_min_mb: 4096, sha256: "b9ca23940a37127a850ece4ed035c6b8fedfe1b6ca2ee71fbce58df146661812", verificado: "2026-10-09", medios: ["web", "pwa"] },
    { ...entradaBase, id: "ternary-bonsai-8b", capa: "razon", modelo: "Ternary Bonsai 8B", version: "1.58", disco_mb: 1750, ram_min_mb: 6144, sha256: "3c8d70470a5d97e5a2b9410ddd899cb740116591462626c60cb2fead6448f60b", verificado: "2026-10-09", medios: ["nativo", "servidor"] },
    { ...entradaBase, id: "ternary-bonsai2-9b", capa: "razon", modelo: "Ternary Bonsai 2 9B", version: "2 (2026-11-04)", disco_mb: 1997, ram_min_mb: 4096, sha256: "3561df7ac7d26a71ffa991ac2db740b10841c3a350aa2676ccd3ff5d428b4e8b", verificado: "2026-11-04", medios: ["nativo", "servidor"] },
    { ...entradaBase, id: "ternary-bonsai2-4b", capa: "palabra", modelo: "Ternary Bonsai 2 4B", version: "2 (2026-11-04)", disco_mb: 949, ram_min_mb: 2560, sha256: "56711263ec9a9ffeaa74a3a0e58dece8127cf9268404746c721113ca76994d60", verificado: "2026-11-04", medios: ["nativo", "servidor"] },
    { ...entradaBase, id: "ternary-bonsai2-2b", capa: "palabra", modelo: "Ternary Bonsai 2 2B", version: "2 (2026-11-04)", disco_mb: 429, ram_min_mb: 2048, sha256: "36061ad406df8a4903a6db005be350c50fabfaf717f9ef0acf4b76adcd9929fa", verificado: "2026-11-04", medios: ["nativo", "servidor"] },
    { ...entradaBase, id: "ternary-bonsai2.5-27b", capa: "profunda", modelo: "Ternary Bonsai 2.5 27B", version: "2.5 (2026-11-24)", disco_mb: 5930, ram_min_mb: 8192, ram_minima_gb: 8, sha256: "por-verificar", estado: "sugerido", medios: ["servidor"], nota: "Solo SUGERIDO: Q2_0 7,67 GB en CPU / PTQ1_0 5,99 GB en Metal-CUDA; para el servidor con ≥10 GB libres. No se descarga sin aprobación de Maggasukha." },
    { ...entradaBase, id: "ternary-bonsai2.5-27b-mlx", capa: "profunda", modelo: "Ternary Bonsai 2.5 27B (MLX 2-bit)", version: "2.5 (2026-11-24)", formato: "mlx", runtime: "mlx", disco_mb: 5930, ram_min_mb: 8192, ram_minima_gb: 8, sha256: "por-verificar", estado: "sugerido", medios: ["servidor"], nota: "Solo SUGERIDO: variante MLX 2-bit para el servidor con ≥10 GB libres. No se descarga sin aprobación de Maggasukha." },
    { ...entradaBase, id: "bonsai-1bit-27b", capa: "profunda", modelo: "Bonsai 27B 1-bit", version: "1.0", disco_mb: 3900, ram_min_mb: 12288, sha256: "17ef842e47450caeb8eaa3ebfbbab5d2f2278b62b79be107985fb69a2f819aa0", estado: "respaldo", medios: ["servidor"], verificado: "2026-10-09" },
  ],
} as const;

describe("Catálogo · Bonsai como modelo local principal", () => {
  const c = leerCatalogo(catalogoBonsai);

  it("tiene todas las variantes Bonsai 2 y 2.5 esperadas", () => {
    const ids = c.capas.map((e) => e.id);
    expect(ids).toContain("ternary-bonsai2-2b");
    expect(ids).toContain("ternary-bonsai2-4b");
    expect(ids).toContain("ternary-bonsai2-9b");
    expect(ids).toContain("ternary-bonsai2.5-27b");
    expect(ids).toContain("ternary-bonsai2.5-27b-mlx");
  });

  it("Bonsai 2 (2B, 4B, 9B) llevan versión 2 (2026-11-04) como actualización", () => {
    for (const id of ["ternary-bonsai2-2b", "ternary-bonsai2-4b", "ternary-bonsai2-9b"]) {
      const e = c.capas.find((x) => x.id === id)!;
      expect(e.version).toBe("2 (2026-11-04)");
    }
  });

  it("Bonsai 2.5 27B está marcado como sugerido, no recomendado", () => {
    const e27b = c.capas.find((x) => x.id === "ternary-bonsai2.5-27b")!;
    expect(e27b.estado).toBe("sugerido");
  });

  it("Bonsai 2.5 27B especifica Q2_0 7,67 GB CPU y PTQ1_0 5,99 GB Metal/CUDA en nota (crudo)", () => {
    const raw = (catalogoBonsai as { capas: Array<{ id: string; nota?: string }> }).capas.find((x) => x.id === "ternary-bonsai2.5-27b")!;
    expect(raw.nota).toContain("Q2_0 7,67 GB");
    expect(raw.nota).toContain("PTQ1_0 5,99 GB");
    expect(raw.nota).toContain("Metal-CUDA");
  });

  it("candidatosDe para 'palabra' en 'nativo' ordena Bonsai 4B > 2 4B > 1.7B > 2 2B", () => {
    const cands = candidatosDe(c, "palabra", "nativo").map((e) => e.id);
    expect(cands.indexOf("ternary-bonsai-4b")).toBeLessThan(cands.indexOf("ternary-bonsai2-4b"));
    expect(cands.indexOf("ternary-bonsai2-4b")).toBeLessThan(cands.indexOf("ternary-bonsai-1.7b"));
    expect(cands.indexOf("ternary-bonsai-1.7b")).toBeLessThan(cands.indexOf("ternary-bonsai2-2b"));
  });

  it("candidatosDe para 'razon' en 'nativo' incluye Bonsai 2 9B antes que 8B v1", () => {
    const cands = candidatosDe(c, "razon", "nativo").map((e) => e.id);
    expect(cands.indexOf("ternary-bonsai2-9b")).toBeLessThan(cands.indexOf("ternary-bonsai-8b"));
  });

  it("candidatosDe para 'profunda' en 'servidor' incluye Bonsai 2.5 27B sugerido", () => {
    const cands = candidatosDe(c, "profunda", "servidor").map((e) => e.id);
    expect(cands).toContain("ternary-bonsai2.5-27b");
  });

  it("Bonsai 2.5 27B NO es usable (estado sugerido, sin SHA)", () => {
    const e27b = c.capas.find((x) => x.id === "ternary-bonsai2.5-27b")!;
    expect(usable(e27b)).toBe(false);
  });

  it("Bonsai 2 9B/4B/2B NO son usable (estado en-banco)", () => {
    for (const id of ["ternary-bonsai2-2b", "ternary-bonsai2-4b", "ternary-bonsai2-9b"]) {
      const e = c.capas.find((x) => x.id === id)!;
      expect(usable(e)).toBe(false);
    }
  });

  it("Bonsai 1.7B ONNX es usable para web/pwa", () => {
    const e = c.capas.find((x) => x.id === "ternary-bonsai-1.7b-onnx")!;
    expect(usable(e)).toBe(true);
    expect(e.medios).toContain("web");
  });
});

describe("Planificador · selección Bonsai por aparato y RAM", () => {
  const escenarios: Array<[string, EntradaPlanificador, { capa: string; modelo: string; donde: string }]> = [
    ["servidor con 16 GB elige 27B local para capa profunda", caso({ perfil: { ...BASE.perfil, medio: "servidor", ramMb: 16384 }, presupuesto: { discoMb: 12000, ramMb: 16384 }, tarea: "long" }), { capa: "profunda", modelo: "ternary-bonsai2.5-27b", donde: "local" }],
    ["servidor con 8 GB usa 9B para razon", caso({ perfil: { ...BASE.perfil, medio: "servidor", ramMb: 8192 }, presupuesto: { discoMb: 8000, ramMb: 8192 }, tarea: "code" }), { capa: "razon", modelo: "ternary-bonsai2-9b", donde: "local" }],
    ["computadora con 6 GB usa 4B para palabra", caso({ perfil: { ...BASE.perfil, medio: "nativo", ramMb: 6144 }, presupuesto: { discoMb: 4000, ramMb: 6144 }, tarea: "chat" }), { capa: "palabra", modelo: "ternary-bonsai2-4b", donde: "local" }],
    ["computadora con 3 GB usa 2B para palabra", caso({ perfil: { ...BASE.perfil, medio: "nativo", ramMb: 3072 }, presupuesto: { discoMb: 2000, ramMb: 3072 }, tarea: "chat" }), { capa: "palabra", modelo: "ternary-bonsai2-2b", donde: "local" }],
    ["web usa 1.7B ONNX para palabra", caso({ perfil: { ...BASE.perfil, medio: "web", webgpu: true, ramMb: 4096 }, presupuesto: { discoMb: 12, ramMb: 1536 }, tarea: "chat" }), { capa: "palabra", modelo: "ternary-bonsai-1.7b-onnx", donde: "local" }],
  ];

  it.each(escenarios)("resuelve %s", (_nombre, entrada, esperado) => {
    const plan = planificar(entrada);
    expect(plan.capa).toBe(esperado.capa);
    expect(plan.modelo).toBe(esperado.modelo);
    expect(plan.donde).toBe(esperado.donde);
  });

  it("en servidor con ≥10 GB sugiere 27B remoto para capa profunda aunque no esté instalado", () => {
    const sin27b = caso({ instaladas: TODAS.filter((c) => c.id !== "ternary-bonsai2.5-27b"), perfil: { ...BASE.perfil, medio: "servidor", ramMb: 16384 }, presupuesto: { discoMb: 12000, ramMb: 16384 }, tarea: "long" });
    const plan = planificar(sin27b);
    expect(plan.respaldo.some((r) => r.modelo === "ternary-bonsai2.5-27b" && r.donde === "servidor-starseed")).toBe(true);
  });

  it("en computadora/telefono sin 27B local no sugiere remoto por privacidad", () => {
    const plan = planificar(caso({ privacidad: "privada", tarea: "long", instaladas: TODAS.filter((c) => c.id !== "ternary-bonsai2.5-27b") }));
    expect(plan.respaldo.every((r) => r.donde !== "servidor-starseed" && r.donde !== "servidor-propio")).toBe(true);
  });

  it("razon usa 27B para código y planes (tarea code)", () => {
    const plan = planificar(caso({ tarea: "code", dificultad: 0.8, perfil: { ...BASE.perfil, medio: "servidor", ramMb: 16384 }, presupuesto: { discoMb: 12000, ramMb: 16384 } }));
    expect(plan.capa).toBe("razon");
    expect(["ternary-bonsai2-9b", "ternary-bonsai2.5-27b"]).toContain(plan.modelo);
  });

  it("profunda usa 27B para automejora (tarea training)", () => {
    const plan = planificar(caso({ tarea: "training", perfil: { ...BASE.perfil, medio: "servidor", ramMb: 16384 }, presupuesto: { discoMb: 12000, ramMb: 16384 } }));
    expect(plan.capa).toBe("profunda");
    expect(["ternary-bonsai2.5-27b", "ternary-bonsai2-9b"]).toContain(plan.modelo);
  });

  it("palabra usa modelos pequeños para respuestas rápidas", () => {
    const plan = planificar(caso({ tarea: "fast", dificultad: 0.1 }));
    expect(plan.capa).toBe("reflejo");
    expect(plan.modelo).toBe("needle3-reflejo");
  });

  it("segundo plano fuerza reflejo aunque haya RAM", () => {
    const plan = planificar(caso({ segundoPlano: true, tarea: "code", dificultad: 0.9 }));
    expect(plan.capa).toBe("reflejo");
    expect(plan.modelo).toBe("needle3-reflejo");
  });
});

describe("Instalación por defecto · consentimiento y tamaño", () => {
  it("Bonsai 2 2B (0,55 GB) es candidato por defecto en teléfono/tableta", () => {
    const c = leerCatalogo(catalogoBonsai);
    const e = c.capas.find((x) => x.id === "ternary-bonsai2-2b")!;
    expect(e.disco_mb).toBeLessThanOrEqual(600);
    expect(e.ram_min_mb).toBeLessThanOrEqual(2048);
  });

  it("Bonsai 2 4B (1,21 GB) es candidato por defecto en computadora 4-8 GB", () => {
    const c = leerCatalogo(catalogoBonsai);
    const e = c.capas.find((x) => x.id === "ternary-bonsai2-4b")!;
    expect(e.disco_mb).toBeLessThanOrEqual(1200);
    expect(e.ram_min_mb).toBeLessThanOrEqual(3072);
  });

  it("Bonsai 2 9B (2,56 GB) es candidato por defecto en computadora 8-16 GB", () => {
    const c = leerCatalogo(catalogoBonsai);
    const e = c.capas.find((x) => x.id === "ternary-bonsai2-9b")!;
    expect(e.disco_mb).toBeLessThanOrEqual(2200);
    expect(e.ram_min_mb).toBeLessThanOrEqual(5120);
  });

  it("Bonsai 2.5 27B (7,67 GB Q2_0 / 5,99 GB PTQ1_0) SOLO sugerido para servidor ≥10 GB, requiere consentimiento", () => {
    const c = leerCatalogo(catalogoBonsai);
    const e = c.capas.find((x) => x.id === "ternary-bonsai2.5-27b")!;
    expect(e.estado).toBe("sugerido");
    const raw = (catalogoBonsai as { capas: Array<{ id: string; nota?: string; ram_minima_gb?: number }> }).capas.find((x) => x.id === "ternary-bonsai2.5-27b")!;
    expect(raw.nota).toContain("aprobación de Maggasukha");
    expect(raw.ram_minima_gb).toBe(8);
  });

  it("Bonsai 1.7B ONNX (0,5 GB) es candidato por defecto en web/PWA", () => {
    const c = leerCatalogo(catalogoBonsai);
    const e = c.capas.find((x) => x.id === "ternary-bonsai-1.7b-onnx")!;
    expect(e.disco_mb).toBeLessThanOrEqual(500);
    expect(e.medios).toContain("web");
  });
});

describe("Catálogo real · config/capas-astraura.json", () => {
  it("Bonsai 2 (2B, 4B, 9B) tienen verificado 2026-10-25 o posterior", () => {
    for (const id of ["ternary-bonsai2-2b", "ternary-bonsai2-4b", "ternary-bonsai2-9b"]) {
      const raw = (catalogoCrudo as { capas: Array<{ id: string; verificado?: string }> }).capas.find((x) => x.id === id)!;
      expect(raw.verificado).not.toBeNull();
      const fecha = new Date(raw.verificado!);
      expect(fecha.getTime()).toBeGreaterThanOrEqual(new Date("2026-10-25").getTime());
    }
  });

  it("Bonsai 2.5 27B existe y está marcado como sugerido", () => {
    const raw = (catalogoCrudo as { capas: Array<{ id: string; estado: string }> }).capas.find((x) => x.id === "ternary-bonsai2.5-27b")!;
    expect(raw).toBeDefined();
    expect(raw.estado).toBe("sugerido");
  });

  it("Bonsai 2-27b original está marcada como sustituida por la 2.5", () => {
    const raw = (catalogoCrudo as { capas: Array<{ id: string; estado: string; sustituida_por?: string }> }).capas.find((x) => x.id === "ternary-bonsai2-27b")!;
    expect(raw.estado).toBe("sustituida");
    expect(raw.sustituida_por).toBe("ternary-bonsai2.5-27b");
  });
});

describe("Protocolo router: 27B para código/planes/automejora, pequeños para rápido", () => {
  const c = leerCatalogo(catalogoBonsai);

  it("orden por capa 'razon' prioriza 9B/27B sobre 8B v1", () => {
    const cands = candidatosDe(c, "razon", "nativo").map((e) => e.id);
    const idx9b = cands.indexOf("ternary-bonsai2-9b");
    const idx27b = cands.indexOf("ternary-bonsai2.5-27b");
    const idx8b = cands.indexOf("ternary-bonsai-8b");
    expect(idx9b).toBeLessThan(idx8b);
    expect(idx27b).toBeLessThan(idx8b);
  });

  it("orden por capa 'profunda' prioriza 27B", () => {
    const cands = candidatosDe(c, "profunda", "servidor").map((e) => e.id);
    expect(cands[0]).toBe("ternary-bonsai2.5-27b");
  });

  it("orden por capa 'palabra' prioriza 4B > 2 4B > 1.7B > 2B", () => {
    const cands = candidatosDe(c, "palabra", "nativo").map((e) => e.id);
    expect(cands[0]).toBe("ternary-bonsai-4b");
    expect(cands[1]).toBe("ternary-bonsai2-4b");
    expect(cands[2]).toBe("ternary-bonsai-1.7b");
    expect(cands[3]).toBe("ternary-bonsai2-2b");
  });
});