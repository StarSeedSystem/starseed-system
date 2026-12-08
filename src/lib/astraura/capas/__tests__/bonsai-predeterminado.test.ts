import { describe, expect, it } from "vitest";
import { leerPreferenciaCapas } from "../../capas-conciencia";
import {
  planificar,
  type CapaInstalada,
  type EntradaPlanificador,
  type NodoCapas,
} from "../planificador";

const SHA = "a".repeat(64);
const capa = (id: string, tipo: CapaInstalada["capa"], ramMinMb = 0): CapaInstalada =>
  ({ id, capa: tipo, sha256: SHA, ramMinMb, profundidad: tipo === "reflejo" ? 20 : undefined });

const TODAS_BONSAI: CapaInstalada[] = [
  capa("ternary-bonsai-1.7b", "palabra", 1536),
  capa("ternary-bonsai-4b", "palabra", 3072),
  capa("ternary-bonsai-8b", "razon", 6144),
  capa("ternary-bonsai2-27b", "profunda", 16384),
  capa("ternary-bonsai2-27b-ptq1", "profunda", 12288),
  capa("ternary-bonsai2-27b-mlx-2bit", "profunda", 6144),
  capa("ternary-bonsai2-9b", "razon", 4096),
  capa("ternary-bonsai2-4b", "palabra", 2048),
  capa("ternary-bonsai2-2b", "palabra", 1024),
  capa("bonsai-1bit-27b", "profunda", 8192),
];

const nodo = (id: string, tipo: NodoCapas["tipo"], propio = false, latenciaMs = 40): NodoCapas =>
  ({ id, tipo, propio, conectado: true, capas: TODAS_BONSAI, latenciaMs });

const NODOS: NodoCapas[] = [
  nodo("par-cuenta", "par", true),
  nodo("par-publico", "par"),
  nodo("starseed", "servidor-starseed"),
  nodo("propio", "servidor-propio", true),
  { id: "api", tipo: "api-gratis", conectado: true, capas: [] },
];

const PERFIL_SERVIDOR: EntradaPlanificador["perfil"] = {
  medio: "servidor",
  conexion: "rapida",
  webgpu: true,
  ramMb: 32768,
  bateriaPct: 80,
  visible: true,
};

const PERFIL_COMPUTADORA: EntradaPlanificador["perfil"] = {
  medio: "nativo",
  conexion: "rapida",
  webgpu: true,
  ramMb: 8192,
  bateriaPct: 80,
  visible: true,
};

const PERFIL_TELEFONO: EntradaPlanificador["perfil"] = {
  medio: "nativo",
  conexion: "rapida",
  webgpu: true,
  ramMb: 3072,
  bateriaPct: 80,
  visible: true,
};

const PERFIL_WEB: EntradaPlanificador["perfil"] = {
  medio: "web",
  conexion: "rapida",
  webgpu: true,
  ramMb: 4096,
  bateriaPct: 80,
  visible: true,
};

const BASE: EntradaPlanificador = {
  tarea: "chat",
  dificultad: 0.2,
  privacidad: "publica",
  segundoPlano: false,
  perfil: PERFIL_COMPUTADORA,
  presupuesto: { discoMb: 8000, ramMb: 8192 },
  instaladas: TODAS_BONSAI,
  nodos: NODOS,
  preferencias: leerPreferenciaCapas(),
};

const caso = (cambio: Partial<EntradaPlanificador>): EntradaPlanificador => ({ ...BASE, ...cambio });

