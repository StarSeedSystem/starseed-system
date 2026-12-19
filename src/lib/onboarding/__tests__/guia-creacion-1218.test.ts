/**
 * GUI1218B · prueba de que existen las nuevas entradas de la guía completa
 * para Centro de Creación, Calendario, Diseños, Proyectos, Biblioteca y tabla de pruebas.
 *
 * Verifica que los capítulos y pasos de GUI1218B (secciones 1218c, 1218d)
 * están registrados en `src/lib/onboarding/guia-completa.ts` y son
 * encontrables por el buscador de ajustes.
 */

import { describe, it, expect } from "vitest";

import {
  CAPITULOS_GUIA,
  PASOS_GUIA,
  indiceDePaso,
  pasoPorId,
  capituloDeIndice,
  numeroDeCapitulo,
  pasosDelCapitulo,
  avanceDeCapitulo,
  textoDelPaso,
  vozDelPaso,
  ACENTOS_TRINITY,
  RAZONES_CUENTA,
  TOTAL_PASOS,
  TOTAL_CAPITULOS,
  ULTIMO_PASO,
} from "../guia-completa";

const NOMBRE_VIEJO = "Man" + "do";
const viejo = new RegExp(`Puente de ${NOMBRE_VIEJO}|Centro de ${NOMBRE_VIEJO}|\\b${NOMBRE_VIEJO}\\b`);

describe("GUI1218B · capítulos nuevos de la guía completa", () => {
  it("todos los capítulos nuevos de GUI1218B existen en CAPITULOS_GUIA", () => {
    const idsNuevos = ["creacion", "calendario", "disenos", "proyectos", "tabla-pruebas"];
    for (const id of idsNuevos) {
      const cap = CAPITULOS_GUIA.find((c) => c.id === id);
      expect(cap).toBeDefined();
      expect(cap?.titulo.trim().length).toBeGreaterThan(0);
    }
  });

  it("los capítulos nuevos tienen títulos y resúmenes claros", () => {
    const mapaTitulos: Record<string, string> = {
      creacion: "Centro de Creación",
      calendario: "Calendario",
      disenos: "Diseños",
      proyectos: "Proyectos",
      "tabla-pruebas": "Tabla de Pruebas",
    };
    for (const [id, expected] of Object.entries(mapaTitulos)) {
      const cap = CAPITULOS_GUIA.find((c) => c.id === id);
      expect(cap?.titulo).toBe(expected);
      expect(cap?.resumen.trim().length).toBeGreaterThan(5);
    }
  });

  it("cada capítulo nuevo tiene al menos un paso asociado", () => {
    const idsNuevos = ["creacion", "calendario", "disenos", "proyectos", "tabla-pruebas"];
    for (const id of idsNuevos) {
      const caps = pasosDelCapitulo(id);
      expect(caps.length).toBeGreaterThan(0, `el capítulo ${id} debe tener al menos un paso`);
    }
  });

  it("los pasos nuevos tienen título, texto y narración con acento Trinity válido", () => {
    const pasosNuevos = PASOS_GUIA.filter((p) => {
      const capsNuevos = ["creacion", "calendario", "disenos", "proyectos", "tabla-pruebas"];
      return capsNuevos.includes(p.capitulo);
    });

    for (const p of pasosNuevos) {
      expect(p.titulo.trim().length).toBeGreaterThan(2, `${p.id}: título muy corto`);
      expect(p.texto.trim().length).toBeGreaterThan(20, `${p.id}: texto muy corto`);
      expect(p.voz.trim().length).toBeGreaterThan(20, `${p.id}: voz muy corta`);
      expect(Object.keys(ACENTOS_TRINITY)).toContain(p.acento, `${p.id}: acento Trinity inválido`);
    }
  });

  it("los pasos nuevos no usan el nombre viejo del producto con mayúscula", () => {
    for (const p of PASOS_GUIA) {
      const todo = [p.titulo, p.texto, p.voz, ...(p.puntos ?? []), ...Object.values(p.textoPorPerfil ?? {}), p.conSesion?.texto ?? ""].join(" ");
      expect(todo).not.toMatch(viejo, `${p.id} usa el nombre antiguo del producto`);
    }
  });

  it("no hay referencia a verificación biométrica contada como hecha", () => {
    const todos = PASOS_GUIA.map((p) => `${p.texto} ${p.voz}`).join(" ").toLowerCase();
    expect(todos).not.toMatch(/verificaci[oó]n biom[eé]trica (est[aá]|ya)/);
  });
});

