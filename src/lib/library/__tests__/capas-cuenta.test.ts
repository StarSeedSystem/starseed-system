<<<<<<< HEAD
// Pruebas puras del registro y árbol de capas de la cuenta (BIB1201B).
// Sin red, sin disco y sin Supabase: todo entra y sale como datos.
import { describe, it, expect } from "vitest";
import {
  CLAVE_ESTADO_CAPAS,
  ETIQUETA_INSIGNIA,
  SEMILLA_CAPAS,
  construirArbol,
  fusionarCapas,
  insigniaDe,
  mensajeEstado,
  normalizarCapa,
  normalizarCapas,
  parsearManifiesto,
  type CapaCuenta,
  type ManifiestoCapa,
} from "../capas-cuenta";

const capa = (extra: Partial<CapaCuenta> = {}): CapaCuenta => ({
  id: "produccion-starseed",
  nombre: "Producción StarSeed",
  nodo: "maggabox",
  ruta: "capas_privadas/maggasukha/produccion-starseed",
  driveIdRaiz: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
  canal: "Producción audiovisual · diseño",
  estado: "activa",
  ...extra,
});

const manifiesto = (entradas: ManifiestoCapa["entradas"]): ManifiestoCapa => ({
  version: 1,
  capa_id: "produccion-starseed",
  capa_nombre: "Producción StarSeed",
  actualizado: "2026-12-06T10:00:00.000Z",
  entradas,
});

describe("registro de capas", () => {
  it("expone la clave de entity_state y la semilla Producción StarSeed", () => {
    expect(CLAVE_ESTADO_CAPAS).toBe("library-capas");
    expect(SEMILLA_CAPAS).toHaveLength(1);
    expect(SEMILLA_CAPAS[0].id).toBe("produccion-starseed");
    expect(SEMILLA_CAPAS[0].driveIdRaiz).toBe("1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY");
  });

  it("normaliza un puntero válido y descarta lo que no tiene id, nombre o ruta", () => {
    expect(normalizarCapa(capa())).toEqual(capa());
    expect(normalizarCapa({ id: "x", nombre: "Sin ruta" })).toBeNull();
    expect(normalizarCapa("texto")).toBeNull();
  });

  it("normaliza listas sin duplicados", () => {
    const lista = normalizarCapas([capa(), capa({ nombre: "Otra vez" }), { id: "rota" }]);
    expect(lista).toHaveLength(1);
    expect(lista[0].nombre).toBe("Producción StarSeed");
  });

  it("fusiona registradas y publicadas, y siempre deja la semilla", () => {
    const fusion = fusionarCapas([], [capa({ id: "diseno-starseed", nombre: "Diseño StarSeed" })]);
    const ids = fusion.map((c) => c.id);
    expect(ids).toContain("produccion-starseed");
    expect(ids).toContain("diseno-starseed");
    expect(ids.filter((id) => id === "produccion-starseed")).toHaveLength(1);
  });
});

describe("insignias por archivo", () => {
  it("traduce cada origen a su insignia honesta", () => {
    expect(insigniaDe("maggabox")).toBe("maggabox");
    expect(insigniaDe("drive")).toBe("drive");
    expect(insigniaDe("ambos")).toBe("ambos");
    expect(insigniaDe("conflicto")).toBe("difiere");
    expect(insigniaDe("ausente")).toBe("fuera-de-linea");
    expect(insigniaDe(undefined)).toBe("fuera-de-linea");
  });

  it("tiene etiqueta legible para las cinco insignias", () => {
    expect(ETIQUETA_INSIGNIA.maggabox).toBe("Maggabox");
    expect(ETIQUETA_INSIGNIA.drive).toBe("Drive");
    expect(ETIQUETA_INSIGNIA.ambos).toBe("En ambos");
    expect(ETIQUETA_INSIGNIA.difiere).toBe("Difiere");
    expect(ETIQUETA_INSIGNIA["fuera-de-linea"]).toBe("Fuera de línea");
  });
});

