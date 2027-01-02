/**
 * Tests de `validarCola` (colas del Diseñador de olas de Genesis).
 * Casos: cola válida, nombre inválido, ids repetidos, dependencia inexistente y ciclos.
 */
import { describe, it, expect } from "vitest";
import { validarCola, motivoNoNube, TOPE_TAREAS_COLA_REVISION, TOPE_ARCHIVOS_REVISION } from "../mando/colas";

/** Prompt de relleno válido (40 caracteres: pasa el mínimo de 20). */
const PROMPT = "x".repeat(40);

describe("validarCola", () => {
  it("acepta una cola válida y la normaliza", () => {
    const { errores, tareas } = validarCola("242-prueba", [
      { id: "A1", titulo: "t", prompt: PROMPT, archivos: [], depende: [] },
    ]);
    expect(errores).toEqual([]);
    expect(tareas).toHaveLength(1);
    const t = tareas[0];
    expect(t.id).toBe("A1");
    expect(t.titulo).toBe("t");
    expect(t.prompt).toBe(PROMPT);
    expect(t.archivos).toEqual([]);
    expect(t.depende).toEqual([]);
    // La ola deriva del nombre de la cola
    expect(t.ola).toBe("Ola 242 · prueba");
  });

  it("rechaza un nombre que no cumple el patrón", () => {
    const { errores } = validarCola("Malo", [
      { id: "A1", titulo: "t", prompt: PROMPT, archivos: [], depende: [] },
    ]);
    expect(errores.length).toBeGreaterThan(0);
    expect(errores.some((e) => e.includes("Nombre de cola no válido"))).toBe(true);
  });

  it("rechaza dos tareas con el mismo id", () => {
    const { errores } = validarCola("242-prueba", [
      { id: "A1", titulo: "uno", prompt: PROMPT, archivos: [], depende: [] },
      { id: "A1", titulo: "dos", prompt: PROMPT, archivos: [], depende: [] },
    ]);
    expect(errores.some((e) => e.includes("Id repetido: A1."))).toBe(true);
  });

  it("rechaza una dependencia a un id inexistente", () => {
    const { errores } = validarCola("242-prueba", [
      { id: "A1", titulo: "t", prompt: PROMPT, archivos: [], depende: ["ZZ9"] },
    ]);
    expect(errores.some((e) => e.includes("A1: depende de «ZZ9», que no está en la cola."))).toBe(true);
  });

  it("detecta un ciclo de dependencias A1 → A2 → A1", () => {
    const { errores } = validarCola("242-prueba", [
      { id: "A1", titulo: "uno", prompt: PROMPT, archivos: [], depende: ["A2"] },
      { id: "A2", titulo: "dos", prompt: PROMPT, archivos: [], depende: ["A1"] },
    ]);
    expect(errores.some((e) => e.includes("Ciclo de dependencias"))).toBe(true);
  });

  describe("tipo revision (open-code-review)", () => {
    it("acepta una tarea de revisión válida", () => {
      const { errores, tareas } = validarCola("242-revision", [
        { id: "R1", titulo: "Revisar auth", prompt: PROMPT, archivos: ["src/lib/auth.ts"], depende: [], tipo: "revision" },
      ]);
      expect(errores).toEqual([]);
      expect(tareas).toHaveLength(1);
      expect(tareas[0].tipo).toBe("revision");
      expect(tareas[0].archivos).toEqual(["src/lib/auth.ts"]);
    });

    it("acepta una cola completa de revisión (hasta TOPE_TAREAS_COLA_REVISION tareas)", () => {
      const tareas = Array.from({ length: TOPE_TAREAS_COLA_REVISION }, (_, i) => ({
        id: `R${i + 1}`,
        titulo: `Revisar ${i + 1}`,
        prompt: PROMPT,
        archivos: [`src/file${i + 1}.ts`],
        depende: [],
        tipo: "revision",
      }));
      const { errores } = validarCola("242-revision-completa", tareas);
      expect(errores).toEqual([]);
    });

    it("rechaza una cola de revisión con demasiadas tareas", () => {
      const tareas = Array.from({ length: TOPE_TAREAS_COLA_REVISION + 1 }, (_, i) => ({
        id: `R${i + 1}`,
        titulo: `Revisar ${i + 1}`,
        prompt: PROMPT,
        archivos: [`src/file${i + 1}.ts`],
        depende: [],
        tipo: "revision",
      }));
      const { errores } = validarCola("242-revision-demasiadas", tareas);
      expect(errores.some((e) => e.includes("Demasiadas tareas") && e.includes("revisión"))).toBe(true);
    });

    it("permite hasta TOPE_ARCHIVOS_REVISION archivos en una tarea de revisión", () => {
      const archivos = Array.from({ length: TOPE_ARCHIVOS_REVISION }, (_, i) => `src/file${i + 1}.ts`);
      const { errores, tareas } = validarCola("242-revision-archivos", [
        { id: "R1", titulo: "Revisar todo", prompt: PROMPT, archivos, depende: [], tipo: "revision" },
      ]);
      expect(errores).toEqual([]);
      expect(tareas[0].archivos).toHaveLength(TOPE_ARCHIVOS_REVISION);
    });

    it("no exige área ni lente en tareas de revisión", () => {
      const { errores, tareas } = validarCola("242-revision", [
        { id: "R1", titulo: "Revisar", prompt: PROMPT, archivos: ["src/a.ts"], depende: [], tipo: "revision" },
      ]);
      expect(errores).toEqual([]);
      expect(tareas[0].area).toBeUndefined();
      expect(tareas[0].lente).toBeUndefined();
    });

    it("avisa si una tarea de revisión no declara archivos", () => {
      const { errores, avisos } = validarCola("242-revision", [
        { id: "R1", titulo: "Revisar diff", prompt: PROMPT, archivos: [], depende: [], tipo: "revision" },
      ]);
      expect(errores).toEqual([]);
      expect(avisos.some((a) => a.includes("revisión sin archivos"))).toBe(true);
    });

    it("rechaza tipo desconocido", () => {
      const { errores } = validarCola("242-prueba", [
        { id: "A1", titulo: "t", prompt: PROMPT, archivos: [], depende: [], tipo: "otro" },
      ]);
      expect(errores.some((e) => e.includes("tipo «otro» desconocido"))).toBe(true);
    });
  });
});

describe("motivoNoNube", () => {
  it("devuelve null para tareas normales", () => {
    expect(motivoNoNube([{ id: "A1", ola: "Ola 1", titulo: "t", archivos: [], prompt: PROMPT, depende: [] }])).toBeNull();
  });

  it("bloquea colas con tareas privadas", () => {
    const tareas = [{ id: "A1", ola: "Ola 1", titulo: "t", archivos: [], prompt: PROMPT, depende: [], privado: true }] as import("../mando/colas").TareaCola[];
    expect(motivoNoNube(tareas)).toContain("privadas");
  });

  it("bloquea colas con tareas de imaginación (analisis)", () => {
    const tareas = [{ id: "A1", ola: "Ola 1", titulo: "t", archivos: [], prompt: PROMPT, depende: [], tipo: "analisis" }] as import("../mando/colas").TareaCola[];
    expect(motivoNoNube(tareas)).toContain("imaginación profunda");
  });

  it("bloquea colas con tareas de revisión (revision)", () => {
    const tareas = [{ id: "R1", ola: "Ola 1", titulo: "t", archivos: [], prompt: PROMPT, depende: [], tipo: "revision" }] as import("../mando/colas").TareaCola[];
    expect(motivoNoNube(tareas)).toContain("revisión de código");
  });
});
