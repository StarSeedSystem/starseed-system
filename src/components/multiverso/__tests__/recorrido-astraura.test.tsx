import { describe, it, expect } from "vitest";
import { anadirArista, anadirNodo, crearGrafo, type Nodo } from "@/lib/ramas4d/modelo";
import { PLANTILLAS_ESPECIALIZADAS, nodoDePlantilla, obtenerPlantillaEspecializada } from "@/lib/ramas4d/plantillas/todas";
import { MAX_PARADAS, elegirParadas, gradoDe, mensajesRecorrido, parsearTextos } from "../recorrido-astraura";

function nodo(id: string, tipo: Nodo["tipo"], peso: number, capas: string[] = ["ia"]): Nodo {
  return { id, tipo, titulo: `T-${id}`, formato: "texto", ref: `/x/${id}`, alcance: "publico", dueno: "u", capas, t_creado: 1, t_actividad: 2, peso, etiquetas: [] };
}

function galaxia() {
  const g = crearGrafo();
  anadirNodo(g, nodo("a", "agente", 5));
  anadirNodo(g, nodo("b", "agente", 9));
  anadirNodo(g, nodo("c", "bot", 1));
  anadirNodo(g, nodo("d", "habilidad", 3));
  anadirArista(g, { de: "a", a: "b", tipo: "usa", t: 1, intensidad: 1 });
  anadirArista(g, { de: "b", a: "c", tipo: "usa", t: 1, intensidad: 1 });
  return g;
}

describe("recorrido de Astraura", () => {
  it("cuenta los vínculos de un nodo", () => {
    expect(gradoDe(galaxia(), "b")).toBe(2);
    expect(gradoDe(galaxia(), "d")).toBe(0);
  });

  it("elige un cuerpo de cada tipo antes de repetir tipo, y respeta el tope", () => {
    const paradas = elegirParadas(galaxia());
    expect(paradas.map((p) => p.nodoId)).toEqual(["b", "d", "c", "a"]);
    expect(elegirParadas(galaxia(), 2)).toHaveLength(2);
    const grande = crearGrafo();
    for (let i = 0; i < 30; i++) anadirNodo(grande, nodo(`n${i}`, "agente", i));
    expect(elegirParadas(grande)).toHaveLength(MAX_PARADAS);
  });

  it("el grafo vacío no tiene paradas", () => {
    expect(elegirParadas(crearGrafo())).toEqual([]);
  });

  it("la descripción base nombra título y vínculos, sin inventar contenido", () => {
    const [primera] = elegirParadas(galaxia());
    expect(primera.base).toContain("T-b");
    expect(primera.base).toContain("2 vínculos");
  });

  it("el mensaje a la IA lleva solo títulos y recuentos, numerados", () => {
    const msgs = mensajesRecorrido(elegirParadas(galaxia()));
    const texto = msgs.map((m) => m.content).join("\n");
    expect(msgs[0].role).toBe("system");
    expect(texto).toContain("1. T-b");
    expect(texto).not.toContain("/x/");
  });

  it("parsea textos por número y deja en null lo que falte", () => {
    const r = parsearTextos("1|Primera idea.\n3| Tercera idea.\nbasura", 3);
    expect(r).toEqual(["Primera idea.", null, "Tercera idea."]);
    expect(parsearTextos("", 2)).toEqual([null, null]);
  });
});

describe("plantillas especializadas del Multiverso", () => {
  it("registra política, cultura, IA, creación y MetaGenesis", () => {
    expect(PLANTILLAS_ESPECIALIZADAS.map((p) => p.id)).toEqual(["politica", "cultura", "ia", "creacion", "metagenesis"]);
    expect(obtenerPlantillaEspecializada("ia")?.titulo).toBe("IA");
    expect(obtenerPlantillaEspecializada("nada")).toBeUndefined();
  });

  it("clasifica nodos por capa o por tipo", () => {
    const ia = obtenerPlantillaEspecializada("ia")!;
    const politica = obtenerPlantillaEspecializada("politica")!;
    expect(nodoDePlantilla(nodo("x", "agente", 1, []), ia)).toBe(true);
    expect(nodoDePlantilla(nodo("y", "propuesta", 1, ["gobierno", "grupo"]), politica)).toBe(true);
    expect(nodoDePlantilla(nodo("z", "cerebro", 1, ["cerebros"]), ia)).toBe(false);
  });
});