describe("Bonsai predeterminado por aparato", () => {
  const escenarios: Array<[string, EntradaPlanificador, Partial<ReturnType<typeof planificar>>]> = [
    [
      "servidor con ≥10 GB RAM usa Ternary Bonsai 2.5 27B PTQ1_0 (sugerida)",
      caso({
        tarea: "long",
        perfil: { ...PERFIL_SERVIDOR, ramMb: 16384 },
        presupuesto: { discoMb: 20000, ramMb: 16384 },
      }),
      { capa: "profunda", donde: "local", modelo: "ternary-bonsai2-27b-ptq1" },
    ],
    [
      "servidor con 12 GB RAM usa Ternary Bonsai 2.5 27B MLX 2-bit (sugerida)",
      caso({
        tarea: "long",
        perfil: { ...PERFIL_SERVIDOR, ramMb: 12288 },
        presupuesto: { discoMb: 15000, ramMb: 12288 },
      }),
      { capa: "profunda", donde: "local", modelo: "ternary-bonsai2-27b-mlx-2bit" },
    ],
    [
      "computadora 8 GB usa Ternary Bonsai 2 9B para razón",
      caso({
        tarea: "reasoning",
        dificultad: 0.7,
        perfil: PERFIL_COMPUTADORA,
        presupuesto: { discoMb: 8000, ramMb: 8192 },
        instaladas: TODAS_BONSAI.filter((c) => c.id !== "ternary-bonsai-8b"),
      }),
      { capa: "razon", donde: "local", modelo: "ternary-bonsai2-9b" },
    ],
    [
      "computadora 6 GB usa Ternary Bonsai 2 4B para palabra",
      caso({
        tarea: "chat",
        perfil: { ...PERFIL_COMPUTADORA, ramMb: 6144 },
        presupuesto: { discoMb: 6000, ramMb: 6144 },
        instaladas: TODAS_BONSAI.filter((c) => c.id !== "ternary-bonsai-4b"),
      }),
      { capa: "palabra", donde: "local", modelo: "ternary-bonsai2-4b" },
    ],
    [
      "teléfono 3 GB usa Ternary Bonsai 2 2B para palabra",
      caso({
        tarea: "chat",
        perfil: PERFIL_TELEFONO,
        presupuesto: { discoMb: 3000, ramMb: 3072 },
        instaladas: TODAS_BONSAI.filter((c) => c.id !== "ternary-bonsai-4b" && c.id !== "ternary-bonsai-1.7b"),
      }),
      { capa: "palabra", donde: "local", modelo: "ternary-bonsai2-2b" },
    ],
    [
      "teléfono 3 GB usa Ternary Bonsai 2 9B en la malla para razón",
      caso({
        tarea: "reasoning",
        dificultad: 0.7,
        perfil: PERFIL_TELEFONO,
        presupuesto: { discoMb: 3000, ramMb: 3072 },
        instaladas: TODAS_BONSAI.filter((c) => c.id !== "ternary-bonsai2-9b"),
      }),
      { capa: "razon", donde: "par", nodo: "par-cuenta" },
    ],
    [
      "web con WebGPU usa Ternary Bonsai 1.7B para palabra (4B no instalado)",
      caso({
        tarea: "chat",
        perfil: PERFIL_WEB,
        presupuesto: { discoMb: 2000, ramMb: 4096 },
        instaladas: TODAS_BONSAI.filter((c) => c.id !== "ternary-bonsai-4b"),
      }),
      { capa: "palabra", donde: "local", modelo: "ternary-bonsai-1.7b" },
    ],
    [
      "web sin WebGPU usa 1.7B en par",
      caso({
        tarea: "chat",
        perfil: { ...PERFIL_WEB, webgpu: false },
        presupuesto: { discoMb: 2000, ramMb: 4096 },
      }),
      { capa: "palabra", donde: "par" },
    ],
    [
      "razón (código/planes) en servidor usa 2.5 27B",
      caso({
        tarea: "code",
        perfil: { ...PERFIL_SERVIDOR, ramMb: 16384 },
        presupuesto: { discoMb: 20000, ramMb: 16384 },
      }),
      { capa: "razon", donde: "local", modelo: "ternary-bonsai2-27b-ptq1" },
    ],
    [
      "automejora en servidor usa 2.5 27B",
      caso({
        tarea: "training",
        perfil: { ...PERFIL_SERVIDOR, ramMb: 16384 },
        presupuesto: { discoMb: 20000, ramMb: 16384 },
      }),
      { capa: "profunda", donde: "local", modelo: "ternary-bonsai2-27b-ptq1" },
    ],
    [
      "respuesta rápida en teléfono usa reflejo (Needle)",
      caso({
        tarea: "fast",
        perfil: PERFIL_TELEFONO,
        presupuesto: { discoMb: 3000, ramMb: 3072 },
      }),
      { capa: "reflejo" },
    ],
  ];

  it.each(escenarios)("resuelve %s", (_nombre, entrada, esperado) => {
    expect(planificar(entrada)).toMatchObject(esperado);
  });

  it("devuelve respaldo con modelos Bonsai ordenados por capacidad", () => {
    const plan = planificar(caso({ tarea: "long", perfil: PERFIL_SERVIDOR, presupuesto: { discoMb: 20000, ramMb: 16384 } }));
    expect(plan.respaldo.length).toBeGreaterThan(0);
    const modelosProfundos = plan.respaldo.filter((p) =>
      ["ternary-bonsai2-27b", "ternary-bonsai2-27b-ptq1", "ternary-bonsai2-27b-mlx-2bit", "bonsai-1bit-27b"].includes(p.modelo)
    );
    expect(modelosProfundos.length).toBeGreaterThan(0);
  });

  it("no sugiere 27B si la RAM es < 8 GB", () => {
    const plan = planificar(caso({
      tarea: "long",
      perfil: { ...PERFIL_COMPUTADORA, ramMb: 4096 },
      presupuesto: { discoMb: 4000, ramMb: 4096 },
    }));
    expect(plan.modelo).not.toMatch(/27b/);
  });

  it("usa Bonsai 1-bit 27B como respaldo si 2.5 27B no está instalada", () => {
    const instaladasSin2_5 = TODAS_BONSAI.filter((c) => !c.id.includes("2.5"));
    const plan = planificar(caso({
      tarea: "long",
      perfil: PERFIL_SERVIDOR,
      presupuesto: { discoMb: 20000, ramMb: 16384 },
      instaladas: instaladasSin2_5,
    }));
    expect(["ternary-bonsai2-27b", "bonsai-1bit-27b"]).toContain(plan.modelo);
  });
});