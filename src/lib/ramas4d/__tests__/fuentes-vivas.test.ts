import { describe, it, expect } from "vitest";
import type { Observador } from "../alcance";
import { crearFuenteSenales, construirNodosSenales, type EntradaSenales } from "../fuentes/senales";
import { crearFuenteIA, construirNodosIA, type EntradaIAFuente } from "../fuentes/ia";
import { crearFuenteCreacion, construirNodosCreacion } from "../fuentes/creacion";
import { crearFuenteMetagenesis, construirNodosMetagenesis } from "../fuentes/metagenesis";
import type { ProyectoCreacion } from "../plantillas/creacion";

const yo: Observador = { id: "yo", contactos: [], grupos: ["g1"], comunidades: [] };
const otro: Observador = { id: "otro", contactos: [], grupos: [], comunidades: [] };
const AHORA = 1_000_000;

describe("fuente de señales y malla", () => {
  const entrada: EntradaSenales = {
    ahora: AHORA,
    neuronas: [
      { id: "n1", nombre: "Mac", plataforma: "macos", online: true, dueno: "yo", medios: ["webrtc"] },
      { id: "n2", nombre: "Móvil", plataforma: "android", online: true, dueno: "yo", medios: [] },
    ],
    faros: [{ id: "f1", hace_ms: 5000, ofreceInternet: true }],
    enlaces: [
      { de: "n1", a: "n2", estado: "conectado", medio: "webrtc" },
      { de: "n1", a: "n2", estado: "fallido", medio: "webrtc" },
    ],
  };

  it("el dueño ve sus neuronas y el enlace vivo; el fallido no dibuja arista", () => {
    const { nodos, aristas } = construirNodosSenales(entrada, yo);
    expect(nodos.has("neu:n1")).toBe(true);
    expect(aristas.filter((a) => a.tipo === "sincroniza")).toHaveLength(1);
  });

  it("lo privado ajeno no aparece, ni como recuento; el faro anónimo sí", () => {
    const { nodos, aristas } = construirNodosSenales(entrada, otro);
    expect([...nodos.keys()].some((id) => id.startsWith("neu:"))).toBe(false);
    expect(nodos.has("faro:f1")).toBe(true);
    expect(nodos.get("faro:f1")?.titulo).toBe("Neurona cercana");
    expect(aristas.every((a) => nodos.has(a.de) && nodos.has(a.a))).toBe(true);
  });

  it("la fuente lee con un cargador simulado", async () => {
    const f = crearFuenteSenales(async () => entrada);
    const { nodos } = await f.leer(yo);
    expect(f.id).toBe("senales");
    expect(nodos.get("medio:webrtc")?.alcance).toBe("publico");
  });
});

describe("fuente de IA", () => {
  const entrada: EntradaIAFuente = {
    ahora: AHORA,
    astraura: { id: "a", titulo: "Astraura", version: "1.58", estado: "online", capacidades: [], t_actividad: AHORA },
    agentes: [
      { id: "ag1", titulo: "Mío", cerebroId: "c", estado: "activo", habilidades: [], conectores: [], t_actividad: AHORA, alcance: "privado", dueno: "yo" },
      { id: "ag2", titulo: "Del grupo", cerebroId: "c", estado: "esperando", habilidades: [], conectores: [], t_actividad: AHORA, alcance: "publico", dueno: "g1" },
    ],
    bots: [{ id: "b1", titulo: "Bot", agentePadreId: "ag1", tarea: "x", estado: "activo", t_inicio: AHORA, t_actividad: AHORA }],
    habilidades: [{ id: "h1", titulo: "Resumir", tipo: "analisis", descripcion: "", agentesQueLaUsan: ["ag1"] }],
    conectores: [{ id: "k1", titulo: "API", tipo: "api", endpoint: "https://secreto.example/v1", agentesQueLoUsan: ["ag2"] }],
    llamadas: [{ de: "ag1", a: "habilidad:h1", tipo: "habilidad", t_inicio: AHORA, estado: "en-curso" }],
  };

  it("el dueño ve su agente, su bot y quién llama a quién", () => {
    const { nodos, aristas } = construirNodosIA(entrada, yo);
    expect(nodos.has("bot:b1")).toBe(true);
    expect(aristas.some((a) => a.de === "agente:ag1" && a.a === "habilidad:h1" && a.intensidad === 1)).toBe(true);
  });

  it("un bot y una habilidad privados ajenos no aparecen para otro observador", () => {
    const { nodos } = construirNodosIA(entrada, otro);
    expect(nodos.has("agente:ag1")).toBe(false);
    expect(nodos.has("bot:b1")).toBe(false);
    expect(nodos.has("habilidad:h1")).toBe(false);
    expect(nodos.has("agente:ag2")).toBe(true);
  });

  it("nunca pone el endpoint en el grafo", () => {
    const { nodos } = construirNodosIA(entrada, yo);
    expect(JSON.stringify([...nodos.values()])).not.toContain("secreto.example");
  });

  it("sin cargador devuelve el universo vacío, no inventa", async () => {
    const { nodos } = await crearFuenteIA().leer(yo);
    expect(nodos.size).toBe(0);
  });
});

