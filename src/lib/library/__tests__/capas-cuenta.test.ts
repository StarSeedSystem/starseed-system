import { describe, it, expect } from "vitest";
import {
  crearPunteroProduccionStarSeed,
  punterosIniciales,
  leerManifiestoDesdeJSON,
  construirArbolDesdeManifiesto,
  badgeToLabel,
  badgeToVariant,
  determinarOrigenArchivo,
  estadoCapaSinNodo,
  estadoCapaSinDrive,
  estadoCapaError,
  estadoCapaLista,
  estadoCapaCargando,
  filtrarArbolPorBusqueda,
  contarArchivosEnArbol,
  obtenerEstadisticasCapa,
  CLAVE_REGISTRO_CAPAS,
  crearRegistroCapasInicial,
  punterosDesdeRegistro,
} from "../capas-cuenta";
import type { ManifiestoCapa, ArchivoManifiesto, ArbolCapaNodo } from "../capas-cuenta";

describe("capas-cuenta - Punteros", () => {
  it("crea el puntero semilla de Producción StarSeed con todos los campos", () => {
    const puntero = crearPunteroProduccionStarSeed("uid-123");

    expect(puntero.id).toBe("capa-produccion-uid-123");
    expect(puntero.nombre).toBe("Producción StarSeed");
    expect(puntero.nodo).toBe("maggabox");
    expect(puntero.rutaRelativa).toBe("capas_privadas/maggasukha/produccion-starseed");
    expect(puntero.driveRootId).toBe("1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY");
    expect(puntero.canalMetaGenesis).toBe("Producción audiovisual · diseño");
    expect(puntero.versionManifiesto).toBe(0);
    expect(puntero.actualizadoEn).toBeDefined();
  });

  it("devuelve array con el puntero semilla", () => {
    const punteros = punterosIniciales("uid-456");

    expect(punteros).toHaveLength(1);
    expect(punteros[0].id).toBe("capa-produccion-uid-456");
  });
});

describe("capas-cuenta - Manifiesto", () => {
  const manifiestoValido: ManifiestoCapa = {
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
                    mime: "text/markdown",
                    tamaño: 2048,
                    sha256: "abc123",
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
    ],
  };

  it("parsea JSON válido a ManifiestoCapa", () => {
    const json = JSON.stringify(manifiestoValido);
    const resultado = leerManifiestoDesdeJSON(json);

    expect(resultado).not.toBeNull();
    expect(resultado!.version).toBe(1);
    expect(resultado!.categorias).toHaveLength(1);
  });

  it("devuelve null para JSON inválido", () => {
    expect(leerManifiestoDesdeJSON("no es json")).toBeNull();
    expect(leerManifiestoDesdeJSON('{"version": 1}')).toBeNull();
    expect(leerManifiestoDesdeJSON('{"version": 1, "categorias": "no es array"}')).toBeNull();
  });

  it("construye árbol jerárquico desde manifiesto", () => {
    const arbol = construirArbolDesdeManifiesto(manifiestoValido);

    expect(arbol).toHaveLength(1);
    expect(arbol[0].tipo).toBe("categoria");
    expect(arbol[0].nombre).toBe("Películas");
    expect(arbol[0].hijos).toHaveLength(1);
    expect(arbol[0].hijos![0].tipo).toBe("proyecto");
    expect(arbol[0].hijos![0].nombre).toBe("Génesis del símbolo");
    expect(arbol[0].hijos![0].hijos).toHaveLength(1);
    expect(arbol[0].hijos![0].hijos![0].tipo).toBe("etapa");
    expect(arbol[0].hijos![0].hijos![0].nombre).toBe("01-guion");
    expect(arbol[0].hijos![0].hijos![0].hijos).toHaveLength(1);
    expect(arbol[0].hijos![0].hijos![0].hijos![0].tipo).toBe("archivo");
    expect(arbol[0].hijos![0].hijos![0].hijos![0].nombre).toBe("guion.md");
    expect(arbol[0].hijos![0].hijos![0].hijos![0].archivo).toBeDefined();
    expect(arbol[0].hijos![0].hijos![0].hijos![0].badge).toBe("ambos");
  });
});

describe("capas-cuenta - Badges", () => {
  it("convierte origen a etiqueta legible", () => {
    expect(badgeToLabel("maggabox")).toBe("Maggabox");
    expect(badgeToLabel("drive")).toBe("Drive");
    expect(badgeToLabel("ambos")).toBe("En ambos");
    expect(badgeToLabel("difiere")).toBe("Difiere");
    expect(badgeToLabel("fuera-de-linea")).toBe("Fuera de línea");
  });

  it("convierte origen a variante de badge", () => {
    expect(badgeToVariant("maggabox")).toBe("default");
    expect(badgeToVariant("drive")).toBe("secondary");
    expect(badgeToVariant("ambos")).toBe("outline");
    expect(badgeToVariant("difiere")).toBe("destructive");
    expect(badgeToVariant("fuera-de-linea")).toBe("outline");
  });

  it("determina origen: solo Maggabox", () => {
    expect(determinarOrigenArchivo(true, false)).toBe("maggabox");
  });

  it("determina origen: solo Drive", () => {
    expect(determinarOrigenArchivo(false, true)).toBe("drive");
  });

  it("determina origen: en ambos con mismo SHA", () => {
    expect(determinarOrigenArchivo(true, true, "abc123", "abc123")).toBe("ambos");
  });

  it("determina origen: en ambos con SHA diferente", () => {
    expect(determinarOrigenArchivo(true, true, "abc123", "def456")).toBe("difiere");
  });

  it("determina origen: en ambos sin SHA", () => {
    expect(determinarOrigenArchivo(true, true, undefined, undefined)).toBe("ambos");
    expect(determinarOrigenArchivo(true, true, "abc123", undefined)).toBe("ambos");
  });

  it("determina origen: fuera de línea", () => {
    expect(determinarOrigenArchivo(false, false)).toBe("fuera-de-linea");
  });
});

