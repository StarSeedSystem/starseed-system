import { describe, it, expect } from "vitest";
import {
  CAPAS_CUENTA_KEY,
  SEMILLA_PRODUCCION_STARSEED,
  construirArbol,
  contarArchivos,
  docCapasInicial,
  etiquetaInsignia,
  fusionarCapas,
  fusionarManifiestos,
  insigniaDe,
  normalizarCapa,
  normalizarDocCapas,
  normalizarEntradas,
  resolverEstadoCapa,
  validarManifiesto,
  type CapaCuenta,
  type EntradaManifiesto,
} from "../capas-cuenta";

function entrada(parcial: Partial<EntradaManifiesto> & Pick<EntradaManifiesto, "rutaRelativa">): EntradaManifiesto {
  return {
    nombre: parcial.rutaRelativa.split("/").pop() || parcial.rutaRelativa,
    driveId: null,
    sha256: "",
    origen: "maggabox",
    tipo: "archivo",
    ...parcial,
  };
}

describe("capas-cuenta · registro por cuenta", () => {
  it("expone la clave de entity_state y la semilla Producción StarSeed", () => {
    expect(CAPAS_CUENTA_KEY).toBe("library-capas");
    const doc = docCapasInicial();
    expect(doc.version).toBe(1);
    expect(doc.capas).toHaveLength(1);
    expect(doc.capas[0]).toMatchObject({
      id: "produccion-starseed",
      nodo: "maggabox",
      rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
      driveIdRaiz: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
      canal: "Producción audiovisual · diseño",
      estado: "activa",
    });
    expect(SEMILLA_PRODUCCION_STARSEED.nombre).toBe("Producción StarSeed");
  });

  it("normaliza punteros con camelCase o snake_case y descarta los inválidos", () => {
    expect(normalizarCapa(null)).toBeNull();
    expect(normalizarCapa({ nombre: "sin id" })).toBeNull();
    expect(normalizarCapa({ id: "sin-nombre" })).toBeNull();
    const capa = normalizarCapa({
      id: "area-x",
      nombre: "Área X",
      nodo: "a1",
      ruta_relativa: "/capas/area-x",
      drive_id_raiz: "drive-1",
      canal_metagenesis: "Canal X",
      estado: "propuesta",
    });
    expect(capa).toMatchObject({
      id: "area-x",
      nodo: "a1",
      rutaRelativa: "capas/area-x",
      driveIdRaiz: "drive-1",
      canal: "Canal X",
      estado: "propuesta",
    });
  });

  it("fusiona capas por id y ordena por nombre sin duplicar", () => {
    const a: CapaCuenta = { ...SEMILLA_PRODUCCION_STARSEED };
    const b: CapaCuenta = { ...SEMILLA_PRODUCCION_STARSEED, nombre: "Otra", canal: "Nuevo canal", estado: "pausada" };
    const otra: CapaCuenta = { ...SEMILLA_PRODUCCION_STARSEED, id: "area-x", nombre: "Área X" };
    const fusion = fusionarCapas([a], [b, otra]);
    expect(fusion).toHaveLength(2);
    const semilla = fusion.find((c) => c.id === "produccion-starseed");
    expect(semilla?.nombre).toBe("Otra");
    expect(semilla?.canal).toBe("Nuevo canal");
    expect(semilla?.estado).toBe("pausada");
    expect(fusion.map((c) => c.nombre)).toEqual(["Área X", "Otra"]);
  });

  it("normaliza el documento y garantiza la semilla aunque falte", () => {
    const doc = normalizarDocCapas({ capas: [{ id: "x", nombre: "X" }] });
    expect(doc.version).toBe(1);
    expect(doc.capas.some((c) => c.id === "produccion-starseed")).toBe(true);
    expect(doc.capas.some((c) => c.id === "x")).toBe(true);
    expect(normalizarDocCapas(null).capas[0].id).toBe("produccion-starseed");
  });
});

