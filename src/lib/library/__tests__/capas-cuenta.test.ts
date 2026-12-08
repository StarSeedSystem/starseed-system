import { describe, it, expect } from "vitest";
import {
  CLAVE_REGISTRO_CAPAS,
  crearPunteroProduccionStarSeed,
  punterosIniciales,
  crearRegistroCapasInicial,
  fusionarRegistrosCapas,
  normalizarRegistro,
  leerManifiestoDesdeJSON,
  construirArbolDesdeManifiesto,
  badgeToLabel,
  badgeToVariant,
  determinarOrigenArchivo,
  determinarOrigenDesdeArchivo,
  estadoCapaCargando,
  estadoCapaSinNodo,
  estadoCapaSinDrive,
  estadoCapaSinFuentes,
  estadoCapaError,
  estadoCapaLista,
  filtrarArbolPorBusqueda,
  contarArchivosEnArbol,
  obtenerEstadisticasCapa,
  esFechaISOValida,
  type ManifiestoCapa,
  type RegistroCapasCuenta,
} from "../capas-cuenta";

const manifiesto: ManifiestoCapa = {
  version: 1,
  actualizadoEn: "2026-12-01T10:00:00Z",
  categorias: [
    {
      id: "cat-1",
      nombre: "Películas",
      proyectos: [
        {
          id: "proj-1",
          nombre: "Génesis del símbolo",
          etapas: [
            {
              id: "etapa-1",
              nombre: "01-guion",
              archivos: [
                {
                  id: "arch-1",
                  nombre: "guion.md",
                  tamaño: 2048,
                  mtime: "2026-11-15T10:00:00Z",
                  origen: "ambos",
                  driveId: "drive-1",
                  maggaboxRuta: "01-guion/guion.md",
                  enlaceDrive: "https://drive.google.com/file/d/drive-1",
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "cat-2",
      nombre: "Explicativos",
      proyectos: [
        {
          id: "proj-2",
          nombre: "OS Overview",
          etapas: [
            {
              id: "etapa-2",
              nombre: "05-referencias",
              archivos: [
                { id: "arch-2", nombre: "refs.md", tamaño: 512, mtime: "", origen: "drive", driveId: "drive-2" },
                { id: "arch-3", nombre: "notas.txt", tamaño: 10, mtime: "", origen: "maggabox", maggaboxRuta: "notas.txt" },
              ],
            },
          ],
        },
      ],
    },
  ],
};

describe("capas-cuenta · registro y semilla", () => {
  it("crea la semilla de Producción StarSeed con sus punteros", () => {
    const puntero = crearPunteroProduccionStarSeed("uid-123");
    expect(puntero.id).toBe("capa-produccion-uid-123");
    expect(puntero.nombre).toBe("Producción StarSeed");
    expect(puntero.nodo).toBe("maggabox");
    expect(puntero.rutaRelativa).toBe("capas_privadas/maggasukha/produccion-starseed");
    expect(puntero.driveRootId).toBe("1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY");
    expect(puntero.canalMetaGenesis).toBe("Producción audiovisual · diseño");
  });

  it("usa la clave de registro de la cuenta", () => {
    expect(CLAVE_REGISTRO_CAPAS).toBe("library-capas");
  });

  it("siembra un registro con una capa", () => {
    expect(punterosIniciales("u")).toHaveLength(1);
    const registro = crearRegistroCapasInicial("u");
    expect(registro.capas).toHaveLength(1);
    expect(registro.capas[0].id).toBe("capa-produccion-u");
  });

  it("fusiona registros por id sin duplicar y gana lo entrante", () => {
    const actual: RegistroCapasCuenta = {
      capas: [
        { id: "a", nombre: "A", nodo: "maggabox", rutaRelativa: "a" },
        { id: "b", nombre: "B", nodo: "drive", rutaRelativa: "b" },
      ],
      actualizado: "2026-01-01T00:00:00Z",
    };
    const entrante: RegistroCapasCuenta = {
      capas: [
        { id: "b", nombre: "B nueva", nodo: "drive", rutaRelativa: "b2" },
        { id: "c", nombre: "C", nodo: "neurona", rutaRelativa: "c" },
      ],
      actualizado: "2026-01-02T00:00:00Z",
    };
    const fusion = fusionarRegistrosCapas(actual, entrante);
    expect(fusion.capas.map((c) => c.id).sort()).toEqual(["a", "b", "c"]);
    expect(fusion.capas.find((c) => c.id === "b")?.nombre).toBe("B nueva");
  });

  it("normaliza un registro válido y descarta punteros rotos", () => {
    const normalizado = normalizarRegistro({
      capas: [
        { id: "ok", nombre: "Ok", nodo: "drive", rutaRelativa: "r", driveRootId: "d" },
        { id: 3, nombre: "roto" },
      ],
      actualizado: "2026-01-01T00:00:00Z",
    });
    expect(normalizado?.capas).toHaveLength(1);
    expect(normalizado?.capas[0].nodo).toBe("drive");
    expect(normalizarRegistro(null)).toBeNull();
    expect(normalizarRegistro({ capas: "no" })).toBeNull();
  });
});

describe("capas-cuenta · manifiesto y árbol", () => {
  it("parsea un manifiesto válido y rechaza el inválido", () => {
    expect(leerManifiestoDesdeJSON(JSON.stringify(manifiesto))?.version).toBe(1);
    expect(leerManifiestoDesdeJSON("no es json")).toBeNull();
    expect(leerManifiestoDesdeJSON('{"version":1}')).toBeNull();
  });

  it("construye el árbol categoría → proyecto → etapa → archivo", () => {
    const arbol = construirArbolDesdeManifiesto(manifiesto);
    expect(arbol).toHaveLength(2);
    expect(arbol[0].tipo).toBe("categoria");
    const proyecto = arbol[0].hijos?.[0];
    expect(proyecto?.tipo).toBe("proyecto");
    const etapa = proyecto?.hijos?.[0];
    expect(etapa?.tipo).toBe("etapa");
    const archivo = etapa?.hijos?.[0];
    expect(archivo?.tipo).toBe("archivo");
    expect(archivo?.nombre).toBe("guion.md");
    expect(archivo?.badge).toBe("ambos");
  });

  it("filtra por nombre y conserva a los ancestros", () => {
    const arbol = construirArbolDesdeManifiesto(manifiesto);
    const filtrado = filtrarArbolPorBusqueda(arbol, "refs");
    expect(filtrado).toHaveLength(1);
    expect(filtrado[0].nombre).toBe("Explicativos");
    expect(filtrado[0].hijos?.[0].hijos?.[0].hijos).toHaveLength(1);
    expect(filtrarArbolPorBusqueda(arbol, "")).toEqual(arbol);
    expect(filtrarArbolPorBusqueda(arbol, "inexistente")).toHaveLength(0);
  });

  it("cuenta archivos y estadísticas", () => {
    const arbol = construirArbolDesdeManifiesto(manifiesto);
    expect(contarArchivosEnArbol(arbol)).toBe(3);
    const stats = obtenerEstadisticasCapa(estadoCapaLista(crearPunteroProduccionStarSeed("u"), manifiesto));
    expect(stats).toEqual({ categorias: 2, proyectos: 2, etapas: 2, archivos: 3 });
    expect(obtenerEstadisticasCapa(estadoCapaCargando(crearPunteroProduccionStarSeed("u")))).toEqual({
      categorias: 0,
      proyectos: 0,
      etapas: 0,
      archivos: 0,
    });
  });
});

describe("capas-cuenta · insignias y estados", () => {
  it("traduce cada origen a etiqueta y variante", () => {
    expect(badgeToLabel("maggabox")).toBe("Maggabox");
    expect(badgeToLabel("drive")).toBe("Drive");
    expect(badgeToLabel("ambos")).toBe("En ambos");
    expect(badgeToLabel("difiere")).toBe("Difiere");
    expect(badgeToLabel("fuera-de-linea")).toBe("Fuera de línea");
    expect(badgeToVariant("difiere")).toBe("destructive");
    expect(badgeToVariant("ambos")).toBe("outline");
  });

  it("determina el origen por presencia y sha", () => {
    expect(determinarOrigenArchivo(true, false)).toBe("maggabox");
    expect(determinarOrigenArchivo(false, true)).toBe("drive");
    expect(determinarOrigenArchivo(true, true, "a", "a")).toBe("ambos");
    expect(determinarOrigenArchivo(true, true, "a", "b")).toBe("difiere");
    expect(determinarOrigenArchivo(false, false)).toBe("fuera-de-linea");
    expect(determinarOrigenDesdeArchivo(null)).toBe("fuera-de-linea");
    expect(determinarOrigenDesdeArchivo(manifiesto.categorias[0].proyectos[0].etapas[0].archivos[0])).toBe("ambos");
  });

  it("crea estados honestos sin listas fingidas", () => {
    const puntero = crearPunteroProduccionStarSeed("u");
    expect(estadoCapaSinNodo(puntero).error).toContain("no está en línea");
    expect(estadoCapaSinDrive(puntero).error).toContain("sesión de Drive ha caducado");
    expect(estadoCapaSinFuentes(puntero).error).toContain("no está en línea");
    expect(estadoCapaError(puntero, "fallo").estado).toBe("error");
    expect(estadoCapaLista(puntero, manifiesto).puntero.versionManifiesto).toBe(1);
    expect(estadoCapaCargando(puntero).estado).toBe("cargando");
  });

  it("valida fechas ISO válidas e inválidas", () => {
    expect(esFechaISOValida("2026-12-01T10:00:00Z")).toBe(true);
    expect(esFechaISOValida("2026-12-01T10:00:00.123Z")).toBe(true);
    expect(esFechaISOValida("invalid")).toBe(false);
    expect(esFechaISOValida("2026-12-01")).toBe(false);
    expect(esFechaISOValida("")).toBe(false);
    expect(esFechaISOValida("2026-13-01T10:00:00Z")).toBe(false);
  });

  it("rechaza manifiestos con fecha actualizado inválida", () => {
    const raw = JSON.parse(JSON.stringify(manifiesto));
    raw.actualizadoEn = "invalid-date";
    expect(leerManifiestoDesdeJSON(JSON.stringify(raw))).toBeNull();
  });
});
