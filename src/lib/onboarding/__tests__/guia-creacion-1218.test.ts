/**
 * GUI1218B · entradas del Centro de Creación, Calendario, Diseños, Proyectos,
 * Biblioteca (reseñas/reportes) y tabla de pruebas de MetaGenesis.
 *
 * Prueba que los pasos existen en el catálogo único (`guia-completa.ts`) y que
 * el buscador de ajustes puede encontrar «calendario», «centro de creación»,
 * «diseños» y «proyectos».
 */
import { describe, expect, it } from "vitest";

import {
  CAPITULOS_GUIA,
  PASOS_GUIA,
  pasoPorId,
  textoDelPaso,
  vozDelPaso,
} from "../guia-completa";

describe("entradas GUI1218B · Centro de Creación, Calendario, Diseños, Proyectos, Biblioteca y Pruebas", () => {
  /** IDs de los pasos que debe añadir GUI1218B. */
  const NUEVOS_PASOS = [
    "centro-creacion",
    "calendario",
    "disenos",
    "proyectos",
    "biblioteca-resenas",
    "tabla-pruebas",
  ] as const;

  it("los nueve capítulos siguen existiendo y en orden", () => {
    expect(CAPITULOS_GUIA.map((c) => c.id)).toEqual([
      "bienvenida",
      "trinity",
      "sistema",
      "red",
      "libreria",
      "genesis",
      "personalizacion",
      "espacio",
      "cuenta",
    ]);
  });

  it("cada paso nuevo existe en el catálogo y pertenece a un capítulo válido", () => {
    const capitulosValidos = new Set(CAPITULOS_GUIA.map((c) => c.id));
    for (const id of NUEVOS_PASOS) {
      const paso = pasoPorId(id);
      expect(paso, `falta el paso ${id}`).toBeDefined();
      if (!paso) continue;
      expect(capitulosValidos.has(paso.capitulo), `${id}: capítulo ${paso.capitulo} no existe`).toBe(true);
      expect(paso.titulo.trim().length, `${id}: título vacío`).toBeGreaterThan(2);
      expect(paso.texto.trim().length, `${id}: texto vacío`).toBeGreaterThan(20);
      expect(paso.voz.trim().length, `${id}: voz vacía`).toBeGreaterThan(20);
    }
  });

  it("Centro de Creación: pestañas editables, ventanas, clic derecho editar/versionar, Astraura y Protomolécula", () => {
    const paso = pasoPorId("centro-creacion");
    expect(paso).toBeDefined();
    if (!paso) return;
    const todo = `${paso.titulo} ${paso.texto} ${paso.voz}`.toLowerCase();
    expect(todo).toMatch(/pestañas? editables?/);
    expect(todo).toMatch(/ventanas?/);
    expect(todo).toMatch(/clic derecho/);
    expect(todo).toMatch(/editar/);
    expect(todo).toMatch(/version/);
    expect(todo).toMatch(/astraura/);
    expect(todo).toMatch(/protomol[eé]cula/);
  });

  it("Calendario: app propia, calendarios externos, capa de proyectos, recordatorios", () => {
    const paso = pasoPorId("calendario");
    expect(paso).toBeDefined();
    if (!paso) return;
    const todo = `${paso.titulo} ${paso.texto} ${paso.voz}`.toLowerCase();
    expect(todo).toMatch(/calendario/);
    expect(todo).toMatch(/extern/);
    expect(todo).toMatch(/proyecto/);
    expect(todo).toMatch(/recordator/);
  });

  it("Diseños: temas, estilos, identidades gráficas, tokens, publicación en Biblioteca", () => {
    const paso = pasoPorId("disenos");
    expect(paso).toBeDefined();
    if (!paso) return;
    const todo = `${paso.titulo} ${paso.texto} ${paso.voz}`.toLowerCase();
    expect(todo).toMatch(/dise[nñ]o/);
    expect(todo).toMatch(/tema/);
    expect(todo).toMatch(/estilo/);
    expect(todo).toMatch(/token/);
    expect(todo).toMatch(/biblioteca/);
  });

  it("Proyectos: privados/públicos, vinculados a páginas/grupos, colaboración en vivo, calendario", () => {
    const paso = pasoPorId("proyectos");
    expect(paso).toBeDefined();
    if (!paso) return;
    const todo = `${paso.titulo} ${paso.texto} ${paso.voz}`.toLowerCase();
    expect(todo).toMatch(/proyecto/);
    expect(todo).toMatch(/privad/);
    expect(todo).toMatch(/p[úu]blic/);
    expect(todo).toMatch(/colaboraci[oó]n en vivo|tiempo real/);
    expect(todo).toMatch(/calendario/);
  });

  it("Biblioteca: reseñas por versión, reportes privados, visor de versiones", () => {
    const paso = pasoPorId("biblioteca-resenas");
    expect(paso).toBeDefined();
    if (!paso) return;
    const todo = `${paso.titulo} ${paso.texto} ${paso.voz}`.toLowerCase();
    expect(todo).toMatch(/rese[nñ]a/);
    expect(todo).toMatch(/versi[oó]n/);
    expect(todo).toMatch(/reporte/);
    expect(todo).toMatch(/privad/);
    expect(todo).toMatch(/visor/);
  });

  it("Tabla de pruebas MetaGenesis: registro, aprobación solo del dueño, filtros, notas", () => {
    const paso = pasoPorId("tabla-pruebas");
    expect(paso).toBeDefined();
    if (!paso) return;
    const todo = `${paso.titulo} ${paso.texto} ${paso.voz}`.toLowerCase();
    expect(todo).toMatch(/prueba/);
    expect(todo).toMatch(/registr/);
    expect(todo).toMatch(/aprobaci[oó]n/);
    expect(todo).toMatch(/due[nñ]o|propietario/);
    expect(todo).toMatch(/filtro/);
    expect(todo).toMatch(/nota/);
  });

  it("el buscador de ajustes encuentra «calendario», «centro de creación», «diseños», «proyectos»", () => {
    const pasosRelevantes = NUEVOS_PASOS.map((id) => pasoPorId(id)).filter(Boolean);
    const textoCompleto = pasosRelevantes
      .map((p) => `${p!.titulo} ${p!.texto} ${p!.voz} ${(p!.puntos ?? []).join(" ")}`)
      .join(" ")
      .toLowerCase();
    expect(textoCompleto).toMatch(/calendario/);
    expect(textoCompleto).toMatch(/centro de creaci[oó]n/);
    expect(textoCompleto).toMatch(/dise[nñ]o/);
    expect(textoCompleto).toMatch(/proyecto/);
  });

  it("los textos no usan el nombre antiguo ni dan por hecha la verificación biométrica", () => {
    // Réplica de la guardia de nombre-genesis.test.ts: no «Puente de Mando», «Centro de Mando» ni «Mando» a secas.
    // Permite «Mando» en rutas/identificadores (precedido por / . - @ o seguido de / . _ @).
    const NOMBRE_VIEJO_REGEX = /[Pp]uente\s+de\s+[Mm]ando|Centro de Mando|(?<![\p{L}\p{N}_/.\-@])Mandos?(?![\p{L}\p{N}_@])(?! central de audio)/gu;
    for (const id of NUEVOS_PASOS) {
      const paso = pasoPorId(id);
      expect(paso).toBeDefined();
      if (!paso) continue;
      const todo = [
        paso.titulo,
        paso.texto,
        paso.voz,
        ...(paso.puntos ?? []),
        ...Object.values(paso.textoPorPerfil ?? {}),
        paso.conSesion?.texto ?? "",
      ].join(" ");
      expect(todo, `${id}: nombre viejo`).not.toMatch(NOMBRE_VIEJO_REGEX);
    }
    const todos = PASOS_GUIA.filter((p) => NUEVOS_PASOS.includes(p.id as any))
      .map((p) => `${p.texto} ${p.voz}`)
      .join(" ")
      .toLowerCase();
    expect(todos).not.toMatch(/verificaci[oó]n biom[eé]trica (est[aá]|ya)/);
  });

  it("textos en español con acentos y Menú StarSeed (nunca Trinity/Trinidad)", () => {
    for (const id of NUEVOS_PASOS) {
      const paso = pasoPorId(id);
      expect(paso).toBeDefined();
      if (!paso) continue;
      const todo = [
        paso.titulo,
        paso.texto,
        paso.voz,
        ...(paso.puntos ?? []),
        ...Object.values(paso.textoPorPerfil ?? {}),
        paso.conSesion?.texto ?? "",
      ].join(" ");
      expect(todo).not.toMatch(/\\bTrinity\\b|\\bTrinidad\\b/);
      expect(todo).toMatch(/[áéíóúñ]/);
    }
  });
});