import { describe, it, expect } from "vitest";
import {
  CAPA_SEMILLA_PRODUCCION,
  CLAVE_REGISTRO_CAPAS,
  avisosDeCapa,
  cargarCapa,
  contarArchivos,
  fusionarManifiestos,
  fusionarRegistro,
  leerManifiestoDelNodo,
  normalizarManifiesto,
  normalizarRegistro,
  registroSemilla,
  slugCapa,
  validarManifiesto,
  type CapaCuenta,
  type CategoriaCapa,
} from "../capas-cuenta";
import {
  quitarTransporteNeurona,
  registrarTransporteNeurona,
} from "@/lib/storage/backends";
import type { TransporteNeurona } from "@/lib/storage/neurona-driver";

function manifiesto(opciones: {
  categoria?: string;
  proyecto?: string;
  etapa?: string;
  archivo?: string;
  ruta?: string;
  sha256?: string;
  origen?: "maggabox" | "drive";
  enlace?: string;
} = {}): unknown {
  return {
    version: 2,
    actualizado: "2026-12-08T10:00:00.000Z",
    categorias: [
      {
        id: "peliculas",
        nombre: opciones.categoria ?? "Películas",
        proyectos: [
          {
            id: "caso-1",
            nombre: opciones.proyecto ?? "Caso uno",
            etapas: [
              {
                id: "01-guion",
                nombre: opciones.etapa ?? "Guion",
                archivos: [
                  {
                    id: "a-1",
                    nombre: opciones.archivo ?? "guion.md",
                    ruta: opciones.ruta ?? "peliculas/caso-1/01-guion/guion.md",
                    sha256: opciones.sha256 ?? "abc",
                    origen: opciones.origen ?? "maggabox",
                    enlace: opciones.enlace,
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

function soloCategorias(categorias: CategoriaCapa[]) {
  return categorias.map((c) => ({
    id: c.id,
    proyectos: c.proyectos.map((p) => ({
      id: p.id,
      etapas: p.etapas.map((e) => ({
        id: e.id,
        archivos: e.archivos.map((a) => ({ ruta: a.ruta, insignia: a.insignia })),
      })),
    })),
  }));
}

const capaNueva: CapaCuenta = {
  id: "areas-identidad",
  nombre: "Identidad StarSeed",
  nodo: "maggabox",
  rutaRelativa: "capas_privadas/maggasukha/identidad",
  driveId: "drive-identidad",
  canal: "Diseño e identidad",
};

describe("capas-cuenta", () => {
  describe("slugCapa", () => {
    it("quita acentos y separa palabras", () => {
      expect(slugCapa("Producción Audiovisual · Diseño")).toBe("produccion-audiovisual-diseno");
    });
  });

  describe("registroSemilla", () => {
    it("trae Producción StarSeed con punteros y sin contenido privado", () => {
      const registro = registroSemilla();
      expect(registro.version).toBe(1);
      expect(registro.capas).toHaveLength(1);
      expect(registro.capas[0]).toEqual(CAPA_SEMILLA_PRODUCCION);
      expect(registro.capas[0].driveId).toBe("1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY");
      expect(registro.capas[0].rutaRelativa).toBe(
        "capas_privadas/maggasukha/produccion-starseed",
      );
      const claves = Object.keys(registro.capas[0]);
      expect(claves).not.toContain("contenido");
      expect(claves).not.toContain("archivos");
      expect(CLAVE_REGISTRO_CAPAS).toBe("library-capas");
    });
  });

  describe("normalizarRegistro", () => {
    it("devuelve la semilla si no hay registro válido", () => {
      expect(normalizarRegistro(null).capas[0].id).toBe("produccion-starseed");
      expect(normalizarRegistro({}).capas[0].id).toBe("produccion-starseed");
    });

    it("descarta punteros incompletos y deduplica por id", () => {
      const registro = normalizarRegistro({
        capas: [
          { ...CAPA_SEMILLA_PRODUCCION },
          { ...CAPA_SEMILLA_PRODUCCION, nombre: "Repetida" },
          { id: "rota", nombre: "Sin nodo" },
          { ...capaNueva },
        ],
      });
      expect(registro.capas.map((c) => c.id)).toEqual(["produccion-starseed", "areas-identidad"]);
      expect(registro.capas[0].nombre).toBe("Producción StarSeed");
    });

    it("solo conserva los campos del puntero", () => {
      const registro = normalizarRegistro({
        capas: [{ ...capaNueva, contenido: "privado", archivos: ["x"] }],
      });
      expect(Object.keys(registro.capas[0]).sort()).toEqual(
        ["actualizadaEn", "canal", "driveId", "id", "nombre", "nodo", "rutaRelativa"].sort(),
      );
    });
  });

  describe("fusionarRegistro", () => {
    it("añade capas nuevas sin perder la semilla", () => {
      const registro = fusionarRegistro(registroSemilla(), [capaNueva]);
      expect(registro.capas.map((c) => c.id)).toEqual(["produccion-starseed", "areas-identidad"]);
      expect(registro.actualizado).toBeTruthy();
    });

    it("actualiza por id y no duplica", () => {
      const actualizado: CapaCuenta = { ...CAPA_SEMILLA_PRODUCCION, canal: "Nuevo canal" };
      const registro = fusionarRegistro(registroSemilla(), [actualizado, capaNueva]);
      expect(registro.capas).toHaveLength(2);
      expect(registro.capas[0].canal).toBe("Nuevo canal");
    });
  });

  describe("validarManifiesto", () => {
    it("exige un objeto con categorías", () => {
      expect(validarManifiesto({ categorias: [] })).toBe(true);
      expect(validarManifiesto({})).toBe(false);
      expect(validarManifiesto(null)).toBe(false);
      expect(validarManifiesto("texto")).toBe(false);
    });
  });

  describe("normalizarManifiesto", () => {
    it("tolera basura y devuelve un árbol vacío", () => {
      expect(normalizarManifiesto(null).categorias).toEqual([]);
      expect(normalizarManifiesto({ categorias: "no" }).categorias).toEqual([]);
    });

    it("acepta nombres en inglés y calcula ids estables", () => {
      const normalizado = normalizarManifiesto({
        version: 3,
        updatedAt: "2026-12-01T00:00:00.000Z",
        categorias: [
          {
            name: "Producción Audiovisual",
            projects: [
              {
                name: "Caso dos",
                stages: [
                  {
                    name: "Guion",
                    files: [
                      { name: "guion.md", path: "caso-2/guion.md", sha: "fff" },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      });
      expect(normalizado.version).toBe(3);
      expect(normalizado.actualizado).toBe("2026-12-01T00:00:00.000Z");
      const categoria = normalizado.categorias[0];
      expect(categoria.id).toBe("produccion-audiovisual");
      expect(categoria.proyectos[0].id).toBe("caso-dos");
      expect(categoria.proyectos[0].etapas[0].archivos[0]).toMatchObject({
        nombre: "guion.md",
        ruta: "caso-2/guion.md",
        sha256: "fff",
        origen: "maggabox",
        insignia: "maggabox",
      });
    });
  });

  describe("fusionarManifiestos", () => {
    it("marca maggabox cuando solo está en el nodo", () => {
      const r = fusionarManifiestos(manifiesto(), null, { nodoEnLinea: true });
      const archivo = r.categorias[0].proyectos[0].etapas[0].archivos[0];
      expect(archivo.insignia).toBe("maggabox");
    });

    it("marca drive cuando solo está en Drive", () => {
      const r = fusionarManifiestos(null, manifiesto({ origen: "drive" }));
      const archivo = r.categorias[0].proyectos[0].etapas[0].archivos[0];
      expect(archivo.insignia).toBe("drive");
    });

    it("marca ambos cuando el sha coincide en las dos fuentes", () => {
      const r = fusionarManifiestos(manifiesto({ sha256: "igual" }), manifiesto({ sha256: "igual", origen: "drive" }));
      expect(r.categorias[0].proyectos[0].etapas[0].archivos[0].insignia).toBe("ambos");
    });

    it("marca difiere cuando los sha no coinciden", () => {
      const r = fusionarManifiestos(manifiesto({ sha256: "uno" }), manifiesto({ sha256: "dos", origen: "drive" }));
      expect(r.categorias[0].proyectos[0].etapas[0].archivos[0].insignia).toBe("difiere");
    });

    it("marca fuera de línea lo que solo vive en un nodo caído", () => {
      const r = fusionarManifiestos(manifiesto(), null, { nodoEnLinea: false });
      expect(r.categorias[0].proyectos[0].etapas[0].archivos[0].insignia).toBe("fuera-de-linea");
    });

    it("no duplica un archivo que está en las dos fuentes", () => {
      const r = fusionarManifiestos(manifiesto(), manifiesto({ origen: "drive" }));
      expect(soloCategorias(r.categorias)).toEqual([
        {
          id: "peliculas",
          proyectos: [
            {
              id: "caso-1",
              etapas: [
                {
                  id: "01-guion",
                  archivos: [
                    { ruta: "peliculas/caso-1/01-guion/guion.md", insignia: "ambos" },
                  ],
                },
              ],
            },
          ],
        },
      ]);
    });
  });

  describe("contarArchivos", () => {
    it("suma los archivos de todo el árbol", () => {
      const r = fusionarManifiestos(manifiesto(), manifiesto({ origen: "drive" }));
      expect(contarArchivos(r.categorias)).toBe(1);
      expect(contarArchivos([])).toBe(0);
    });
  });

  describe("avisosDeCapa", () => {
    it("avisa cuando la cuenta no tiene registro", () => {
      const avisos = avisosDeCapa({ hayRegistro: false, nodoEnLinea: true, driveConectado: true });
      expect(avisos).toEqual(["Esta cuenta todavía no tiene capas registradas."]);
    });

    it("no avisa cuando ambas fuentes responden", () => {
      expect(avisosDeCapa({ hayRegistro: true, nodoEnLinea: true, driveConectado: true })).toEqual([]);
    });

    it("dice qué falta cuando no hay nodo ni Drive", () => {
      const avisos = avisosDeCapa({ hayRegistro: true, nodoEnLinea: false, driveConectado: false });
      expect(avisos[0]).toContain("Maggabox está fuera de línea");
      expect(avisos[0]).toContain("Drive no está disponible");
    });

    it("explica la degradación cuando solo falta una fuente", () => {
      expect(avisosDeCapa({ hayRegistro: true, nodoEnLinea: false, driveConectado: true })[0]).toContain("solo lo que hay en Drive");
      expect(avisosDeCapa({ hayRegistro: true, nodoEnLinea: true, driveConectado: false })[0]).toContain("solo lo que hay en la Maggabox");
    });

    it("no avisa de una fuente que la vista no consultó", () => {
      expect(
        avisosDeCapa({
          hayRegistro: true,
          nodoEnLinea: true,
          driveConectado: false,
          driveConsultado: false,
        }),
      ).toEqual([]);
      expect(
        avisosDeCapa({
          hayRegistro: true,
          nodoEnLinea: false,
          driveConectado: false,
          nodoConsultado: false,
        })[0],
      ).toContain("sesión de Drive no está disponible");
    });
  });

  describe("cargarCapa", () => {
    it("usa el nodo y Drive cuando ambos responden", async () => {
      const r = await cargarCapa({
        leerNodo: async () => manifiesto(),
        leerDrive: async () => manifiesto({ origen: "drive" }),
      });
      expect(r.nodoEnLinea).toBe(true);
      expect(r.driveConectado).toBe(true);
      expect(r.totalArchivos).toBe(1);
      expect(r.categorias[0].proyectos[0].etapas[0].archivos[0].insignia).toBe("ambos");
      expect(r.avisos).toEqual([]);
    });

    it("sigue con Drive si el nodo falla y lo dice", async () => {
      const r = await cargarCapa({
        leerNodo: async () => {
          throw new Error("nodo caído");
        },
        leerDrive: async () => manifiesto({ origen: "drive" }),
      });
      expect(r.nodoEnLinea).toBe(false);
      expect(r.driveConectado).toBe(true);
      expect(r.avisos[0]).toContain("solo lo que hay en Drive");
    });

    it("sigue con el nodo si Drive no tiene token", async () => {
      const r = await cargarCapa({
        leerNodo: async () => manifiesto(),
        leerDrive: async () => null,
      });
      expect(r.nodoEnLinea).toBe(true);
      expect(r.driveConectado).toBe(false);
      expect(r.avisos[0]).toContain("solo lo que hay en la Maggabox");
    });

    it("no finge una lista vacía: avisa cuando no hay ninguna fuente", async () => {
      const r = await cargarCapa({
        leerNodo: async () => null,
        leerDrive: async () => null,
      });
      expect(r.categorias).toEqual([]);
      expect(r.totalArchivos).toBe(0);
      expect(r.avisos.length).toBeGreaterThan(0);
    });

    it("avisa si el manifiesto existe pero no tiene categorías", async () => {
      const r = await cargarCapa({
        leerNodo: async () => ({ version: 1, categorias: [] }),
      });
      expect(r.categorias).toEqual([]);
      expect(r.avisos).toEqual(["La capa no tiene categorías en su manifiesto todavía."]);
    });

    it("no culpa a Drive cuando la vista solo pidió el nodo (reparación)", async () => {
      const r = await cargarCapa({
        leerNodo: async () => manifiesto(),
      });
      expect(r.nodoEnLinea).toBe(true);
      expect(r.driveConectado).toBe(false);
      expect(r.avisos).toEqual([]);
      expect(r.totalArchivos).toBe(1);
    });

    it("avisa de Drive cuando solo se consultó Drive y no respondió", async () => {
      const r = await cargarCapa({
        leerDrive: async () => null,
      });
      expect(r.nodoEnLinea).toBe(false);
      expect(r.driveConectado).toBe(false);
      expect(r.avisos[0]).toContain("sesión de Drive no está disponible");
    });

    it("avisa del nodo caído aunque Drive responda y no lea el nodo", async () => {
      const r = await cargarCapa({
        nodoEnLinea: false,
        leerNodo: async () => manifiesto(),
        leerDrive: async () => manifiesto({ origen: "drive" }),
      });
      expect(r.nodoEnLinea).toBe(false);
      expect(r.driveConectado).toBe(true);
      expect(r.totalArchivos).toBe(1);
      expect(r.categorias[0].proyectos[0].etapas[0].archivos[0].insignia).toBe("drive");
      expect(r.avisos[0]).toContain("solo lo que hay en Drive");
    });
  });

  describe("leerManifiestoDelNodo", () => {
    it("lee el manifiesto por el transporte de neurona registrado y su ruta", async () => {
      const rutas: string[] = [];
      const arbol = { categorias: [{ nombre: "Cine", proyectos: [] }] };
      const transporte: TransporteNeurona = {
        vivo: async () => true,
        guardarBanda: async () => true,
        guardarManifiesto: async () => true,
        leerManifiesto: async (ruta) => {
          rutas.push(ruta);
          return arbol as never;
        },
        leerBanda: async () => null,
        borrar: async () => true,
      };
      registrarTransporteNeurona("maggabox-prueba", transporte);
      try {
        const capa: CapaCuenta = {
          ...capaNueva,
          nodo: "maggabox-prueba",
          rutaRelativa: "capas/areas/",
        };
        expect(await leerManifiestoDelNodo(capa)).toEqual(arbol);
        expect(rutas).toEqual(["capas/areas/manifiesto.json"]);
      } finally {
        quitarTransporteNeurona("maggabox-prueba");
      }
    });

    it("sin transporte registrado devuelve null sin inventar un árbol", async () => {
      const capa: CapaCuenta = { ...capaNueva, nodo: "nodo-sin-canal" };
      expect(await leerManifiestoDelNodo(capa)).toBeNull();
    });
  });
});
