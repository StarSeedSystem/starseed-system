// src/lib/library/__tests__/capas-cuenta.test.ts
import { describe, it, expect } from "vitest";
import {
  CLAVE_ENTITY_STATE,
  SEMILLA_CAPAS,
  normalizarPuntero,
  fusionarConSemilla,
  normalizarRegistro,
  serializarRegistro,
  normalizarEntrada,
  validarManifiesto,
  parsearManifiesto,
  fusionarEntradas,
  insigniaDeEntrada,
  construirArbol,
  contarArchivos,
  estadoCapa,
  type EntradaManifiesto,
} from "../capas-cuenta";

const BASE = "capas_privadas/maggasukha/produccion-starseed";

const entrada = (over: Partial<EntradaManifiesto> = {}): EntradaManifiesto => ({
  nombre: "a.md",
  rutaRelativa: `${BASE}/Película/Guion/a.md`,
  driveId: null,
  sha256: "aaa",
  sizeBytes: 10,
  mtime: "2026-12-01T00:00:00Z",
  origen: "maggabox",
  tipo: "archivo",
  ...over,
});

describe("registro de capas", () => {
  it("la semilla es el puntero de Producción StarSeed", () => {
    expect(SEMILLA_CAPAS[0].id).toBe("produccion-starseed");
    expect(SEMILLA_CAPAS[0].nodo).toBe("maggabox");
    expect(CLAVE_ENTITY_STATE).toBe("library-capas");
  });

  it("descarta contenido privado y campos desconocidos", () => {
    const p = normalizarPuntero({
      id: "x", nombre: "X", nodo: "maggabox", rutaRelativa: "r",
      contenido: "privado", archivos: [1, 2],
    });
    expect(p).not.toBeNull();
    expect(p && (p as unknown as Record<string, unknown>).contenido).toBeUndefined();
    expect(p && (p as unknown as Record<string, unknown>).archivos).toBeUndefined();
  });

  it("rechaza punteros incompletos", () => {
    expect(normalizarPuntero({ id: "x" })).toBeNull();
    expect(normalizarPuntero(null)).toBeNull();
    expect(normalizarPuntero("texto")).toBeNull();
  });

  it("conserva la semilla aunque el registro venga vacío", () => {
    const reg = normalizarRegistro(null);
    expect(reg.version).toBe(1);
    expect(reg.capas.some((c) => c.id === "produccion-starseed")).toBe(true);
  });

  it("funde la capa guardada con la semilla sin duplicar", () => {
    const fusion = fusionarConSemilla([
      { ...SEMILLA_CAPAS[0], nombre: "Producción viva" },
      {
        id: "otra", nombre: "Otra", nodo: "maggabox", rutaRelativa: "r",
        driveFolderId: null, canal: null, estado: "propuesta",
      },
    ]);
    expect(fusion).toHaveLength(2);
    expect(fusion.find((c) => c.id === "produccion-starseed")?.nombre).toBe("Producción viva");
  });

  it("serializa solo punteros, nunca contenido", () => {
    const conContenido = { ...SEMILLA_CAPAS[0], contenido: "privado" };
    const reg = serializarRegistro([conContenido]);
    expect(JSON.stringify(reg)).not.toContain("privado");
    expect(JSON.stringify(reg)).not.toContain("contenido");
  });
});

describe("manifiesto de la capa", () => {
  it("valida la forma esperada", () => {
    expect(validarManifiesto({ version: 1, capaId: "c", capaNombre: "C", actualizado: "hoy", entradas: [entrada()] })).toBe(true);
    expect(validarManifiesto({ version: 1, capaId: "c", capaNombre: "C", entradas: [] })).toBe(true);
    expect(validarManifiesto({ entradas: [] })).toBe(false);
    expect(validarManifiesto(null)).toBe(false);
  });

  it("parsea JSON y explica el fallo", () => {
    const bien = parsearManifiesto(JSON.stringify({ version: 1, capaId: "c", capaNombre: "C", actualizado: "hoy", entradas: [entrada()] }));
    expect(bien.ok).toBe(true);
    if (bien.ok) expect(bien.manifiesto.entradas[0].nombre).toBe("a.md");
    const mal = parsearManifiesto("{no es json");
    expect(mal.ok).toBe(false);
  });

  it("normaliza campos ausentes de una entrada", () => {
    const e = normalizarEntrada({ nombre: "x", rutaRelativa: "y" });
    expect(e).toMatchObject({ driveId: null, sha256: "", sizeBytes: 0, origen: "maggabox", tipo: "archivo" });
  });

  it("acepta el manifiesto snake_case que escribe la Maggabox", () => {
    const json = JSON.stringify({
      version: 1, capa_id: "produccion-starseed", capa_nombre: "Producción StarSeed", actualizado: "2026-12-01",
      entradas: [{
        nombre: "a.md", ruta_relativa: `${BASE}/P/E/a.md`, drive_id: "d1", sha256: "aaa",
        size_bytes: 10, mtime: "x", origen: "ambos", tipo: "archivo", ausente_desde: null,
      }],
    });
    const r = parsearManifiesto(json);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.manifiesto.capaId).toBe("produccion-starseed");
      expect(r.manifiesto.entradas[0]).toMatchObject({ rutaRelativa: `${BASE}/P/E/a.md`, driveId: "d1", sizeBytes: 10 });
    }
  });
});

