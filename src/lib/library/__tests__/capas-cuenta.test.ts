// src/lib/library/__tests__/capas-cuenta.test.ts
import { describe, it, expect } from "vitest";
import {
  validarManifiesto,
  validarCategoria,
  validarProyecto,
  validarEtapa,
  validarArchivo,
  fusionarManifiestos,
  calcularInsignia,
  archivoConInsignia,
  aplanarArbol,
  agruparPorCategoria,
  getSemillaProduccionStarSeed,
  toCapaCuenta,
  type ManifiestoCapa,
  type ArchivoManifiesto,
} from "../capas-cuenta";

const MANIFIESTO_BASE: ManifiestoCapa = {
  version: 1,
  actualizado: "2026-01-01T00:00:00.000Z",
  categorias: [
    {
      id: "cat-1",
      nombre: "Películas",
      proyectos: [
        {
          id: "proy-1",
          nombre: "Proyecto A",
          etapas: [
            {
              id: "etapa-1",
              nombre: "01-guion",
              archivos: [
                {
                  id: "arch-1",
                  nombre: "guion.md",
                  tipo: "markdown",
                  tamaño: 1024,
                  mtime: "2026-01-01T10:00:00.000Z",
                  origen: "maggabox",
                  maggaboxPath: "capas_privadas/maggasukha/produccion-starseed/peliculas/proyecto-a/01-guion/guion.md",
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const MANIFIESTO_ENTRANTE: ManifiestoCapa = {
  version: 2,
  actualizado: "2026-01-02T00:00:00.000Z",
  categorias: [
    {
      id: "cat-1",
      nombre: "Películas",
      proyectos: [
        {
          id: "proy-1",
          nombre: "Proyecto A",
          etapas: [
            {
              id: "etapa-1",
              nombre: "01-guion",
              archivos: [
                {
                  id: "arch-1",
                  nombre: "guion.md",
                  tipo: "markdown",
                  tamaño: 2048,
                  mtime: "2026-01-02T10:00:00.000Z",
                  origen: "drive",
                  driveId: "drive-file-1",
                  enlaceDrive: "https://drive.google.com/file/d/drive-file-1",
                },
                {
                  id: "arch-2",
                  nombre: "notas.md",
                  tipo: "markdown",
                  tamaño: 512,
                  mtime: "2026-01-02T11:00:00.000Z",
                  origen: "drive",
                  driveId: "drive-file-2",
                  enlaceDrive: "https://drive.google.com/file/d/drive-file-2",
                },
              ],
            },
            {
              id: "etapa-2",
              nombre: "02-storyboard",
              archivos: [
                {
                  id: "arch-3",
                  nombre: "storyboard.pdf",
                  tipo: "pdf",
                  tamaño: 4096,
                  mtime: "2026-01-02T12:00:00.000Z",
                  origen: "drive",
                  driveId: "drive-file-3",
                  enlaceDrive: "https://drive.google.com/file/d/drive-file-3",
                },
              ],
            },
          ],
        },
        {
          id: "proy-2",
          nombre: "Proyecto B",
          etapas: [
            {
              id: "etapa-3",
              nombre: "01-guion",
              archivos: [
                {
                  id: "arch-4",
                  nombre: "guion-b.md",
                  tipo: "markdown",
                  tamaño: 1536,
                  mtime: "2026-01-02T13:00:00.000Z",
                  origen: "drive",
                  driveId: "drive-file-4",
                  enlaceDrive: "https://drive.google.com/file/d/drive-file-4",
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
          id: "proy-3",
          nombre: "Proyecto C",
          etapas: [
            {
              id: "etapa-4",
              nombre: "01-guion",
              archivos: [
                {
                  id: "arch-5",
                  nombre: "guion-c.md",
                  tipo: "markdown",
                  tamaño: 768,
                  mtime: "2026-01-02T14:00:00.000Z",
                  origen: "maggabox",
                  maggaboxPath: "capas_privadas/maggasukha/produccion-starseed/explicativos/proyecto-c/01-guion/guion-c.md",
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

describe("capas-cuenta - validación", () => {
  it("valida manifiesto correcto", () => {
    expect(validarManifiesto(MANIFIESTO_BASE)).toBe(true);
  });

  it("rechaza manifiesto sin version", () => {
    expect(validarManifiesto({ ...MANIFIESTO_BASE, version: undefined })).toBe(false);
  });

  it("rechaza manifiesto sin categorias", () => {
    expect(validarManifiesto({ ...MANIFIESTO_BASE, categorias: undefined })).toBe(false);
  });

  it("rechaza manifiesto con categorias no array", () => {
    expect(validarManifiesto({ ...MANIFIESTO_BASE, categorias: "no-array" })).toBe(false);
  });

  it("rechaza null", () => {
    expect(validarManifiesto(null)).toBe(false);
  });

  it("valida categoria correcta", () => {
    expect(validarCategoria(MANIFIESTO_BASE.categorias[0])).toBe(true);
  });

  it("rechaza categoria sin id", () => {
    expect(validarCategoria({ ...MANIFIESTO_BASE.categorias[0], id: undefined })).toBe(false);
  });

  it("valida proyecto correcto", () => {
    expect(validarProyecto(MANIFIESTO_BASE.categorias[0].proyectos[0])).toBe(true);
  });

  it("valida etapa correcta", () => {
    expect(validarEtapa(MANIFIESTO_BASE.categorias[0].proyectos[0].etapas[0])).toBe(true);
  });

  it("valida archivo correcto", () => {
    expect(validarArchivo(MANIFIESTO_BASE.categorias[0].proyectos[0].etapas[0].archivos[0])).toBe(true);
  });

  it("rechaza archivo sin id", () => {
    const arch = MANIFIESTO_BASE.categorias[0].proyectos[0].etapas[0].archivos[0];
    expect(validarArchivo({ ...arch, id: undefined })).toBe(false);
  });

  it("rechaza archivo con origen inválido", () => {
    const arch = MANIFIESTO_BASE.categorias[0].proyectos[0].etapas[0].archivos[0];
    expect(validarArchivo({ ...arch, origen: "invalido" })).toBe(false);
  });
});

describe("capas-cuenta - fusión de manifiestos", () => {
  it("fusiona manifiestos manteniendo el más reciente por mtime", () => {
    const fusionado = fusionarManifiestos(MANIFIESTO_BASE, MANIFIESTO_ENTRANTE);

    expect(fusionado.version).toBe(3);
    expect(fusionado.categorias.length).toBe(2);

    const catPeliculas = fusionado.categorias.find((c) => c.id === "cat-1");
    expect(catPeliculas).toBeDefined();
    expect(catPeliculas!.proyectos.length).toBe(2);

    const proyA = catPeliculas!.proyectos.find((p) => p.id === "proy-1");
    expect(proyA).toBeDefined();
    expect(proyA!.etapas.length).toBe(2);

    const etapaGuion = proyA!.etapas.find((e) => e.id === "etapa-1");
    expect(etapaGuion).toBeDefined();
    expect(etapaGuion!.archivos.length).toBe(2);

    const archGuion = etapaGuion!.archivos.find((a) => a.id === "arch-1");
    expect(archGuion).toBeDefined();
    expect(archGuion!.mtime).toBe("2026-01-02T10:00:00.000Z");
    expect(archGuion!.origen).toBe("drive");
  });

  it("marca como 'ambos' cuando mtime igual pero sha256 diferente", () => {
    const base: ManifiestoCapa = {
      version: 1,
      actualizado: "2026-01-01T00:00:00.000Z",
      categorias: [
        {
          id: "cat-1",
          nombre: "Test",
          proyectos: [
            {
              id: "proy-1",
              nombre: "Proyecto",
              etapas: [
                {
                  id: "etapa-1",
                  nombre: "Etapa",
                  archivos: [
                    {
                      id: "arch-1",
                      nombre: "archivo.txt",
                      tipo: "text",
                      tamaño: 100,
                      mtime: "2026-01-01T10:00:00.000Z",
                      sha256: "aaa",
                      origen: "maggabox",
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    const entrante: ManifiestoCapa = {
      version: 2,
      actualizado: "2026-01-02T00:00:00.000Z",
      categorias: [
        {
          id: "cat-1",
          nombre: "Test",
          proyectos: [
            {
              id: "proy-1",
              nombre: "Proyecto",
              etapas: [
                {
                  id: "etapa-1",
                  nombre: "Etapa",
                  archivos: [
                    {
                      id: "arch-1",
                      nombre: "archivo.txt",
                      tipo: "text",
                      tamaño: 100,
                      mtime: "2026-01-01T10:00:00.000Z",
                      sha256: "bbb",
                      origen: "drive",
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    const fusionado = fusionarManifiestos(base, entrante);
    const arch = fusionado.categorias[0].proyectos[0].etapas[0].archivos[0];
    expect(arch.origen).toBe("ambos");
  });

  it("añade nuevas categorias, proyectos, etapas y archivos", () => {
    const fusionado = fusionarManifiestos(MANIFIESTO_BASE, MANIFIESTO_ENTRANTE);

    const catExplicativos = fusionado.categorias.find((c) => c.id === "cat-2");
    expect(catExplicativos).toBeDefined();
    expect(catExplicativos!.nombre).toBe("Explicativos");
    expect(catExplicativos!.proyectos.length).toBe(1);
  });

  it("no duplica categorías existentes", () => {
    const fusionado = fusionarManifiestos(MANIFIESTO_BASE, MANIFIESTO_ENTRANTE);
    const ids = fusionado.categorias.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("capas-cuenta - insignias", () => {
  const archivoMaggabox: ArchivoManifiesto = {
    id: "arch-1",
    nombre: "test.md",
    tipo: "markdown",
    tamaño: 100,
    mtime: "2026-01-01T00:00:00.000Z",
    origen: "maggabox",
  };

  const archivoDrive: ArchivoManifiesto = {
    id: "arch-2",
    nombre: "test.md",
    tipo: "markdown",
    tamaño: 100,
    mtime: "2026-01-01T00:00:00.000Z",
    origen: "drive",
  };

  const archivoAmbos: ArchivoManifiesto = {
    id: "arch-3",
    nombre: "test.md",
    tipo: "markdown",
    tamaño: 100,
    mtime: "2026-01-01T00:00:00.000Z",
    origen: "ambos",
  };

  it("calcula insignia maggabox cuando solo maggabox disponible", () => {
    expect(calcularInsignia(archivoMaggabox, true, false)).toBe("maggabox");
  });

  it("calcula insignia drive cuando solo drive disponible", () => {
    expect(calcularInsignia(archivoDrive, false, true)).toBe("drive");
  });

  it("calcula insignia ambas cuando origen ambos y ambos disponibles", () => {
    expect(calcularInsignia(archivoAmbos, true, true)).toBe("ambas");
  });

  it("calcula insignia fuera-linea cuando origen maggabox pero no disponible", () => {
    expect(calcularInsignia(archivoMaggabox, false, false)).toBe("fuera-linea");
  });

  it("calcula insignia fuera-linea cuando origen drive pero no disponible", () => {
    expect(calcularInsignia(archivoDrive, false, false)).toBe("fuera-linea");
  });

  it("calcula insignia maggabox cuando origen ambos pero solo maggabox disponible", () => {
    expect(calcularInsignia(archivoAmbos, true, false)).toBe("maggabox");
  });

  it("calcula insignia drive cuando origen ambos pero solo drive disponible", () => {
    expect(calcularInsignia(archivoAmbos, false, true)).toBe("drive");
  });

  it("archivoConInsignia añade la insignia correcta", () => {
    const conInsignia = archivoConInsignia(archivoMaggabox, true, false);
    expect(conInsignia.insignia).toBe("maggabox");
    expect(conInsignia.id).toBe(archivoMaggabox.id);
  });
});

describe("capas-cuenta - aplanar y agrupar árbol", () => {
  it("aplana el árbol en lista de archivos con metadatos de ruta", () => {
    const archivos = aplanarArbol(MANIFIESTO_BASE, true, true);
    expect(archivos.length).toBe(1);
    expect(archivos[0]._categoria).toBe("Películas");
    expect(archivos[0]._proyecto).toBe("Proyecto A");
    expect(archivos[0]._etapa).toBe("01-guion");
    expect(archivos[0].insignia).toBe("maggabox");
  });

  it("aplana manifiesto entrante con múltiples niveles", () => {
    const archivos = aplanarArbol(MANIFIESTO_ENTRANTE, true, true);
    expect(archivos.length).toBe(5);
    const categorias = new Set(archivos.map((a) => a._categoria));
    expect(categorias.has("Películas")).toBe(true);
    expect(categorias.has("Explicativos")).toBe(true);
  });

  it("agrupa por categoría, proyecto y etapa", () => {
    const archivos = aplanarArbol(MANIFIESTO_ENTRANTE, true, true);
    const grupos = agruparPorCategoria(archivos);

    expect(grupos.size).toBe(2);
    expect(grupos.has("Películas")).toBe(true);
    expect(grupos.has("Explicativos")).toBe(true);

    const peliculas = grupos.get("Películas")!;
    expect(peliculas.size).toBe(2);
    expect(peliculas.has("Proyecto A")).toBe(true);
    expect(peliculas.has("Proyecto B")).toBe(true);

    const proyA = peliculas.get("Proyecto A")!;
    expect(proyA.size).toBe(2);
    expect(proyA.has("01-guion")).toBe(true);
    expect(proyA.has("02-storyboard")).toBe(true);
  });
});

describe("capas-cuenta - semilla y conversión", () => {
  it("getSemillaProduccionStarSeed devuelve la semilla correcta", () => {
    const semilla = getSemillaProduccionStarSeed();
    expect(semilla.id).toBe("produccion-starseed");
    expect(semilla.nombre).toBe("Producción StarSeed");
    expect(semilla.nodo).toBe("maggabox");
    expect(semilla.rutaRelativa).toBe("capas_privadas/maggasukha/produccion-starseed");
    expect(semilla.driveRootId).toBe("1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY");
    expect(semilla.canal).toBe("Producción audiovisual · diseño");
  });

  it("toCapaCuenta convierte pointer a capa con tipo 'ambas'", () => {
    const capa = toCapaCuenta(getSemillaProduccionStarSeed());
    expect(capa.tipo).toBe("ambas");
    expect(capa.id).toBe("produccion-starseed");
  });

  it("toCapaCuenta tipo maggabox cuando no hay driveRootId", () => {
    const pointer = { ...getSemillaProduccionStarSeed(), driveRootId: undefined };
    const capa = toCapaCuenta(pointer);
    expect(capa.tipo).toBe("maggabox");
  });

  it("toCapaCuenta tipo drive cuando nodo es drive", () => {
    const pointer = { ...getSemillaProduccionStarSeed(), nodo: "drive" as const, driveRootId: "drive-123" };
    const capa = toCapaCuenta(pointer);
    expect(capa.tipo).toBe("drive");
  });
});
