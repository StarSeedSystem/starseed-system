import { describe, it, expect } from "vitest";
import {
  SEMILLA_PRODUCCION_STARSEED,
  CLAVE_REGISTRO_CAPAS,
  crearRegistroCapasInicial,
  fusionarRegistrosCapas,
  obtenerInsigniasEntrada,
  construirArbolDesdeManifiesto,
  filtrarHijos,
  ordenarPorNombre,
  obtenerRutaCompleta,
  normalizarEntradasManifiesto,
  type PunteroCapa,
  type RegistroCapasCuenta,
  type EntradaManifiesto,
  type ArbolCapa,
  type InsigniaCapa,
} from "../capas-cuenta";

describe("capas-cuenta", () => {
  describe("SEMILLA_PRODUCCION_STARSEED", () => {
    it("debe tener los valores correctos de la semilla", () => {
      expect(SEMILLA_PRODUCCION_STARSEED.id).toBe("produccion-starseed");
      expect(SEMILLA_PRODUCCION_STARSEED.nombre).toBe("Producción StarSeed");
      expect(SEMILLA_PRODUCCION_STARSEED.nodo).toBe("maggabox");
      expect(SEMILLA_PRODUCCION_STARSEED.rutaRelativa).toBe("capas_privadas/maggasukha/produccion-starseed");
      expect(SEMILLA_PRODUCCION_STARSEED.driveRootId).toBe("1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY");
      expect(SEMILLA_PRODUCCION_STARSEED.canal).toBe("Producción audiovisual · diseño");
    });
  });

  describe("CLAVE_REGISTRO_CAPAS", () => {
    it("debe ser 'library-capas'", () => {
      expect(CLAVE_REGISTRO_CAPAS).toBe("library-capas");
    });
  });

  describe("crearRegistroCapasInicial", () => {
    it("debe crear un registro con la semilla de producción", () => {
      const registro = crearRegistroCapasInicial();
      expect(registro.capas).toHaveLength(1);
      expect(registro.capas[0]).toEqual(SEMILLA_PRODUCCION_STARSEED);
      expect(registro.actualizado).toBeDefined();
    });

    it("debe generar timestamps ISO válidos", () => {
      const registro = crearRegistroCapasInicial();
      const fecha = new Date(registro.actualizado);
      expect(fecha.toString()).not.toBe("Invalid Date");
    });
  });

  describe("fusionarRegistrosCapas", () => {
    it("debe fusionar dos registros sin duplicados por id", () => {
      const actual: RegistroCapasCuenta = {
        capas: [
          { id: "capa-1", nombre: "Capa 1", nodo: "maggabox", rutaRelativa: "ruta/1" },
          { id: "capa-2", nombre: "Capa 2", nodo: "drive", rutaRelativa: "ruta/2" },
        ],
        actualizado: "2024-01-01T00:00:00.000Z",
      };
      const entrante: RegistroCapasCuenta = {
        capas: [
          { id: "capa-2", nombre: "Capa 2 Actualizada", nodo: "drive", rutaRelativa: "ruta/2/nueva" },
          { id: "capa-3", nombre: "Capa 3", nodo: "neurona", rutaRelativa: "ruta/3" },
        ],
        actualizado: "2024-01-02T00:00:00.000Z",
      };
      const fusionado = fusionarRegistrosCapas(actual, entrante);
      expect(fusionado.capas).toHaveLength(3);
      const ids = fusionado.capas.map((c) => c.id).sort();
      expect(ids).toEqual(["capa-1", "capa-2", "capa-3"]);
      const capa2 = fusionado.capas.find((c) => c.id === "capa-2");
      expect(capa2?.nombre).toBe("Capa 2 Actualizada");
      expect(capa2?.rutaRelativa).toBe("ruta/2/nueva");
    });

    it("debe manejar registro actual vacío", () => {
      const actual: RegistroCapasCuenta = { capas: [], actualizado: "2024-01-01T00:00:00.000Z" };
      const entrante: RegistroCapasCuenta = {
        capas: [{ id: "capa-1", nombre: "Capa 1", nodo: "maggabox", rutaRelativa: "ruta/1" }],
        actualizado: "2024-01-02T00:00:00.000Z",
      };
      const fusionado = fusionarRegistrosCapas(actual, entrante);
      expect(fusionado.capas).toHaveLength(1);
    });

    it("debe manejar registro entrante vacío", () => {
      const actual: RegistroCapasCuenta = {
        capas: [{ id: "capa-1", nombre: "Capa 1", nodo: "maggabox", rutaRelativa: "ruta/1" }],
        actualizado: "2024-01-01T00:00:00.000Z",
      };
      const entrante: RegistroCapasCuenta = { capas: [], actualizado: "2024-01-02T00:00:00.000Z" };
      const fusionado = fusionarRegistrosCapas(actual, entrante);
      expect(fusionado.capas).toHaveLength(1);
    });
  });

  describe("obtenerInsigniasEntrada", () => {
    const entradaBase: EntradaManifiesto = {
      id: "test-1",
      nombre: "Test",
      tipo: "archivo",
      rutaRelativa: "test/archivo.txt",
    };

    it("debe devolver ['ambos'] cuando tiene Maggabox y Drive con mismo sha", () => {
      const insignias = obtenerInsigniasEntrada(entradaBase, true, true, "sha123", "sha123");
      expect(insignias).toEqual(["ambos"]);
    });

    it("debe devolver ['ambos', 'difiere'] cuando tiene ambos pero sha distinto", () => {
      const insignias = obtenerInsigniasEntrada(entradaBase, true, true, "sha123", "sha456");
      expect(insignias).toContain("ambos");
      expect(insignias).toContain("difiere");
    });

    it("debe devolver ['maggabox'] cuando solo tiene Maggabox", () => {
      const insignias = obtenerInsigniasEntrada(entradaBase, true, false, "sha123");
      expect(insignias).toEqual(["maggabox"]);
    });

    it("debe devolver ['drive'] cuando solo tiene Drive", () => {
      const insignias = obtenerInsigniasEntrada(entradaBase, false, true, undefined, "sha123");
      expect(insignias).toEqual(["drive"]);
    });

    it("debe devolver ['fuera-de-linea'] cuando no tiene ninguno", () => {
      const insignias = obtenerInsigniasEntrada(entradaBase, false, false);
      expect(insignias).toEqual(["fuera-de-linea"]);
    });
  });

  describe("construirArbolDesdeManifiesto", () => {
    const entradas: EntradaManifiesto[] = [
      { id: "cat-1", nombre: "Categoría 1", tipo: "categoria", rutaRelativa: "cat1" },
      { id: "cat-2", nombre: "Categoría 2", tipo: "categoria", rutaRelativa: "cat2" },
      { id: "proj-1", nombre: "Proyecto 1", tipo: "proyecto", padreId: "cat-1", rutaRelativa: "cat1/proj1" },
      { id: "proj-2", nombre: "Proyecto 2", tipo: "proyecto", padreId: "cat-2", rutaRelativa: "cat2/proj2" },
      { id: "stage-1", nombre: "Etapa 1", tipo: "etapa", padreId: "proj-1", rutaRelativa: "cat1/proj1/stage1" },
      { id: "file-1", nombre: "Archivo 1", tipo: "archivo", padreId: "stage-1", rutaRelativa: "cat1/proj1/stage1/file1" },
      { id: "file-2", nombre: "Archivo 2", tipo: "archivo", padreId: "stage-1", rutaRelativa: "cat1/proj1/stage1/file2" },
    ];

    it("debe separar correctamente por tipo", () => {
      const arbol = construirArbolDesdeManifiesto(entradas);
      expect(arbol.categorias).toHaveLength(2);
      expect(arbol.proyectos).toHaveLength(2);
      expect(arbol.etapas).toHaveLength(1);
      expect(arbol.archivos).toHaveLength(2);
    });

    it("debe mantener las entradas completas", () => {
      const arbol = construirArbolDesdeManifiesto(entradas);
      expect(arbol.categorias[0].id).toBe("cat-1");
      expect(arbol.proyectos[0].padreId).toBe("cat-1");
      expect(arbol.etapas[0].padreId).toBe("proj-1");
      expect(arbol.archivos[0].padreId).toBe("stage-1");
    });
  });

  describe("filtrarHijos", () => {
    const entradas: EntradaManifiesto[] = [
      { id: "1", nombre: "Padre", tipo: "categoria", rutaRelativa: "padre" },
      { id: "2", nombre: "Hijo 1", tipo: "proyecto", padreId: "1", rutaRelativa: "padre/hijo1" },
      { id: "3", nombre: "Hijo 2", tipo: "proyecto", padreId: "1", rutaRelativa: "padre/hijo2" },
      { id: "4", nombre: "Otro", tipo: "categoria", rutaRelativa: "otro" },
    ];

    it("debe filtrar hijos de un padre dado", () => {
      const hijos = filtrarHijos(entradas, "1");
      expect(hijos).toHaveLength(2);
      expect(hijos.map((h) => h.id).sort()).toEqual(["2", "3"]);
    });

    it("debe devolver array vacío para padre inexistente", () => {
      const hijos = filtrarHijos(entradas, "inexistente");
      expect(hijos).toHaveLength(0);
    });

    it("debe devolver array vacío para entrada sin hijos", () => {
      const hijos = filtrarHijos(entradas, "2");
      expect(hijos).toHaveLength(0);
    });
  });

  describe("ordenarPorNombre", () => {
    it("debe ordenar alfabéticamente en español", () => {
      const items = [
        { id: "1", nombre: "Zeta" },
        { id: "2", nombre: "Alpha" },
        { id: "3", nombre: "Beta" },
        { id: "4", nombre: "Álvaro" },
      ];
      const ordenados = ordenarPorNombre(items);
      expect(ordenados.map((i) => i.nombre)).toEqual(["Alpha", "Álvaro", "Beta", "Zeta"]);
    });

    it("no debe mutar el array original", () => {
      const items = [{ id: "1", nombre: "Zeta" }, { id: "2", nombre: "Alpha" }];
      const original = [...items];
      ordenarPorNombre(items);
      expect(items).toEqual(original);
    });
  });

  describe("obtenerRutaCompleta", () => {
    const entradas: EntradaManifiesto[] = [
      { id: "cat", nombre: "Categoría", tipo: "categoria", rutaRelativa: "cat" },
      { id: "proj", nombre: "Proyecto", tipo: "proyecto", padreId: "cat", rutaRelativa: "cat/proj" },
      { id: "stage", nombre: "Etapa", tipo: "etapa", padreId: "proj", rutaRelativa: "cat/proj/stage" },
      { id: "file", nombre: "Archivo", tipo: "archivo", padreId: "stage", rutaRelativa: "cat/proj/stage/file" },
    ];

    it("debe construir la ruta completa desde la raíz", () => {
      const archivo = entradas.find((e) => e.id === "file")!;
      const ruta = obtenerRutaCompleta(archivo, entradas);
      expect(ruta).toBe("Categoría / Proyecto / Etapa / Archivo");
    });

    it("debe manejar entrada raíz sin padre", () => {
      const cat = entradas.find((e) => e.id === "cat")!;
      const ruta = obtenerRutaCompleta(cat, entradas);
      expect(ruta).toBe("Categoría");
    });

    it("debe manejar padre faltante graciosamente", () => {
      const entradasIncompletas: EntradaManifiesto[] = [
        { id: "file", nombre: "Archivo", tipo: "archivo", padreId: "fantasma", rutaRelativa: "fantasma/file" },
      ];
      const ruta = obtenerRutaCompleta(entradasIncompletas[0], entradasIncompletas);
      expect(ruta).toBe("Archivo");
    });
  });

  describe("normalizarEntradasManifiesto", () => {
    it("debe normalizar un objeto con array entradas válido", () => {
      const raw = {
        entradas: [
          { id: "1", nombre: "Test", tipo: "archivo", rutaRelativa: "test.txt", mime: "text/plain", tamaño: 100, sha256: "abc", mtime: "2024-01-01T00:00:00.000Z", origen: "maggabox", enlaceDrive: "http://drive", enlaceMaggabox: "http://maggabox", insignias: ["maggabox"] },
          { id: "2", nombre: "Test2", tipo: "proyecto", rutaRelativa: "proyecto/" },
        ],
      };
      const resultado = normalizarEntradasManifiesto(raw);
      expect(resultado).toHaveLength(2);
      expect(resultado[0].id).toBe("1");
      expect(resultado[0].mime).toBe("text/plain");
      expect(resultado[0].tamaño).toBe(100);
      expect(resultado[0].insignias).toEqual(["maggabox"]);
    });

    it("debe devolver array vacío para entrada inválida", () => {
      expect(normalizarEntradasManifiesto(null)).toEqual([]);
      expect(normalizarEntradasManifiesto({})).toEqual([]);
      expect(normalizarEntradasManifiesto({ entradas: "no-array" })).toEqual([]);
      expect(normalizarEntradasManifiesto({ entradas: [] })).toEqual([]);
    });

    it("debe filtrar entradas sin id, nombre o rutaRelativa", () => {
      const raw = {
        entradas: [
          { id: "1", nombre: "Válido", tipo: "archivo", rutaRelativa: "valido.txt" },
          { nombre: "Sin id", tipo: "archivo", rutaRelativa: "sin-id.txt" },
          { id: "2", tipo: "archivo", rutaRelativa: "sin-nombre.txt" },
          { id: "3", nombre: "Sin ruta", tipo: "archivo" },
        ],
      };
      const resultado = normalizarEntradasManifiesto(raw);
      expect(resultado).toHaveLength(1);
      expect(resultado[0].id).toBe("1");
    });

    it("debe manejar insignias no array", () => {
      const raw = {
        entradas: [
          { id: "1", nombre: "Test", tipo: "archivo", rutaRelativa: "test.txt", insignias: "no-array" },
          { id: "2", nombre: "Test2", tipo: "archivo", rutaRelativa: "test2.txt", insignias: ["maggabox", 123, "drive"] },
        ],
      };
      const resultado = normalizarEntradasManifiesto(raw);
      expect(resultado[0].insignias).toBeUndefined();
      expect(resultado[1].insignias).toEqual(["maggabox", "drive"]);
    });
  });
});