describe("puntero snake_case", () => {
  it("acepta el registro de la capa tal como lo publica la Maggabox", () => {
    const p = normalizarPuntero({
      id: "x", nombre: "X", maggabox_ruta: "r", drive_id_raiz: "d", canal_metagenesis: "c", estado: "activa",
    });
    expect(p).toMatchObject({ nodo: "maggabox", rutaRelativa: "r", driveFolderId: "d", canal: "c", estado: "activa" });
  });
});

describe("fusión e insignias", () => {
  it("mismo contenido → en ambos", () => {
    const r = fusionarEntradas([entrada()], [entrada({ driveId: "d1" })]);
    expect(r).toHaveLength(1);
    expect(r[0].origen).toBe("ambos");
    expect(r[0].driveId).toBe("d1");
    expect(insigniaDeEntrada(r[0])).toBe("en ambos");
  });

  it("contenido distinto → difiere", () => {
    const r = fusionarEntradas([entrada({ sha256: "aaa" })], [entrada({ sha256: "bbb" })]);
    expect(r[0].origen).toBe("conflicto");
    expect(insigniaDeEntrada(r[0])).toBe("difiere");
  });

  it("solo nodo y solo Drive conservan su origen", () => {
    const r = fusionarEntradas(
      [entrada({ rutaRelativa: "n/f.md" })],
      [entrada({ rutaRelativa: "d/f.md", sha256: "zzz" })],
    );
    expect(r.find((e) => e.rutaRelativa === "n/f.md")?.origen).toBe("maggabox");
    expect(r.find((e) => e.rutaRelativa === "d/f.md")?.origen).toBe("drive");
  });

  it("sin nodo, lo que solo está en Maggabox queda fuera de línea", () => {
    expect(insigniaDeEntrada(entrada({ origen: "maggabox" }), { nodoEnLinea: false })).toBe("fuera de línea");
    expect(insigniaDeEntrada(entrada({ origen: "ambos" }), { nodoEnLinea: false })).toBe("Drive");
    expect(insigniaDeEntrada(entrada({ origen: "ausente" }))).toBe("fuera de línea");
  });
});

describe("árbol categorías → proyectos → etapas → archivos", () => {
  it("construye el árbol y recorta la base del nodo", () => {
    const arbol = construirArbol([
      entrada({ rutaRelativa: `${BASE}/Película/Guion/a.md` }),
      entrada({ nombre: "b.mp4", rutaRelativa: `${BASE}/Película/Montaje/b.mp4` }),
      entrada({ nombre: "c.md", rutaRelativa: `${BASE}/Explicativo/Guion/c.md` }),
    ], { baseRuta: BASE, nombreRaiz: "Producción" });
    expect(arbol.nombre).toBe("Producción");
    expect(arbol.hijos.map((h) => h.nombre)).toEqual(["Explicativo", "Película"]);
    const pelicula = arbol.hijos.find((h) => h.nombre === "Película");
    expect(pelicula?.hijos.map((h) => h.nombre)).toEqual(["Guion", "Montaje"]);
    expect(pelicula?.hijos[0].hijos[0].tipo).toBe("archivo");
    expect(contarArchivos(arbol)).toBe(3);
  });

  it("pone carpetas antes que archivos y conserva los sueltos", () => {
    const arbol = construirArbol([
      entrada({ nombre: "raiz.md", rutaRelativa: "raiz.md" }),
      entrada({ nombre: "x.md", rutaRelativa: "Carpeta/x.md" }),
    ]);
    expect(arbol.hijos[0].tipo).toBe("carpeta");
    expect(contarArchivos(arbol)).toBe(2);
  });
});

describe("estado de la capa", () => {
  it("dice qué falta y nunca finge una lista vacía", () => {
    expect(estadoCapa({ nodoEnLinea: false, driveConectado: false, totalEntradas: 0 }).tono).toBe("error");
    expect(estadoCapa({ nodoEnLinea: false, driveConectado: true, totalEntradas: 2 }).mensaje).toContain("Drive");
    expect(estadoCapa({ nodoEnLinea: true, driveConectado: false, totalEntradas: 2 }).mensaje).toContain("Maggabox");
    expect(estadoCapa({ nodoEnLinea: true, driveConectado: true, totalEntradas: 0 }).tono).toBe("aviso");
    expect(estadoCapa({ nodoEnLinea: true, driveConectado: true, totalEntradas: 1 }).mensaje).toContain("1 archivo");
    expect(estadoCapa({ nodoEnLinea: true, driveConectado: true, totalEntradas: 3 }).mensaje).toContain("3 archivos");
  });
});
