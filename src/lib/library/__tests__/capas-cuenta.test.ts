import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  validarManifiesto,
  normalizarManifiesto,
  fusionarManifiestos,
  calcularBadgeArchivo,
  obtenerEstadoCapa,
  CAPA_SEMILLA_PRODUCCION,
  type ManifiestoCapa,
  type CategoriaManifiesto,
  type ProyectoManifiesto,
  type EtapaManifiesto,
  type ArchivoManifiesto,
  type CapaCuenta,
  type TipoCapa,
} from "../capas-cuenta";

const MANIFIESTO_BASE: ManifiestoCapa = {
  version: 1,
  actualizado: "2026-12-01T00:00:00.000Z",
  categorias: [
    {
      id: "peliculas",
      nombre: "Películas y ensayos",
      proyectos: [
        {
          id: "proj-1",
          nombre: "Proyecto Test",
          categoria: "peliculas",
          estado: "en-trabajo",
          fase: 1,
          hay: true,
          falta: [],
          etapas: [
            {
              id: "01-guion",
              nombre: "Guion",
              archivos: [
                {
                  id: "file-1",
                  nombre: "guion.md",
                  ruta: "01-guion/guion.md",
                  tamaño: 1024,
                  modificado: "2026-12-01T00:00:00.000Z",
                  sha256: "abc123",
                  origen: "maggabox",
                  enlaceMaggabox: "maggabox://file-1",
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const MANIFIESTO_DRIVE: ManifiestoCapa = {
  version: 1,
  actualizado: "2026-12-01T00:00:00.000Z",
  categorias: [
    {
      id: "peliculas",
      nombre: "Películas y ensayos",
      proyectos: [
        {
          id: "proj-1",
          nombre: "Proyecto Test",
          categoria: "peliculas",
          estado: "listo",
          fase: 2,
          hay: true,
          falta: [],
          etapas: [
            {
              id: "01-guion",
              nombre: "Guion",
              archivos: [
                {
                  id: "file-1",
                  nombre: "guion.md",
                  ruta: "01-guion/guion.md",
                  tamaño: 1024,
                  modificado: "2026-12-01T00:00:00.000Z",
                  sha256: "abc123",
                  origen: "drive",
                  enlaceDrive: "https://drive.google.com/file/d/file-1",
                },
                {
                  id: "file-2",
                  nombre: "notas.md",
                  ruta: "01-guion/notas.md",
                  tamaño: 512,
                  modificado: "2026-12-01T00:00:00.000Z",
                  sha256: "def456",
                  origen: "drive",
                  enlaceDrive: "https://drive.google.com/file/d/file-2",
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

describe("capas-cuenta", () => {
  describe("validarManifiesto", () => {
    it("valida un manifiesto correcto", () => {
      expect(validarManifiesto(MANIFIESTO_BASE)).toBe(true);
    });

    it("rechaza null", () => {
      expect(validarManifiesto(null)).toBe(false);
    });

    it("rechaza objeto sin version", () => {
      expect(validarManifiesto({ actualizado: "", categorias: [] })).toBe(false);
    });

    it("rechaza objeto sin actualizado", () => {
      expect(validarManifiesto({ version: 1, categorias: [] })).toBe(false);
    });

    it("rechaza objeto sin categorias array", () => {
      expect(validarManifiesto({ version: 1, actualizado: "", categorias: "no-array" })).toBe(false);
    });

    it("rechaza string", () => {
      expect(validarManifiesto("no-objeto")).toBe(false);
    });
  });

  describe("normalizarManifiesto", () => {
    it("devuelve el manifiesto si es válido", () => {
      const result = normalizarManifiesto(MANIFIESTO_BASE);
      expect(result).toEqual(MANIFIESTO_BASE);
    });

    it("devuelve null si es inválido", () => {
      expect(normalizarManifiesto(null)).toBeNull();
      expect(normalizarManifiesto({})).toBeNull();
    });
  });

  describe("fusionarManifiestos", () => {
    it("fusiona neurona y drive manteniendo ambos orígenes", () => {
      const fusionado = fusionarManifiestos(MANIFIESTO_BASE, MANIFIESTO_DRIVE);
      expect(fusionado).not.toBeNull();
      expect(fusionado!.version).toBe(1);
      expect(fusionado!.categorias).toHaveLength(1);

      const cat = fusionado!.categorias[0];
      expect(cat.id).toBe("peliculas");
      expect(cat.proyectos).toHaveLength(1);

      const proj = cat.proyectos[0];
      expect(proj.id).toBe("proj-1");
      expect(proj.estado).toBe("listo");
      expect(proj.fase).toBe(2);
      expect(proj.etapas).toHaveLength(1);

      const etapa = proj.etapas[0];
      expect(etapa.id).toBe("01-guion");
      expect(etapa.archivos).toHaveLength(2);

      const archivo1 = etapa.archivos.find((a) => a.id === "file-1");
      expect(archivo1).toBeDefined();
      expect(archivo1!.origen).toBe("ambas");
      expect(archivo1!.enlaceMaggabox).toBe("maggabox://file-1");
      expect(archivo1!.enlaceDrive).toBe("https://drive.google.com/file/d/file-1");

      const archivo2 = etapa.archivos.find((a) => a.id === "file-2");
      expect(archivo2).toBeDefined();
      expect(archivo2!.origen).toBe("drive");
      expect(archivo2!.enlaceDrive).toBe("https://drive.google.com/file/d/file-2");
    });

    it("devuelve drive si neurona es null", () => {
      const fusionado = fusionarManifiestos(null, MANIFIESTO_DRIVE);
      expect(fusionado).toEqual(MANIFIESTO_DRIVE);
    });

    it("devuelve neurona si drive es null", () => {
      const fusionado = fusionarManifiestos(MANIFIESTO_BASE, null);
      expect(fusionado).toEqual(MANIFIESTO_BASE);
    });

    it("devuelve null si ambos son null", () => {
      expect(fusionarManifiestos(null, null)).toBeNull();
    });

    it("marca como difiere cuando sha256 no coincide", () => {
      const neuronaConDiferente = {
        ...MANIFIESTO_BASE,
        categorias: [
          {
            ...MANIFIESTO_BASE.categorias[0],
            proyectos: [
              {
                ...MANIFIESTO_BASE.categorias[0].proyectos[0],
                etapas: [
                  {
                    ...MANIFIESTO_BASE.categorias[0].proyectos[0].etapas[0],
                    archivos: [
                      {
                        ...MANIFIESTO_BASE.categorias[0].proyectos[0].etapas[0].archivos[0],
                        sha256: "diferente",
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      };

      const fusionado = fusionarManifiestos(neuronaConDiferente, MANIFIESTO_DRIVE);
      const archivo = fusionado!.categorias[0].proyectos[0].etapas[0].archivos[0];
      expect(archivo.origen).toBe("difiere");
    });

    it("combina etapas de diferentes fuentes", () => {
      const neuronaConEtapaExtra = {
        ...MANIFIESTO_BASE,
        categorias: [
          {
            ...MANIFIESTO_BASE.categorias[0],
            proyectos: [
              {
                ...MANIFIESTO_BASE.categorias[0].proyectos[0],
                etapas: [
                  ...MANIFIESTO_BASE.categorias[0].proyectos[0].etapas,
                  {
                    id: "02-storyboard",
                    nombre: "Storyboard",
                    archivos: [
                      {
                        id: "file-3",
                        nombre: "storyboard.pdf",
                        ruta: "02-storyboard/storyboard.pdf",
                        tamaño: 2048,
                        modificado: "2026-12-01T00:00:00.000Z",
                        sha256: "ghi789",
                        origen: "maggabox",
                        enlaceMaggabox: "maggabox://file-3",
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      };

      const fusionado = fusionarManifiestos(neuronaConEtapaExtra, MANIFIESTO_DRIVE);
      const etapas = fusionado!.categorias[0].proyectos[0].etapas;
      expect(etapas).toHaveLength(2);
      const ids = etapas.map((e) => e.id).sort();
      expect(ids).toEqual(["01-guion", "02-storyboard"]);
    });
  });

  describe("calcularBadgeArchivo", () => {
    it("devuelve el origen del archivo", () => {
      const archivoMaggabox: ArchivoManifiesto = {
        id: "1",
        nombre: "test.md",
        ruta: "test.md",
        tamaño: 100,
        modificado: "2026-12-01T00:00:00.000Z",
        sha256: "abc",
        origen: "maggabox",
      };
      expect(calcularBadgeArchivo(archivoMaggabox)).toBe("maggabox");

      const archivoDrive: ArchivoManifiesto = { ...archivoMaggabox, origen: "drive" };
      expect(calcularBadgeArchivo(archivoDrive)).toBe("drive");

      const archivoAmbas: ArchivoManifiesto = { ...archivoMaggabox, origen: "ambas" };
      expect(calcularBadgeArchivo(archivoAmbas)).toBe("ambas");

      const archivoDifiere: ArchivoManifiesto = { ...archivoMaggabox, origen: "difiere" };
      expect(calcularBadgeArchivo(archivoDifiere)).toBe("difiere");
    });
  });

  describe("obtenerEstadoCapa", () => {
    const capaBase: CapaCuenta = {
      id: "capa-1",
      nombre: "Producción StarSeed",
      nodo: "maggabox",
      rutaRelativa: "test",
      ultimaSinc: new Date().toISOString(),
      estado: "activa",
    };

    it("devuelve estado de error para neurona fuera de línea", () => {
      const estado = obtenerEstadoCapa(capaBase, null, "Error de red: neurona no responde");
      expect(estado.tieneDatos).toBe(false);
      expect(estado.mensaje?.toLowerCase()).toContain("neurona");
      expect(estado.icono).toBe("wifi-off");
    });

    it("devuelve estado de error para sesión de Drive caducada", () => {
      const estado = obtenerEstadoCapa(capaBase, null, "Sesión de Drive caducada");
      expect(estado.tieneDatos).toBe(false);
      expect(estado.mensaje).toContain("Drive");
      expect(estado.icono).toBe("hard-drive");
    });

    it("devuelve estado de error genérico", () => {
      const estado = obtenerEstadoCapa(capaBase, null, "Error desconocido");
      expect(estado.tieneDatos).toBe(false);
      expect(estado.mensaje).toBe("Error desconocido");
      expect(estado.icono).toBe("alert-triangle");
    });

    it("devuelve estado sin contenido para árbol vacío", () => {
      const estado = obtenerEstadoCapa(capaBase, [], null);
      expect(estado.tieneDatos).toBe(false);
      expect(estado.mensaje).toBe("La capa no tiene contenido visible.");
      expect(estado.icono).toBe("folder-open");
    });

    it("devuelve estado con datos para árbol válido", () => {
      const estado = obtenerEstadoCapa(capaBase, MANIFIESTO_BASE.categorias, null);
      expect(estado.tieneDatos).toBe(true);
      expect(estado.mensaje).toBeNull();
      expect(estado.icono).toBe("check-circle");
    });
  });

  describe("CAPA_SEMILLA_PRODUCCION", () => {
    it("tiene la configuración correcta", () => {
      expect(CAPA_SEMILLA_PRODUCCION.nombre).toBe("Producción StarSeed");
      expect(CAPA_SEMILLA_PRODUCCION.nodo).toBe("maggabox");
      expect(CAPA_SEMILLA_PRODUCCION.rutaRelativa).toBe("capas_privadas/maggasukha/produccion-starseed");
      expect(CAPA_SEMILLA_PRODUCCION.driveRootId).toBe("1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY");
      expect(CAPA_SEMILLA_PRODUCCION.canal).toBe("Producción audiovisual · diseño");
      expect(CAPA_SEMILLA_PRODUCCION.estado).toBe("activa");
    });
  });

  describe("Tipos", () => {
    it("TipoCapa incluye todos los valores esperados", () => {
      const tipos: TipoCapa[] = ["maggabox", "drive", "ambas", "difiere", "fuera-de-linea"];
      expect(tipos).toHaveLength(5);
    });
  });
});
