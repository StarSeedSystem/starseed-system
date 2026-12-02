import { describe, it, expect } from "vitest";
import {
  defaultCapasCuentaDoc,
  normalizarDoc,
  semillaProduccionStarseed,
  manifiestoAArbol,
  calcularInsigniaArchivo,
  fusionarManifiestos,
  type CapaCuenta,
  type ManifiestoCapa,
  type ArchivoManifiesto,
  type InsigniaArchivo,
} from "../capas-cuenta";

describe("capas-cuenta — funciones puras", () => {
  describe("defaultCapasCuentaDoc", () => {
    it("devuelve documento vacío con versión correcta", () => {
      const doc = defaultCapasCuentaDoc();
      expect(doc.capas).toEqual([]);
      expect(doc.version).toBe(1);
      expect(doc.actualizadaEn).toBeDefined();
    });
  });

  describe("normalizarDoc", () => {
    it("normaliza null a documento por defecto", () => {
      expect(normalizarDoc(null)).toEqual(defaultCapasCuentaDoc());
    });

    it("normaliza objeto vacío a documento por defecto", () => {
      expect(normalizarDoc({})).toEqual(defaultCapasCuentaDoc());
    });

    it("filtra capas inválidas y normaliza campos", () => {
      const raw = {
        capas: [
          { id: "c1", nombre: "Capa 1", nodo: "maggabox", rutaRelativa: "/ruta", versionManifiesto: 5, actualizadaEn: "2024-01-01T00:00:00Z" },
          { id: "", nombre: "Inválida" },
          { nombre: "Sin id" },
          { id: "c2", nodo: "desconocido", rutaRelativa: "/ruta2" },
        ],
        version: 99,
      };
      const doc = normalizarDoc(raw);
      expect(doc.capas).toHaveLength(2);
      expect(doc.capas[0].id).toBe("c1");
      expect(doc.capas[0].nodo).toBe("maggabox");
      expect(doc.capas[1].id).toBe("c2");
      expect(doc.capas[1].nodo).toBe("local");
    });
  });

  describe("semillaProduccionStarseed", () => {
    it("crea la capa semilla con los datos esperados", () => {
      const uid = "user-123";
      const capa = semillaProduccionStarseed(uid);
      expect(capa.id).toBe(`capa-produccion-starseed-${uid}`);
      expect(capa.nombre).toBe("Producción StarSeed");
      expect(capa.nodo).toBe("maggabox");
      expect(capa.rutaRelativa).toBe("capas_privadas/maggasukha/produccion-starseed");
      expect(capa.driveRootFolderId).toBe("1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY");
      expect(capa.canalMetagenesis).toBe("Producción audiovisual · diseño");
      expect(capa.versionManifiesto).toBe(0);
    });
  });

  describe("calcularInsigniaArchivo", () => {
    const archivoBase: ArchivoManifiesto = {
      id: "a1",
      nombre: "test.md",
      tipo: "archivo",
      ruta: "/test.md",
    };

    it("devuelve 'fuera-de-linea' si no hay origen", () => {
      expect(calcularInsigniaArchivo({ ...archivoBase })).toBe("fuera-de-linea");
    });

    it("devuelve 'maggabox' si origen es maggabox", () => {
      expect(calcularInsigniaArchivo({ ...archivoBase, origen: "maggabox" })).toBe("maggabox");
    });

    it("devuelve 'drive' si origen es drive", () => {
      expect(calcularInsigniaArchivo({ ...archivoBase, origen: "drive" })).toBe("drive");
    });

    it("devuelve 'ambos' si origen es ambos y coinciden sha256 y enlaceDrive", () => {
      expect(
        calcularInsigniaArchivo({ ...archivoBase, origen: "ambos", sha256: "abc123", enlaceDrive: "https://drive.google.com/file/d/123" })
      ).toBe("ambos");
    });

    it("devuelve 'difiere' si origen es ambos pero falta sha256 o enlaceDrive", () => {
      expect(calcularInsigniaArchivo({ ...archivoBase, origen: "ambos", sha256: "abc123" })).toBe("difiere");
      expect(calcularInsigniaArchivo({ ...archivoBase, origen: "ambos", enlaceDrive: "https://drive.google.com/file/d/123" })).toBe("difiere");
    });
  });

  describe("manifiestoAArbol", () => {
    it("convierte manifiesto plano a árbol jerárquico", () => {
      const manifiesto: ManifiestoCapa = {
        version: 1,
        actualizadoEn: "2024-01-01T00:00:00Z",
        categorias: [
          {
            id: "cat1",
            nombre: "Diseño",
            proyectos: [
              {
                id: "proj1",
                nombre: "Identidad",
                etapas: [
                  {
                    id: "etapa1",
                    nombre: "Logos",
                    archivos: [
                      { id: "a1", nombre: "logo.svg", tipo: "archivo", ruta: "/logo.svg", origen: "maggabox" },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      };

      const arbol = manifiestoAArbol(manifiesto);
      expect(arbol.categorias).toHaveLength(1);
      expect(arbol.categorias[0].tipo).toBe("categoria");
      expect(arbol.categorias[0].hijos).toHaveLength(1);
      expect(arbol.categorias[0].hijos?.[0].tipo).toBe("proyecto");
      expect(arbol.categorias[0].hijos?.[0].hijos).toHaveLength(1);
      expect(arbol.categorias[0].hijos?.[0].hijos?.[0].tipo).toBe("etapa");
      expect(arbol.categorias[0].hijos?.[0].hijos?.[0].hijos).toHaveLength(1);
      expect(arbol.categorias[0].hijos?.[0].hijos?.[0].hijos?.[0].tipo).toBe("archivo");
      expect(arbol.categorias[0].hijos?.[0].hijos?.[0].hijos?.[0].insignia).toBe("maggabox");
    });

    it("maneja manifiesto vacío", () => {
      const manifiesto: ManifiestoCapa = { version: 0, actualizadoEn: "2024-01-01T00:00:00Z", categorias: [] };
      const arbol = manifiestoAArbol(manifiesto);
      expect(arbol.categorias).toEqual([]);
    });
  });

  describe("fusionarManifiestos", () => {
    const baseArchivo: ArchivoManifiesto = { id: "a1", nombre: "test.md", tipo: "archivo", ruta: "/test.md" };

    const manifiestoA: ManifiestoCapa = {
      version: 1,
      actualizadoEn: "2024-01-01T00:00:00Z",
      categorias: [
        {
          id: "cat1",
          nombre: "Cat A",
          proyectos: [
            {
              id: "proj1",
              nombre: "Proj A",
              etapas: [
                { id: "etapa1", nombre: "Etapa 1", archivos: [{ ...baseArchivo, origen: "maggabox", sha256: "aaa" }] },
              ],
            },
          ],
        },
      ],
    };

    const manifiestoB: ManifiestoCapa = {
      version: 2,
      actualizadoEn: "2024-01-02T00:00:00Z",
      categorias: [
        {
          id: "cat1",
          nombre: "Cat A",
          proyectos: [
            {
              id: "proj1",
              nombre: "Proj A",
              etapas: [
                { id: "etapa1", nombre: "Etapa 1", archivos: [{ ...baseArchivo, origen: "drive", enlaceDrive: "https://drive/xyz" }] },
              ],
            },
          ],
        },
        {
          id: "cat2",
          nombre: "Cat B",
          proyectos: [],
        },
      ],
    };

    it("fusiona dos manifiestos combinando categorías, proyectos, etapas y archivos", () => {
      const fusionado = fusionarManifiestos(manifiestoA, manifiestoB);
      expect(fusionado.version).toBe(2);
      expect(fusionado.categorias).toHaveLength(2);
      const cat1 = fusionado.categorias.find((c) => c.id === "cat1");
      expect(cat1).toBeDefined();
      expect(cat1?.proyectos).toHaveLength(1);
      const proj1 = cat1?.proyectos[0];
      expect(proj1?.etapas).toHaveLength(1);
      const etapa1 = proj1?.etapas[0];
      expect(etapa1?.archivos).toHaveLength(1);
      const archivo = etapa1?.archivos[0];
      expect(archivo?.origen).toBe("ambos");
      expect(archivo?.sha256).toBe("aaa");
      expect(archivo?.enlaceDrive).toBe("https://drive/xyz");
    });

    it("devuelve el segundo si el primero es null", () => {
      const fusionado = fusionarManifiestos(null, manifiestoB);
      expect(fusionado.version).toBe(2);
      expect(fusionado.categorias).toHaveLength(2);
    });

    it("devuelve el primero si el segundo es null", () => {
      const fusionado = fusionarManifiestos(manifiestoA, null);
      expect(fusionado.version).toBe(1);
      expect(fusionado.categorias).toHaveLength(1);
    });

    it("devuelve manifiesto vacío si ambos son null", () => {
      const fusionado = fusionarManifiestos(null, null);
      expect(fusionado.version).toBe(0);
      expect(fusionado.categorias).toEqual([]);
    });

    it("marca como 'difiere' cuando hay conflicto de contenido", () => {
      const m1: ManifiestoCapa = {
        version: 1,
        actualizadoEn: "2024-01-01T00:00:00Z",
        categorias: [{ id: "c1", nombre: "C", proyectos: [{ id: "p1", nombre: "P", etapas: [{ id: "e1", nombre: "E", archivos: [{ ...baseArchivo, origen: "maggabox", sha256: "aaa" }] }] }] }],
      };
      const m2: ManifiestoCapa = {
        version: 1,
        actualizadoEn: "2024-01-01T00:00:00Z",
        categorias: [{ id: "c1", nombre: "C", proyectos: [{ id: "p1", nombre: "P", etapas: [{ id: "e1", nombre: "E", archivos: [{ ...baseArchivo, origen: "drive", sha256: "bbb" }] }] }] }],
      };
      const fusionado = fusionarManifiestos(m1, m2);
      const archivo = fusionado.categorias[0].proyectos[0].etapas[0].archivos[0];
      expect(archivo.origen).toBe("ambos");
      expect(archivo.sha256).toBe("bbb");
    });
  });
});