describe("capas-cuenta - Estados de capa", () => {
  const puntero = crearPunteroProduccionStarSeed("uid-test");

  it("crea estado sin nodo", () => {
    const estado = estadoCapaSinNodo(puntero);

    expect(estado.estado).toBe("sin-nodo");
    expect(estado.error).toContain("no está en línea");
    expect(estado.manifiesto).toBeNull();
  });

  it("crea estado sin Drive", () => {
    const estado = estadoCapaSinDrive(puntero);

    expect(estado.estado).toBe("sin-drive");
    expect(estado.error).toContain("sesión de Drive ha caducado");
    expect(estado.manifiesto).toBeNull();
  });

  it("crea estado error genérico", () => {
    const estado = estadoCapaError(puntero, "Error de red");

    expect(estado.estado).toBe("error");
    expect(estado.error).toBe("Error de red");
    expect(estado.manifiesto).toBeNull();
  });

  it("crea estado listo con manifiesto", () => {
    const manifiesto: ManifiestoCapa = {
      version: 2,
      actualizadoEn: "2026-12-01T12:00:00Z",
      categorias: [],
    };
    const estado = estadoCapaLista(puntero, manifiesto);

    expect(estado.estado).toBe("listo");
    expect(estado.manifiesto).toEqual(manifiesto);
    expect(estado.puntero.versionManifiesto).toBe(2);
    expect(estado.error).toBeUndefined();
  });

  it("crea estado cargando", () => {
    const estado = estadoCapaCargando(puntero);

    expect(estado.estado).toBe("cargando");
    expect(estado.manifiesto).toBeNull();
  });
});

describe("capas-cuenta - Filtrado y utilidades de árbol", () => {
  const arbolEjemplo: ArbolCapaNodo[] = [
    {
      tipo: "categoria",
      id: "cat-1",
      nombre: "Películas",
      hijos: [
        {
          tipo: "proyecto",
          id: "proj-1",
          nombre: "Génesis",
          hijos: [
            {
              tipo: "etapa",
              id: "etapa-1",
              nombre: "01-guion",
              hijos: [
                { tipo: "archivo", id: "arch-1", nombre: "guion.md" },
                { tipo: "archivo", id: "arch-2", nombre: "storyboard.pdf" },
              ],
            },
          ],
        },
        {
          tipo: "proyecto",
          id: "proj-2",
          nombre: "Explicativos",
          hijos: [
            {
              tipo: "etapa",
              id: "etapa-2",
              nombre: "05-referencias",
              hijos: [{ tipo: "archivo", id: "arch-3", nombre: "refs.md" }],
            },
          ],
        },
      ],
    },
  ];

  it("devuelve árbol completo sin búsqueda", () => {
    const resultado = filtrarArbolPorBusqueda(arbolEjemplo, "");
    expect(resultado).toEqual(arbolEjemplo);
  });

  it("filtra por nombre de categoría", () => {
    const resultado = filtrarArbolPorBusqueda(arbolEjemplo, "Películas");
    expect(resultado).toHaveLength(1);
    expect(resultado[0].nombre).toBe("Películas");
  });

  it("filtra por nombre de proyecto", () => {
    const resultado = filtrarArbolPorBusqueda(arbolEjemplo, "Génesis");
    expect(resultado).toHaveLength(1);
    expect(resultado[0].nombre).toBe("Películas");
    expect(resultado[0].hijos).toHaveLength(1);
    expect(resultado[0].hijos![0].nombre).toBe("Génesis");
  });

  it("filtra por nombre de archivo", () => {
    const resultado = filtrarArbolPorBusqueda(arbolEjemplo, "guion");
    expect(resultado).toHaveLength(1);
    expect(resultado[0].hijos).toHaveLength(1);
    expect(resultado[0].hijos![0].hijos).toHaveLength(1);
    expect(resultado[0].hijos![0].hijos![0].hijos).toHaveLength(1);
    expect(resultado[0].hijos![0].hijos![0].hijos![0].nombre).toBe("guion.md");
  });

  it("filtra case-insensitive", () => {
    const resultado = filtrarArbolPorBusqueda(arbolEjemplo, "génesis");
    expect(resultado).toHaveLength(1);
    expect(resultado[0].hijos![0].nombre).toBe("Génesis");
  });

  it("devuelve array vacío si no coincide nada", () => {
    const resultado = filtrarArbolPorBusqueda(arbolEjemplo, "inexistente");
    expect(resultado).toHaveLength(0);
  });
});