describe("manifiesto y árbol", () => {
  it("parsea el manifiesto y tolera JSON roto o vacío", () => {
    const man = parsearManifiesto(JSON.stringify(manifiesto([])));
    expect(man?.capa_id).toBe("produccion-starseed");
    expect(parsearManifiesto("{roto")).toBeNull();
    expect(parsearManifiesto(null)).toBeNull();
    expect(parsearManifiesto(manifiesto([]))?.entradas).toEqual([]);
  });

  it("construye categorías → proyectos → etapas → archivos", () => {
    const arbol = construirArbol(
      manifiesto([
        { nombre: "guion.md", ruta_relativa: "peliculas/03-el-simbolo/01-guion/guion.md", origen: "maggabox" },
        { nombre: "escena.blend", ruta_relativa: "peliculas/03-el-simbolo/06-assets/escena.blend", origen: "ambos", drive_id: "abc" },
        { nombre: "publicacion.md", ruta_relativa: "redes/pieza-1/09-publicacion/publicacion.md", origen: "drive" },
      ]),
    );

    expect(arbol.totalArchivos).toBe(3);
    expect(arbol.categorias.map((c) => c.nombre)).toEqual(["Películas y ensayos", "Redes y piezas cortas"]);
    const peliculas = arbol.categorias[0];
    expect(peliculas.proyectos[0].nombre).toBe("03 el simbolo");
    expect(peliculas.proyectos[0].etapas.map((e) => e.nombre)).toEqual(["Guion", "Assets"]);
    expect(peliculas.proyectos[0].etapas[0].archivos[0].nombre).toBe("guion.md");
    expect(peliculas.proyectos[0].etapas[0].archivos[0].insignia).toBe("maggabox");
    const assets = peliculas.proyectos[0].etapas[1].archivos[0];
    expect(assets.insignia).toBe("ambos");
    expect(assets.enlace).toBe("https://drive.google.com/file/d/abc/view");
    expect(arbol.actualizado).toBe("2026-12-06T10:00:00.000Z");
  });

  it("ignora carpetas y devuelve un árbol vacío sin manifiesto", () => {
    const arbol = construirArbol(
      manifiesto([{ nombre: "carpeta", ruta_relativa: "peliculas/03/01/carpeta", origen: "maggabox", tipo: "carpeta" }]),
    );
    expect(arbol.totalArchivos).toBe(0);
    expect(arbol.categorias).toEqual([]);
    expect(construirArbol(null).categorias).toEqual([]);
  });
});

describe("mensajes de estado honestos", () => {
  it("avisa cuando no hay nodo ni sesión de Drive", () => {
    const aviso = mensajeEstado({ nodoEnLinea: false, driveConectado: false, capas: 1, totalArchivos: 0 });
    expect(aviso).toContain("fuera de línea");
    expect(aviso).toContain("Drive");
  });

  it("dice qué falta cuando solo hay una fuente", () => {
    expect(mensajeEstado({ nodoEnLinea: false, driveConectado: true, capas: 1, totalArchivos: 2 })).toContain("Maggabox");
    expect(mensajeEstado({ nodoEnLinea: true, driveConectado: false, capas: 1, totalArchivos: 2 })).toContain("Drive");
  });

  it("no finge vacío: explica que el manifiesto aún no tiene archivos", () => {
    const aviso = mensajeEstado({ nodoEnLinea: true, driveConectado: true, capas: 1, totalArchivos: 0 });
    expect(aviso).toContain("todavía no tiene archivos");
    expect(mensajeEstado({ nodoEnLinea: true, driveConectado: true, capas: 1, totalArchivos: 3 })).toBe("");
    expect(mensajeEstado({ nodoEnLinea: true, driveConectado: true, capas: 0, totalArchivos: 0 })).toContain("no tiene capas");
=======
// src/lib/library/__tests__/capas-cuenta.test.ts
import { describe, it, expect } from "vitest";
import { validarManifiesto } from "../capas-cuenta";

describe("capas-cuenta", () => {
  it("valida manifiesto correctamente", () => {
    expect(validarManifiesto({ categorias: [] })).toBe(true);
    expect(validarManifiesto({})).toBe(false);
    expect(validarManifiesto(null)).toBe(false);
>>>>>>> a116a4af7 (salvavidas · BIB1201Bc: trabajo del agente antes de las puertas (tsc / vitest))
  });
});