describe("fuente de creación", () => {
  const proyecto: ProyectoCreacion = {
    id: "p1", titulo: "Mural", dueno: "yo", alcance: "privado",
    capas: [{ id: "c1", titulo: "Fondo" }, { id: "c2", titulo: "Detalle", padreId: "c1" }],
    recursos: [{ id: "r1", titulo: "Foto", formato: "imagen", ref: "/crear?x=1", capaId: "c2", versionId: "" }],
    versiones: [{ id: "v1", titulo: "v1", padreId: null, ramas: [] }, { id: "v2", titulo: "v2", padreId: "v1", ramas: [] }],
    colaboradores: [{ id: "u2", nombre: "Ana", rol: "editor" }],
  };

  it("arma proyecto → capas → recursos y versiones como variaciones", () => {
    const { nodos, aristas } = construirNodosCreacion([proyecto], yo, AHORA);
    expect(nodos.get("rec:r1")?.formato).toBe("imagen");
    expect(aristas.some((a) => a.de === "capa:c1" && a.a === "capa:c2" && a.tipo === "contiene")).toBe(true);
    expect(aristas.some((a) => a.de === "ver:v1" && a.a === "ver:v2" && a.tipo === "variacion")).toBe(true);
  });

  it("un proyecto privado ajeno no aparece", () => {
    expect(construirNodosCreacion([proyecto], otro, AHORA).nodos.size).toBe(0);
  });

  it("la fuente lee con cargador simulado", async () => {
    const { nodos } = await crearFuenteCreacion(async () => [proyecto]).leer(yo);
    expect(nodos.has("proy:p1")).toBe(true);
  });
});

describe("fuente de MetaGenesis", () => {
  const entrada = {
    olas: [{ id: "o1", titulo: "Ola 1", estado: "en_curso" as const, numero: 1, tareas: ["t1", "t2"] }],
    tareas: [
      { id: "t1", titulo: "Una", estado: "integrada" as const, olaId: "o1", medioId: "mac" },
      { id: "t2", titulo: "Dos", estado: "cola" as const, olaId: "o1", dependeDe: ["t1"] },
    ],
    agentes: [{ id: "a1", nombre: "Escritor", tipo: "escritor" as const, modelo: "m", medioId: "mac", tareaActualId: "t2", tiempoActivoMs: 10 }],
    medios: [{ id: "mac", nombre: "Mac", tipo: "mac" as const, capacidad: 3, agentesActivos: 1, ramDisponibleMb: 100 }],
    suenos: [],
    publicaciones: [{ id: "pb", titulo: "Informe", tipo: "informe" as const, estado: "borrador" as const, fuenteIds: ["o1"], alcance: "privado" as const }],
  };

  it("une olas, tareas, agentes y medios con dependencias", () => {
    const { nodos, aristas } = construirNodosMetagenesis(entrada, otro, AHORA);
    expect(nodos.has("tarea:t2")).toBe(true);
    expect(aristas.some((a) => a.tipo === "prerrequisito" && a.de === "tarea:t1")).toBe(true);
    expect(aristas.some((a) => a.de === "agente:a1" && a.a === "tarea:t2" && a.tipo === "participa")).toBe(true);
  });

  it("una publicación privada del sistema no se ve", () => {
    expect(construirNodosMetagenesis(entrada, otro, AHORA).nodos.has("pub:pb")).toBe(false);
  });

  it("sin cargador no inventa nada: solo el núcleo", async () => {
    const { nodos } = await crearFuenteMetagenesis().leer(yo);
    expect([...nodos.keys()]).toEqual(["mg:nucleo"]);
  });
});
