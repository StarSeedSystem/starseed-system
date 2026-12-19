import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  getResenasMap,
  getResenasPorVersion,
  getTodasLasResenas,
  getVersionesConResenas,
  getMiResena,
  agregarResena,
  editarResena,
  borrarResena,
  calcularEstadisticasVersion,
  calcularEstadisticasTotales,
  type ResenaConId,
  type EstadisticasVersion,
} from "@/lib/library/resenas";

const PAQUETE_ID = "test-app";
const AUTOR_ID = "user-123";

function setupLocalStorage(resenasMap: Record<string, unknown>): void {
  if (typeof window !== "undefined") {
    window.localStorage.setItem("starseed.library.resenas.v1", JSON.stringify(resenasMap));
  }
}

function clearLocalStorage(): void {
  if (typeof window !== "undefined") {
    window.localStorage.removeItem("starseed.library.resenas.v1");
  }
}

function createResena(overrides: Partial<ResenaConId> = {}): ResenaConId {
  return {
    id: `res-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    estrellas: 4,
    texto: "Buena versión",
    autorId: AUTOR_ID,
    autorLabel: "Usuario Test",
    fecha: new Date().toISOString(),
    version: "1.0.0",
    ...overrides,
  };
}

describe("resenas.ts - filtrado por versión", () => {
  beforeEach(() => {
    clearLocalStorage();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-15T12:00:00Z"));
  });

  it("devuelve array vacío cuando no hay reseñas", () => {
    expect(getResenasPorVersion(PAQUETE_ID, "1.0.0")).toEqual([]);
    expect(getTodasLasResenas(PAQUETE_ID)).toEqual([]);
    expect(getVersionesConResenas(PAQUETE_ID)).toEqual([]);
  });

  it("filtra reseñas por versión específica", () => {
    const resena1 = createResena({ version: "1.0.0", estrellas: 5, texto: "Perfecta" });
    const resena2 = createResena({ version: "1.0.0", estrellas: 3, texto: "Regular" });
    const resena3 = createResena({ version: "2.0.0", estrellas: 4, texto: "Mejor" });

    setupLocalStorage({
      [PAQUETE_ID]: {
        "1.0.0": [resena1, resena2],
        "2.0.0": [resena3],
      },
    });

    const v1 = getResenasPorVersion(PAQUETE_ID, "1.0.0");
    expect(v1).toHaveLength(2);
    expect(v1.map((r) => r.estrellas)).toEqual([5, 3]);

    const v2 = getResenasPorVersion(PAQUETE_ID, "2.0.0");
    expect(v2).toHaveLength(1);
    expect(v2[0].estrellas).toBe(4);

    const v3 = getResenasPorVersion(PAQUETE_ID, "3.0.0");
    expect(v3).toHaveLength(0);
  });

  it("getTodasLasResenas combina todas las versiones", () => {
    const resena1 = createResena({ version: "1.0.0", estrellas: 5 });
    const resena2 = createResena({ version: "1.0.0", estrellas: 3 });
    const resena3 = createResena({ version: "2.0.0", estrellas: 4 });

    setupLocalStorage({
      [PAQUETE_ID]: {
        "1.0.0": [resena1, resena2],
        "2.0.0": [resena3],
      },
    });

    const todas = getTodasLasResenas(PAQUETE_ID);
    expect(todas).toHaveLength(3);
    expect(todas.map((r) => r.version).sort()).toEqual(["1.0.0", "1.0.0", "2.0.0"]);
  });

  it("getVersionesConResenas devuelve versiones ordenadas descendente", () => {
    setupLocalStorage({
      [PAQUETE_ID]: {
        "1.0.0": [createResena({ version: "1.0.0" })],
        "2.0.0": [createResena({ version: "2.0.0" })],
        "1.5.0": [createResena({ version: "1.5.0" })],
      },
    });

    const versiones = getVersionesConResenas(PAQUETE_ID);
    expect(versiones).toEqual(["2.0.0", "1.5.0", "1.0.0"]);
  });

  it("calcularEstadisticasVersion calcula media y distribución correcta", () => {
    setupLocalStorage({
      [PAQUETE_ID]: {
        "1.0.0": [
          createResena({ version: "1.0.0", estrellas: 5 }),
          createResena({ version: "1.0.0", estrellas: 5 }),
          createResena({ version: "1.0.0", estrellas: 4 }),
          createResena({ version: "1.0.0", estrellas: 3 }),
          createResena({ version: "1.0.0", estrellas: 1 }),
        ],
      },
    });

    const stats = calcularEstadisticasVersion(PAQUETE_ID, "1.0.0");
    expect(stats.version).toBe("1.0.0");
    expect(stats.total).toBe(5);
    expect(stats.media).toBe(3.6); // (5+5+4+3+1)/5 = 3.6
    expect(stats.distribucion).toEqual({ 1: 1, 2: 0, 3: 1, 4: 1, 5: 2 });
  });

  it("calcularEstadisticasVersion devuelve ceros para versión sin reseñas", () => {
    const stats = calcularEstadisticasVersion(PAQUETE_ID, "9.9.9");
    expect(stats).toEqual({
      version: "9.9.9",
      total: 0,
      media: 0,
      distribucion: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    });
  });

  it("calcularEstadisticasTotales agrega todas las versiones", () => {
    setupLocalStorage({
      [PAQUETE_ID]: {
        "1.0.0": [
          createResena({ version: "1.0.0", estrellas: 5 }),
          createResena({ version: "1.0.0", estrellas: 3 }),
        ],
        "2.0.0": [
          createResena({ version: "2.0.0", estrellas: 4 }),
        ],
      },
    });

    const stats = calcularEstadisticasTotales(PAQUETE_ID);
    expect(stats.version).toBe("todas");
    expect(stats.total).toBe(3);
    expect(stats.media).toBe(4); // (5+3+4)/3 = 4
    expect(stats.distribucion).toEqual({ 1: 0, 2: 0, 3: 1, 4: 1, 5: 1 });
  });

  it("agregarResena crea reseña y emite evento", () => {
    const nueva = agregarResena({
      paqueteId: PAQUETE_ID,
      version: "1.0.0",
      estrellas: 4,
      texto: "Muy buena",
      autorId: AUTOR_ID,
      autorLabel: "Usuario Test",
    });

    expect(nueva).not.toBeNull();
    expect(nueva?.estrellas).toBe(4);
    expect(nueva?.version).toBe("1.0.0");
    expect(nueva?.autorId).toBe(AUTOR_ID);

    const almacenadas = getResenasPorVersion(PAQUETE_ID, "1.0.0");
    expect(almacenadas).toHaveLength(1);
    expect(almacenadas[0].texto).toBe("Muy buena");
  });

  it("agregarResena clampa estrellas a 1-5", () => {
    const alta = agregarResena({
      paqueteId: PAQUETE_ID,
      version: "1.0.0",
      estrellas: 10,
      texto: "Test",
      autorId: AUTOR_ID,
    });
    expect(alta?.estrellas).toBe(5);

    clearLocalStorage();

    const baja = agregarResena({
      paqueteId: PAQUETE_ID,
      version: "1.0.0",
      estrellas: 0,
      texto: "Test",
      autorId: AUTOR_ID,
    });
    expect(baja?.estrellas).toBe(1);
  });

  it("agregarResena rechaza texto vacío", () => {
    const vacia = agregarResena({
      paqueteId: PAQUETE_ID,
      version: "1.0.0",
      estrellas: 3,
      texto: "   ",
      autorId: AUTOR_ID,
    });
    expect(vacia).toBeNull();
  });

  it("editarResena actualiza reseña existente", () => {
    const original = agregarResena({
      paqueteId: PAQUETE_ID,
      version: "1.0.0",
      estrellas: 3,
      texto: "Original",
      autorId: AUTOR_ID,
    });

    const ok = editarResena(PAQUETE_ID, "1.0.0", original!.id, 5, "Actualizada");
    expect(ok).toBe(true);

    const actualizada = getResenasPorVersion(PAQUETE_ID, "1.0.0")[0];
    expect(actualizada.estrellas).toBe(5);
    expect(actualizada.texto).toBe("Actualizada");
  });

  it("editarResena falla con id inexistente", () => {
    const ok = editarResena(PAQUETE_ID, "1.0.0", "id-inexistente", 5, "Test");
    expect(ok).toBe(false);
  });

  it("borrarResena elimina reseña", () => {
    const resena = agregarResena({
      paqueteId: PAQUETE_ID,
      version: "1.0.0",
      estrellas: 4,
      texto: "Para borrar",
      autorId: AUTOR_ID,
    });

    const ok = borrarResena(PAQUETE_ID, "1.0.0", resena!.id);
    expect(ok).toBe(true);

    const restantes = getResenasPorVersion(PAQUETE_ID, "1.0.0");
    expect(restantes).toHaveLength(0);
  });

  it("borrarResena limpia versión vacía", () => {
    const resena = agregarResena({
      paqueteId: PAQUETE_ID,
      version: "1.0.0",
      estrellas: 4,
      texto: "Única",
      autorId: AUTOR_ID,
    });

    borrarResena(PAQUETE_ID, "1.0.0", resena!.id);

    const versiones = getVersionesConResenas(PAQUETE_ID);
    expect(versiones).not.toContain("1.0.0");
  });

  it("getMiResena encuentra reseña del autor en versión", () => {
    const resena1 = agregarResena({
      paqueteId: PAQUETE_ID,
      version: "1.0.0",
      estrellas: 4,
      texto: "Mía",
      autorId: AUTOR_ID,
    });

    agregarResena({
      paqueteId: PAQUETE_ID,
      version: "1.0.0",
      estrellas: 3,
      texto: "Otra persona",
      autorId: "otro-usuario",
    });

    const mia = getMiResena(PAQUETE_ID, "1.0.0", AUTOR_ID);
    expect(mia).not.toBeUndefined();
    expect(mia?.id).toBe(resena1!.id);
    expect(mia?.texto).toBe("Mía");
  });

  it("getMiResena devuelve undefined si el autor no tiene reseña en esa versión", () => {
    agregarResena({
      paqueteId: PAQUETE_ID,
      version: "1.0.0",
      estrellas: 3,
      texto: "Otra persona",
      autorId: "otro-usuario",
    });

    const mia = getMiResena(PAQUETE_ID, "1.0.0", AUTOR_ID);
    expect(mia).toBeUndefined();
  });

  it("getResenasMap devuelve mapa completo defensivo", () => {
    agregarResena({
      paqueteId: PAQUETE_ID,
      version: "1.0.0",
      estrellas: 4,
      texto: "Test",
      autorId: AUTOR_ID,
    });

    const map = getResenasMap();
    expect(map[PAQUETE_ID]).toBeDefined();
    expect(map[PAQUETE_ID]!["1.0.0"]).toHaveLength(1);
  });

  it("maneja datos corruptos en localStorage sin lanzar", () => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem("starseed.library.resenas.v1", "no-es-json");
    }

    expect(() => getResenasMap()).not.toThrow();
    expect(getResenasMap()).toEqual({});

    if (typeof window !== "undefined") {
      window.localStorage.setItem("starseed.library.resenas.v1", JSON.stringify({ "app": "no-es-objeto" }));
    }

    expect(() => getResenasMap()).not.toThrow();
    expect(getResenasMap()).toEqual({});
  });
});

describe("resenas.ts - aislamiento por paquete", () => {
  beforeEach(() => {
    clearLocalStorage();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-15T12:00:00Z"));
  });

  it("reseñas de un paquete no afectan a otro", () => {
    agregarResena({ paqueteId: "app-1", version: "1.0.0", estrellas: 5, texto: "App 1", autorId: AUTOR_ID });
    agregarResena({ paqueteId: "app-2", version: "1.0.0", estrellas: 1, texto: "App 2", autorId: AUTOR_ID });

    expect(getResenasPorVersion("app-1", "1.0.0")).toHaveLength(1);
    expect(getResenasPorVersion("app-1", "1.0.0")[0].estrellas).toBe(5);
    expect(getResenasPorVersion("app-2", "1.0.0")).toHaveLength(1);
    expect(getResenasPorVersion("app-2", "1.0.0")[0].estrellas).toBe(1);

    expect(getVersionesConResenas("app-1")).toEqual(["1.0.0"]);
    expect(getVersionesConResenas("app-2")).toEqual(["1.0.0"]);
  });

  it("calcularEstadisticasTotales es independiente por paquete", () => {
    agregarResena({ paqueteId: "app-1", version: "1.0.0", estrellas: 5, texto: "A", autorId: AUTOR_ID });
    agregarResena({ paqueteId: "app-2", version: "1.0.0", estrellas: 1, texto: "B", autorId: AUTOR_ID });

    const stats1 = calcularEstadisticasTotales("app-1");
    const stats2 = calcularEstadisticasTotales("app-2");

    expect(stats1.media).toBe(5);
    expect(stats2.media).toBe(1);
  });
});