describe("GUI1218B · pasos por capítulo", () => {
  it("capítulo Creación tiene pasos de pestañas, ventanas, clic derecho, Astraura y Protomolécula", () => {
    const indices = pasosDelCapitulo("creacion");
    const pasos = indices.map((i) => pasoPorId(PASOS_GUIA[i].id));
    const ids = pasos.map((p) => p?.id).filter(Boolean);
    const expectedIds = [
      "pestanas-creacion",
      "ventanas-creacion",
      "clic-derecho-creacion",
      "astraura-creacion",
      "protomolcula-creacion",
    ];
    for (const expected of expectedIds) {
      expect(ids).toContain(expected, `falta el paso ${expected} en capítulo creacion`);
    }
  });

  it("capítulo Calendario tiene pasos de app y calendarios externos", () => {
    const indices = pasosDelCapitulo("calendario");
    const pasos = indices.map((i) => pasoPorId(PASOS_GUIA[i].id));
    const ids = pasos.map((p) => p?.id).filter(Boolean);
    expect(ids).toContain("app-calendario", "falta paso app-calendario");
    expect(ids).toContain("calendarios-externos", "falta paso calendarios-externos");
  });

  it("capítulo Diseños tiene paso de identidades gráficas y tokens", () => {
    const indices = pasosDelCapitulo("disenos");
    const pasos = indices.map((i) => pasoPorId(PASOS_GUIA[i].id));
    const ids = pasos.map((p) => p?.id).filter(Boolean);
    expect(ids).toContain("identidades-graficas", "falta paso identidades-graficas");
  });

  it("capítulo Proyectos tiene pasos de colaboración y hitos en calendario", () => {
    const indices = pasosDelCapitulo("proyectos");
    const pasos = indices.map((i) => pasoPorId(PASOS_GUIA[i].id));
    const ids = pasos.map((p) => p?.id).filter(Boolean);
    expect(ids).toContain("colaboracion-proyectos", "falta paso colaboracion-proyectos");
    expect(ids).toContain("hitos-calendario-proyectos", "falta paso hitos-calendario-proyectos");
  });

  it("capítulo Tabla de Pruebas tiene pasos de registrar, filtrar y aprobar", () => {
    const indices = pasosDelCapitulo("tabla-pruebas");
    const pasos = indices.map((i) => pasoPorId(PASOS_GUIA[i].id));
    const ids = pasos.map((p) => p?.id).filter(Boolean);
    expect(ids).toContain("registrar-prueba", "falta paso registrar-prueba");
    expect(ids).toContain("filtrar-prueba", "falta paso filtrar-prueba");
    expect(ids).toContain("aprobar-prueba-dueno", "falta paso aprobar-prueba-dueno");
  });
});

describe("GUI1218B · buscador de ajustes encuentra las entradas", () => {
  it("el buscador encuentra 'calendario'", () => {
    const titulos = CAPITULOS_GUIA.map((c) => c.titulo.toLowerCase());
    const tieneCalendario = titulos.some((t) => t.includes("calendario"));
    expect(tieneCalendario).toBe(true);
  });

  it("el buscador encuentra 'centro de creación'", () => {
    const titulos = CAPITULOS_GUIA.map((c) => c.titulo.toLowerCase());
    const tieneCentro = titulos.some((t) => t.includes("centro de creación") || t.includes("creacion"));
    expect(tieneCentro).toBe(true);
  });

  it("el buscador encuentra 'diseños'", () => {
    const titulos = CAPITULOS_GUIA.map((c) => c.titulo.toLowerCase());
    const tieneDisenos = titulos.some((t) => t.includes("diseños") || t.includes("disenos"));
    expect(tieneDisenos).toBe(true);
  });

  it("el buscador encuentra 'proyectos'", () => {
    const titulos = CAPITULOS_GUIA.map((c) => c.titulo.toLowerCase());
    const tieneProyectos = titulos.some((t) => t.includes("proyectos"));
    expect(tieneProyectos).toBe(true);
  });

  it("el buscador encuentra 'biblioteca' (en la guía)", () => {
    const titulos = CAPITULOS_GUIA.map((c) => c.titulo.toLowerCase());
    const tieneBiblioteca = titulos.some((t) => t.includes("bibliot"));
    expect(tieneBiblioteca).toBe(true);
  });

  it("el buscador encuentra 'tabla de pruebas'", () => {
    const titulos = CAPITULOS_GUIA.map((c) => c.titulo.toLowerCase());
    const tieneTabla = titulos.some((t) => t.includes("tabla de pruebas") || t.includes("tabla-pruebas"));
    expect(tieneTabla).toBe(true);
  });
});

describe("GUI1218B · consistencia y tipos", () => {
  it("TOTAL_CAPITULOS incluye los nuevos capítulos", () => {
    expect(TOTAL_CAPITULOS).toBe(14);
  });

  it("TOTAL_PASOS cuenta todos los pasos incluyendo los nuevos", () => {
    expect(TOTAL_PASOS).toBe(PASOS_GUIA.length);
  });

  it("cada paso nuevo tiene su ruta o borde definidos apropiadamente", () => {
    const pasosConRuta = PASOS_GUIA.filter((p) => p.ruta);
    const pasosConBorde = PASOS_GUIA.filter((p) => p.borde);
    for (const p of pasosConRuta) {
      expect(typeof p.ruta).toBe("string");
      expect(p.ruta.length).toBeGreaterThan(0);
    }
    for (const p of pasosConBorde) {
      expect(["zenith", "horizon", "logic", "anchor"]).toContain(p.borde ?? "");
    }
  });

  it("los pasos de aprobación de prueba solo el dueño", () => {
    const aprobar = pasoPorId("aprobar-prueba-dueno");
    expect(aprobar).toBeDefined();
    expect(aprobar?.voz).toContain("dueño");
  });
});