describe("capas-cuenta · manifiestos e insignias", () => {
  it("normaliza entradas y valida la estructura del manifiesto", () => {
    expect(validarManifiesto(null)).toBe(false);
    expect(validarManifiesto({})).toBe(false);
    expect(validarManifiesto({ entradas: [] })).toBe(true);
    expect(validarManifiesto({ categorias: [] })).toBe(true);

    const entradas = normalizarEntradas({
      entradas: [
        { ruta_relativa: "/peliculas/genesis/01-guion/guion.md", drive_id: "d1", sha256: "abc", size_bytes: 10, origen: "ambos" },
        { sin: "ruta" },
        { rutaRelativa: "peliculas/genesis/01-guion/notas.md", origen: "raro", tipo: "raro" },
      ],
    });
    expect(entradas).toHaveLength(2);
    expect(entradas[0].rutaRelativa).toBe("peliculas/genesis/01-guion/guion.md");
    expect(entradas[0].driveId).toBe("d1");
    expect(entradas[0].origen).toBe("ambos");
    expect(entradas[1].origen).toBe("maggabox");
    expect(entradas[1].tipo).toBe("archivo");
  });

  it("fusiona nodo y Drive: solo en uno, en ambos y conflicto", () => {
    const nodo = [
      entrada({ rutaRelativa: "c/igual.md", sha256: "x", driveId: "d1" }),
      entrada({ rutaRelativa: "c/solo-nodo.md", sha256: "n" }),
      entrada({ rutaRelativa: "c/difiere.md", sha256: "a" }),
    ];
    const drive = [
      entrada({ rutaRelativa: "c/igual.md", sha256: "x", driveId: "d1", origen: "drive" }),
      entrada({ rutaRelativa: "c/solo-drive.md", sha256: "s", driveId: "d9", origen: "drive" }),
      entrada({ rutaRelativa: "c/difiere.md", sha256: "b", driveId: "d2", origen: "drive" }),
    ];
    const fusion = fusionarManifiestos(nodo, drive);
    const porRuta = Object.fromEntries(fusion.map((e) => [e.rutaRelativa, e.origen]));
    expect(porRuta["c/igual.md"]).toBe("ambos");
    expect(porRuta["c/solo-nodo.md"]).toBe("maggabox");
    expect(porRuta["c/solo-drive.md"]).toBe("drive");
    expect(porRuta["c/difiere.md"]).toBe("conflicto");
  });

  it("traduce el origen a insignia honesta y a su etiqueta", () => {
    expect(insigniaDe("maggabox", true)).toBe("maggabox");
    expect(insigniaDe("maggabox", false)).toBe("fuera-de-linea");
    expect(insigniaDe("ambos", false)).toBe("drive");
    expect(insigniaDe("conflicto", true)).toBe("difiere");
    expect(insigniaDe("conflicto", false)).toBe("fuera-de-linea");
    expect(insigniaDe("ausente", true)).toBe("fuera-de-linea");
    expect(etiquetaInsignia("ambos")).toBe("En ambos");
    expect(etiquetaInsignia("fuera-de-linea")).toBe("Fuera de línea");
  });
});

describe("capas-cuenta · árbol y estados", () => {
  it("construye categoría → proyecto → etapa → archivo y omite el manifiesto", () => {
    const arbol = construirArbol([
      entrada({ rutaRelativa: "peliculas/genesis/01-guion/guion.md", driveId: "d1" }),
      entrada({ rutaRelativa: "peliculas/genesis/01-guion/notas.md" }),
      entrada({ rutaRelativa: "peliculas/genesis/portada.md" }),
      entrada({ rutaRelativa: "peliculas/suelto.md" }),
      entrada({ rutaRelativa: "manifiesto.json" }),
    ]);
    expect(arbol).toHaveLength(1);
    const categoria = arbol[0];
    expect(categoria.nombre).toBe("peliculas");
    expect(categoria.archivos.map((a) => a.nombre)).toEqual(["suelto.md"]);
    expect(categoria.proyectos).toHaveLength(1);
    const proyecto = categoria.proyectos[0];
    expect(proyecto.nombre).toBe("genesis");
    expect(proyecto.archivos.map((a) => a.nombre)).toEqual(["portada.md"]);
    expect(proyecto.etapas).toHaveLength(1);
    expect(proyecto.etapas[0].archivos).toHaveLength(2);
    expect(contarArchivos(arbol)).toBe(4);
  });

  it("da enlace de Drive solo cuando hay id y respeta fuera de línea", () => {
    const arbol = construirArbol(
      [
        entrada({ rutaRelativa: "c/p/e/con-drive.md", driveId: "abc" }),
        entrada({ rutaRelativa: "c/p/e/sin-drive.md" }),
      ],
      false,
    );
    const archivos = arbol[0].proyectos[0].etapas[0].archivos;
    const con = archivos.find((a) => a.nombre === "con-drive.md");
    const sin = archivos.find((a) => a.nombre === "sin-drive.md");
    expect(con?.enlaceDrive).toBe("https://drive.google.com/file/d/abc/view");
    expect(con?.insignia).toBe("fuera-de-linea");
    expect(sin?.enlaceDrive).toBeNull();
  });

  it("explica qué falta en vez de fingir una lista vacía", () => {
    expect(resolverEstadoCapa({ nodoEnLinea: false, driveConectado: false })).toMatchObject({ tipo: "sin-datos" });
    expect(resolverEstadoCapa({ nodoEnLinea: true, driveConectado: false })).toMatchObject({ tipo: "sin-datos" });
    expect(resolverEstadoCapa({ nodoEnLinea: false, driveConectado: false, error: "falló" })).toEqual({
      tipo: "error",
      mensaje: "falló",
    });
  });

  it("resuelve un estado ok con árbol y aviso cuando falta un lado", () => {
    const estado = resolverEstadoCapa({
      entradasNodo: [entrada({ rutaRelativa: "c/p/e/a.md" })],
      nodoEnLinea: true,
      driveConectado: false,
      actualizado: "2026-12-01T10:00:00Z",
    });
    expect(estado.tipo).toBe("ok");
    if (estado.tipo === "ok") {
      expect(estado.arbol).toHaveLength(1);
      expect(contarArchivos(estado.arbol)).toBe(1);
      expect(estado.aviso).toContain("Drive no está conectado");
      expect(estado.actualizado).toBe("2026-12-01T10:00:00Z");
    }
  });
});