describe("capas-cuenta - Contar archivos", () => {
  it("cuenta archivos en árbol anidado", () => {
    const arbol: ArbolCapaNodo[] = [
      {
        tipo: "categoria",
        id: "c1",
        nombre: "Cat",
        hijos: [
          {
            tipo: "proyecto",
            id: "p1",
            nombre: "Proj",
            hijos: [
              {
                tipo: "etapa",
                id: "e1",
                nombre: "Etapa",
                hijos: [
                  { tipo: "archivo", id: "a1", nombre: "a1" },
                  { tipo: "archivo", id: "a2", nombre: "a2" },
                ],
              },
            ],
          },
        ],
      },
    ];
    expect(contarArchivosEnArbol(arbol)).toBe(2);
  });

  it("devuelve 0 para árbol vacío", () => {
    expect(contarArchivosEnArbol([])).toBe(0);
  });
});

describe("capas-cuenta - Estadísticas de capa", () => {
  it("calcula estadísticas desde manifiesto", () => {
    const manifiesto: ManifiestoCapa = {
      version: 1,
      actualizadoEn: "2026-12-01T10:00:00Z",
      categorias: [
        {
          id: "c1",
          nombre: "Cat1",
          proyectos: [
            {
              id: "p1",
              nombre: "Proj1",
              etapas: [
                { id: "e1", nombre: "Etapa1", archivos: [{ id: "a1", nombre: "a1", tamaño: 100, mtime: "", origen: "maggabox" }] },
                { id: "e2", nombre: "Etapa2", archivos: [] },
              ],
            },
          ],
        },
        {
          id: "c2",
          nombre: "Cat2",
          proyectos: [
            {
              id: "p2",
              nombre: "Proj2",
              etapas: [
                { id: "e3", nombre: "Etapa3", archivos: [{ id: "a2", nombre: "a2", tamaño: 200, mtime: "", origen: "drive" }] },
              ],
            },
          ],
        },
      ],
    };

    const estado = estadoCapaLista(crearPunteroProduccionStarSeed("u"), manifiesto);
    const stats = obtenerEstadisticasCapa(estado);

    expect(stats.categorias).toBe(2);
    expect(stats.proyectos).toBe(2);
    expect(stats.etapas).toBe(3);
    expect(stats.archivos).toBe(2);
  });

  it("devuelve ceros para capa sin manifiesto", () => {
    const estado = estadoCapaCargando(crearPunteroProduccionStarSeed("u"));
    const stats = obtenerEstadisticasCapa(estado);

    expect(stats).toEqual({ categorias: 0, proyectos: 0, etapas: 0, archivos: 0 });
  });
});

describe("capas-cuenta - Registro por cuenta (solo punteros)", () => {
  it("la clave del registro es 'library-capas'", () => {
    expect(CLAVE_REGISTRO_CAPAS).toBe("library-capas");
  });

  it("crea un registro inicial con la semilla de Producción StarSeed", () => {
    const registro = crearRegistroCapasInicial("uid-1");
    expect(registro.capas).toHaveLength(1);
    expect(registro.capas[0].nombre).toBe("Producción StarSeed");
    expect(registro.actualizado).toBeDefined();
  });

  it("lee los punteros de un registro válido y descarta el contenido privado", () => {
    const raw = {
      capas: [
        {
          id: "capa-1",
          nombre: "Capa 1",
          nodo: "maggabox",
          rutaRelativa: "ruta/1",
          driveRootId: "drive-1",
          arbol: [{ nombre: "privado que no debe viajar" }],
          archivos: ["secreto.txt"],
        },
      ],
      actualizado: "2026-12-01T00:00:00.000Z",
    };
    const punteros = punterosDesdeRegistro(raw, "uid-1");
    expect(punteros).toHaveLength(1);
    expect(punteros[0].id).toBe("capa-1");
    expect(punteros[0].driveRootId).toBe("drive-1");
    expect(Object.keys(punteros[0])).not.toContain("arbol");
    expect(Object.keys(punteros[0])).not.toContain("archivos");
  });

  it("cae a la semilla si el registro está vacío o corrupto", () => {
    expect(punterosDesdeRegistro(null, "uid-2")[0].nombre).toBe("Producción StarSeed");
    expect(punterosDesdeRegistro({ capas: [] }, "uid-2")[0].nombre).toBe("Producción StarSeed");
    expect(punterosDesdeRegistro({ capas: [{ id: "x" }] }, "uid-2")[0].nombre).toBe("Producción StarSeed");
  });

  it("acepta también un array de punteros sin envoltorio", () => {
    const punteros = punterosDesdeRegistro(
      [{ id: "capa-2", nombre: "Otra capa", nodo: "drive", rutaRelativa: "ruta/2" }],
      "uid-3",
    );
    expect(punteros).toHaveLength(1);
    expect(punteros[0].nombre).toBe("Otra capa");
  });
});