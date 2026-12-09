import { describe, it, expect } from "vitest";
import { HABILIDADES_AUDIOVISUAL, ATRIBUCIONES_AUDIOVISUAL, comoCapacidadAudiovisual, MAX_PALABRAS_RESUMEN, MAX_PALABRAS_TARJETA, contarPalabras } from "../estudio-audiovisual";
import { HABILIDADES_AUDIOVISUAL as HABILIDADES_ELEGIBLES } from "../elegir-habilidad";
import { resolve } from "node:path";
import { existsSync } from "node:fs";

const RAIZ = process.cwd();

describe("HABILIDADES_AUDIOVISUAL (estudio-audiovisual.ts)", () => {
  it("tiene 15 intenciones audiovisuales", () => {
    expect(HABILIDADES_AUDIOVISUAL).toHaveLength(15);
  });
});

describe("estructura de cada habilidad", () => {
  it("cada intención tiene id único", () => {
    const ids = HABILIDADES_AUDIOVISUAL.map((h) => h.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("cada habilidad tiene todos los campos obligatorios (sin rutaCompleta)", () => {
    for (const h of HABILIDADES_AUDIOVISUAL) {
      expect(h.id).toBeDefined();
      expect(h.nombre).toBeDefined();
      expect(h.cuando).toBeDefined();
      expect(h.tarjeta).toBeDefined();
      expect(h.resumen).toBeDefined();
      expect(h.herramienta).toBeDefined();
      expect(h.nodo).toBeDefined();
      expect(h.invocacion).toBeDefined();
      expect(h.licencia).toBeDefined();
    }
  });
});

describe("cuando cumple formato", () => {
  it("cada cuando empieza con 'Cuando '", () => {
    for (const h of HABILIDADES_AUDIOVISUAL) {
      expect(h.cuando).toMatch(/^Cuando /);
    }
  });
});

describe("límites de palabras", () => {
  it("cada tarjeta ≤ MAX_PALABRAS_TARJETA palabras", () => {
    for (const h of HABILIDADES_AUDIOVISUAL) {
      const count = contarPalabras(h.tarjeta);
      expect(count).toBeGreaterThan(0);
      expect(count).toBeLessThanOrEqual(MAX_PALABRAS_TARJETA);
    }
  });

  it("cada resumen ≤ MAX_PALABRAS_RESUMEN palabras", () => {
    for (const h of HABILIDADES_AUDIOVISUAL) {
      const count = contarPalabras(h.resumen);
      expect(count).toBeLessThanOrEqual(MAX_PALABRAS_RESUMEN);
    }
  });
});

describe("rutaCompleta (desde elegir-habilidad.ts)", () => {
  it("rutaCompleta es string no vacío para cada habilidad elegible", () => {
    for (const h of HABILIDADES_ELEGIBLES) {
      expect(h.rutaCompleta).toBeDefined();
      expect(typeof h.rutaCompleta).toBe("string");
      expect(h.rutaCompleta.length).toBeGreaterThan(0);
    }
  });

  it("rutaCompleta apunta a archivo existente", () => {
    for (const h of HABILIDADES_ELEGIBLES) {
      const rutaAbsoluta = resolve(RAIZ, h.rutaCompleta);
      expect(existsSync(rutaAbsoluta)).toBe(true);
    }
  }
  );
});

describe("comoCapacidadAudiovisual", () => {
  it("adapta a SkillCapability con id y label", () => {
    const h = HABILIDADES_AUDIOVISUAL[0];
    const capacidad = comoCapacidadAudiovisual(h, "tarjeta");
    expect(capacidad.id).toBe(h.id);
    expect(capacidad.label).toBe(h.nombre);
  });

  it("incluye licencia en systemPrompt", () => {
    const h = HABILIDADES_AUDIOVISUAL[0];
    const capacidad = comoCapacidadAudiovisual(h, "tarjeta");
    expect(capacidad.systemPrompt).toContain(h.licencia);
  });
});

describe("atribuciones", () => {
  it("ATRIBUCIONES_AUDIOVISUAL tiene entrada para cada intención", () => {
    const ids = HABILIDADES_AUDIOVISUAL.map((h) => h.id);
    for (const id of ids) {
      expect(ATRIBUCIONES_AUDIOVISUAL[id as keyof typeof ATRIBUCIONES_AUDIOVISUAL]).toBeDefined();
    }
  });
});

describe("cada una de las 14 intenciones específicas mapea a la herramienta, nodo, invocación y licencia correcta", () => {
  const intenciones = HABILIDADES_AUDIOVISUAL.filter((h) => h.id !== "estudio");
  expect(intenciones).toHaveLength(14);

  it("montaje → librosa + rough-cut, nodo Mac, ISC/interno", () => {
    const h = intenciones.find((x) => x.id === "montaje");
    expect(h).toBeDefined();
    expect(h!.herramienta).toBe("librosa + rough-cut");
    expect(h!.nodo).toBe("Mac");
    expect(h!.invocacion).toBe("arsenal_audiovisual.py --intencion montaje");
    expect(h!.licencia).toContain("ISC");
    expect(h!.licencia).toContain("interno");
  });

  it("efectos → pixelfx + reverse-any-video, nodo Mac/Maggabox, MIT + Pro con aprobación", () => {
    const h = intenciones.find((x) => x.id === "efectos");
    expect(h).toBeDefined();
    expect(h!.herramienta).toBe("pixelfx + reverse-any-video");
    expect(h!.nodo).toBe("Mac o Maggabox");
    expect(h!.invocacion).toBe("arsenal_audiovisual.py --intencion efectos");
    expect(h!.licencia).toContain("MIT");
    expect(h!.licencia).toContain("aprobación");
  });

  it("pelicula → lemo-opuscar, nodo Mac, MIT + CC BY-NC guías", () => {
    const h = intenciones.find((x) => x.id === "pelicula");
    expect(h).toBeDefined();
    expect(h!.herramienta).toBe("lemo-opuscar");
    expect(h!.nodo).toBe("Mac");
    expect(h!.invocacion).toBe("arsenal_audiovisual.py --intencion pelicula");
    expect(h!.licencia).toContain("MIT");
    expect(h!.licencia).toContain("CC BY-NC");
  });

  it("promo → ShotCraft + OpenScreen, nodo Mac, Apache-2.0/MIT + Freesound", () => {
    const h = intenciones.find((x) => x.id === "promo");
    expect(h).toBeDefined();
    expect(h!.herramienta).toBe("ShotCraft + OpenScreen");
    expect(h!.nodo).toBe("Mac");
    expect(h!.invocacion).toBe("arsenal_audiovisual.py --intencion promo");
    expect(h!.licencia).toContain("Apache-2.0");
    expect(h!.licencia).toContain("MIT");
    expect(h!.licencia).toContain("Freesound");
  });

  it("escena3d → React-Three-Fiber + Rapier, nodo Mac (+ OS), MIT", () => {
    const h = intenciones.find((x) => x.id === "escena3d");
    expect(h).toBeDefined();
    expect(h!.herramienta).toBe("React-Three-Fiber + Rapier");
    expect(h!.nodo).toContain("Mac");
    expect(h!.invocacion).toBe("arsenal_audiovisual.py --intencion escena3d");
    expect(h!.licencia).toContain("MIT");
  });

  it("fisicas → Three.js + Rapier, nodo Mac, MIT", () => {
    const h = intenciones.find((x) => x.id === "fisicas");
    expect(h).toBeDefined();
    expect(h!.herramienta).toBe("Three.js + Rapier");
    expect(h!.nodo).toBe("Mac");
    expect(h!.invocacion).toBe("arsenal_audiovisual.py --intencion fisicas");
    expect(h!.licencia).toContain("MIT");
  });

  it("demo → OpenScreen + daemon voz, nodo Mac, MIT + daemon", () => {
    const h = intenciones.find((x) => x.id === "demo");
    expect(h).toBeDefined();
    expect(h!.herramienta).toBe("OpenScreen + daemon voz");
    expect(h!.nodo).toBe("Mac");
    expect(h!.invocacion).toBe("arsenal_audiovisual.py --intencion demo");
    expect(h!.licencia).toContain("MIT");
    expect(h!.licencia).toContain("daemon");
  });

  it("recortar → RVM + pixelfx, nodo Mac/Maggabox, GPL-3.0 + MIT", () => {
    const h = intenciones.find((x) => x.id === "recortar");
    expect(h).toBeDefined();
    expect(h!.herramienta).toBe("RVM + pixelfx");
    expect(h!.nodo).toBe("Mac, Maggabox");
    expect(h!.invocacion).toBe("arsenal_audiovisual.py --intencion recortar");
    expect(h!.licencia).toContain("GPL-3.0");
    expect(h!.licencia).toContain("MIT");
  });

  it("musica → ACE-Step + MMAudio, nodo Mac, MIT + CC BY-NC solo previz", () => {
    const h = intenciones.find((x) => x.id === "musica");
    expect(h).toBeDefined();
    expect(h!.herramienta).toBe("ACE-Step + MMAudio");
    expect(h!.nodo).toBe("Mac");
    expect(h!.invocacion).toBe("arsenal_audiovisual.py --intencion musica");
    expect(h!.licencia).toContain("MIT");
    expect(h!.licencia).toContain("CC BY-NC");
    expect(h!.licencia).toContain("previz no comercial");
  });

  it("sfx → Freesound CC0, nodo cualquier, CC0", () => {
    const h = intenciones.find((x) => x.id === "sfx");
    expect(h).toBeDefined();
    expect(h!.herramienta).toBe("Freesound CC0");
    expect(h!.nodo).toBe("Cualquier nodo");
    expect(h!.invocacion).toBe("arsenal_audiovisual.py --intencion sfx");
    expect(h!.licencia).toContain("CC0");
  });

  it("desglose → reverse-any-video, nodo Mac con aprobación, Pro solo con aprobación", () => {
    const h = intenciones.find((x) => x.id === "desglose");
    expect(h).toBeDefined();
    expect(h!.herramienta).toBe("reverse-any-video");
    expect(h!.nodo).toBe("Mac (con aprobación)");
    expect(h!.invocacion).toBe("arsenal_audiovisual.py --intencion desglose");
    expect(h!.licencia).toContain("Pro");
    expect(h!.licencia).toContain("aprobación");
  });

  it("storyboard → storyboard + rough-cut, nodo Mac, interno + Deepgram pago", () => {
    const h = intenciones.find((x) => x.id === "storyboard");
    expect(h).toBeDefined();
    expect(h!.herramienta).toBe("storyboard + rough-cut");
    expect(h!.nodo).toBe("Mac");
    expect(h!.invocacion).toBe("arsenal_audiovisual.py --intencion storyboard");
    expect(h!.licencia).toContain("interno");
    expect(h!.licencia).toContain("Deepgram");
  });

  it("a-roll → rough-cut, nodo Mac, interno + Deepgram pago", () => {
    const h = intenciones.find((x) => x.id === "a-roll");
    expect(h).toBeDefined();
    expect(h!.herramienta).toBe("rough-cut");
    expect(h!.nodo).toBe("Mac");
    expect(h!.invocacion).toBe("arsenal_audiovisual.py --intencion a-roll");
    expect(h!.licencia).toContain("interno");
    expect(h!.licencia).toContain("Deepgram");
  });

  it("b-roll → mcp-brave-search + stock libre, nodo cualquier, libre", () => {
    const h = intenciones.find((x) => x.id === "b-roll");
    expect(h).toBeDefined();
    expect(h!.herramienta).toBe("mcp-brave-search + stock libre");
    expect(h!.nodo).toBe("Cualquier nodo");
    expect(h!.invocacion).toBe("arsenal_audiovisual.py --intencion b-roll");
    expect(h!.licencia).toContain("libre");
  });
});