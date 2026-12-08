<<<<<<< HEAD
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

  it("normaliza punteros con nombres camelCase o snake_case y descarta los inválidos", () => {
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
    expect(capa).toEqual({
      id: "area-x",
      nombre: "Área X",
      nodo: "a1",
      rutaRelativa: "capas/area-x",
      driveIdRaiz: "drive-1",
      canal: "Canal X",
      estado: "propuesta",
    });
  });

  it("fusiona capas por id sin duplicar y ordena por nombre", () => {
    const base: CapaCuenta[] = [
      { id: "b", nombre: "Beta", nodo: "maggabox", rutaRelativa: "", driveIdRaiz: null, canal: "G", estado: "activa" },
      { id: "a", nombre: "Alfa", nodo: "maggabox", rutaRelativa: "", driveIdRaiz: null, canal: "G", estado: "activa" },
    ];
    const nuevas: CapaCuenta[] = [
      { id: "b", nombre: "Beta actualizada", nodo: "a1", rutaRelativa: "x", driveIdRaiz: null, canal: "G", estado: "pausada" },
    ];
    const unidas = fusionarCapas(base, nuevas);
    expect(unidas.map((c) => c.id)).toEqual(["a", "b"]);
    expect(unidas[1]).toMatchObject({ nombre: "Beta actualizada", nodo: "a1", estado: "pausada" });
  });

  it("normaliza el documento y siempre incluye la semilla una sola vez", () => {
    const doc = normalizarDocCapas({
      capas: [
        { id: "otra", nombre: "Otra", nodo: "a1", rutaRelativa: "capas/otra", estado: "activa" },
        { id: "produccion-starseed", nombre: "Producción StarSeed", estado: "pausada" },
        { id: "", nombre: "inválida" },
      ],
    });
    expect(doc.version).toBe(1);
    expect(doc.capas.map((c) => c.id).sort()).toEqual(["otra", "produccion-starseed"]);
    const semilla = doc.capas.find((c) => c.id === "produccion-starseed");
    expect(semilla?.estado).toBe("pausada");
    expect(semilla?.rutaRelativa).toBe("capas_privadas/maggasukha/produccion-starseed");
  });

  it("normaliza un documento vacío a la semilla", () => {
    expect(normalizarDocCapas(null).capas).toHaveLength(1);
    expect(normalizarDocCapas({}).capas[0].id).toBe("produccion-starseed");
  });
});

describe("capas-cuenta · manifiesto", () => {
  it("valida la estructura del manifiesto", () => {
    expect(validarManifiesto({ entradas: [] })).toBe(true);
=======
// src/lib/library/__tests__/capas-cuenta.test.ts
import { describe, it, expect } from "vitest";
import { validarManifiesto } from "../capas-cuenta";

describe("capas-cuenta", () => {
  it("valida manifiesto correctamente", () => {
>>>>>>> a116a4af7 (salvavidas · BIB1201Bc: trabajo del agente antes de las puertas (tsc / vitest))
    expect(validarManifiesto({ categorias: [] })).toBe(true);
    expect(validarManifiesto({})).toBe(false);
    expect(validarManifiesto(null)).toBe(false);
  });
<<<<<<< HEAD

  it("normaliza entradas de BIB1201C con origen, tipo y tamaños", () => {
    const entradas = normalizarEntradas({
      entradas: [
        {
          nombre: "guion.md",
          ruta_relativa: "/peliculas/uno/01-guion/guion.md",
          drive_id: "d1",
          sha256: "abc",
          size_bytes: 120,
          mtime: "2026-12-01T00:00:00Z",
          origen: "ambos",
          tipo: "archivo",
        },
        { rutaRelativa: "peliculas/uno/01-guion/vacio.md" },
        { nombre: "sin ruta" },
      ],
    });
    expect(entradas).toHaveLength(2);
    expect(entradas[0]).toMatchObject({
      nombre: "guion.md",
      rutaRelativa: "peliculas/uno/01-guion/guion.md",
      driveId: "d1",
      origen: "ambos",
      sizeBytes: 120,
    });
    expect(entradas[1]).toMatchObject({ nombre: "vacio.md", origen: "maggabox", driveId: null });
  });

  it("fusiona nodo y Drive: solo nodo, solo Drive, ambos y conflicto", () => {
    const nodo = [
      entrada({ rutaRelativa: "cat/proy/etapa/solo-nodo.md", sha256: "n1" }),
      entrada({ rutaRelativa: "cat/proy/etapa/igual.md", sha256: "same", driveId: "d-igual" }),
      entrada({ rutaRelativa: "cat/proy/etapa/difiere.md", sha256: "viejo", driveId: "d-dif" }),
    ];
    const drive = [
      entrada({ rutaRelativa: "cat/proy/etapa/solo-drive.md", sha256: "d1", origen: "drive" }),
      entrada({ rutaRelativa: "cat/proy/etapa/igual.md", sha256: "same", origen: "drive" }),
      entrada({ rutaRelativa: "cat/proy/etapa/difiere.md", sha256: "nuevo", origen: "drive" }),
    ];
    const unidas = fusionarManifiestos(nodo, drive);
    const porRuta = new Map(unidas.map((e) => [e.rutaRelativa, e]));
    expect(porRuta.get("cat/proy/etapa/solo-nodo.md")?.origen).toBe("maggabox");
    expect(porRuta.get("cat/proy/etapa/solo-drive.md")?.origen).toBe("drive");
    expect(porRuta.get("cat/proy/etapa/igual.md")?.origen).toBe("ambos");
    expect(porRuta.get("cat/proy/etapa/difiere.md")?.origen).toBe("conflicto");
  });

  it("no finge «ambos» cuando faltan datos para comparar", () => {
    const unidas = fusionarManifiestos(
      [entrada({ rutaRelativa: "a/b/c/x.md" })],
      [entrada({ rutaRelativa: "a/b/c/x.md", origen: "drive" })],
    );
    expect(unidas[0].origen).toBe("conflicto");
  });
});

describe("capas-cuenta · insignias", () => {
  it("traduce el origen a la insignia visible", () => {
    expect(insigniaDe("maggabox")).toBe("maggabox");
    expect(insigniaDe("drive")).toBe("drive");
    expect(insigniaDe("ambos")).toBe("ambos");
    expect(insigniaDe("conflicto")).toBe("difiere");
    expect(insigniaDe("ausente")).toBe("fuera-de-linea");
  });

  it("con el nodo fuera de línea lo que solo está en el nodo pasa a fuera de línea", () => {
    expect(insigniaDe("maggabox", false)).toBe("fuera-de-linea");
    expect(insigniaDe("ambos", false)).toBe("drive");
    expect(insigniaDe("conflicto", false)).toBe("fuera-de-linea");
  });

  it("cada insignia tiene texto legible en español", () => {
    expect(etiquetaInsignia("maggabox")).toBe("Maggabox");
    expect(etiquetaInsignia("drive")).toBe("Drive");
    expect(etiquetaInsignia("ambos")).toBe("En ambos");
    expect(etiquetaInsignia("difiere")).toBe("Difiere");
    expect(etiquetaInsignia("fuera-de-linea")).toBe("Fuera de línea");
  });
});

describe("capas-cuenta · árbol", () => {
  it("construye categorías → proyectos → etapas → archivos", () => {
    const arbol = construirArbol([
      entrada({ rutaRelativa: "peliculas/uno/01-guion/guion.md", driveId: "d1", origen: "ambos" }),
      entrada({ rutaRelativa: "peliculas/uno/02-storyboard/plano.png", origen: "maggabox" }),
      entrada({ rutaRelativa: "peliculas/dos/00-ficha/ficha.md", origen: "drive", driveId: "d2" }),
      entrada({ rutaRelativa: "redes/suelto.md" }),
      entrada({ rutaRelativa: "identidad/ficha-raiz.md" }),
    ]);
    expect(arbol.map((c) => c.nombre)).toEqual(["identidad", "peliculas", "redes"]);
    const peliculas = arbol.find((c) => c.nombre === "peliculas")!;
    expect(peliculas.proyectos.map((p) => p.nombre)).toEqual(["dos", "uno"]);
    const uno = peliculas.proyectos.find((p) => p.nombre === "uno")!;
    expect(uno.etapas.map((e) => e.nombre)).toEqual(["01-guion", "02-storyboard"]);
    expect(uno.etapas[0].archivos[0]).toMatchObject({
      nombre: "guion.md",
      insignia: "ambos",
      enlaceDrive: "https://drive.google.com/file/d/d1/view",
    });
    const redes = arbol.find((c) => c.nombre === "redes")!;
    expect(redes.archivos.map((a) => a.nombre)).toEqual(["suelto.md"]);
    const identidad = arbol.find((c) => c.nombre === "identidad")!;
    expect(identidad.archivos.map((a) => a.nombre)).toEqual(["ficha-raiz.md"]);
  });

  it("ignora manifiesto.json y .keep, y no pierde archivos sin etapa", () => {
    const arbol = construirArbol([
      entrada({ rutaRelativa: "cat/manifiesto.json" }),
      entrada({ rutaRelativa: "cat/.keep" }),
      entrada({ rutaRelativa: "cat/proy/archivo-suelto.md" }),
    ]);
    expect(arbol).toHaveLength(1);
    expect(arbol[0].proyectos[0].archivos.map((a) => a.nombre)).toEqual(["archivo-suelto.md"]);
    expect(contarArchivos(arbol)).toBe(1);
  });
});

describe("capas-cuenta · estado honesto de la capa", () => {
  const entradas = [
    entrada({ rutaRelativa: "cat/proy/etapa/a.md", origen: "ambos", driveId: "d1" }),
    entrada({ rutaRelativa: "cat/proy/etapa/b.md", origen: "maggabox" }),
  ];

  it("dice por qué no hay árbol si el nodo está fuera de línea y Drive no conecta", () => {
    const estado = resolverEstadoCapa({ nodoEnLinea: false, driveConectado: false });
    expect(estado.tipo).toBe("sin-datos");
    if (estado.tipo === "sin-datos") expect(estado.mensaje).toContain("Maggabox");
  });

  it("con el nodo fuera de línea pero Drive conectado, muestra el árbol y avisa", () => {
    const estado = resolverEstadoCapa({
      nodoEnLinea: false,
      driveConectado: true,
      entradasDrive: [entrada({ rutaRelativa: "cat/proy/etapa/a.md", origen: "drive", driveId: "d1" })],
    });
    expect(estado.tipo).toBe("ok");
    if (estado.tipo === "ok") {
      expect(estado.arbol[0].proyectos[0].etapas[0].archivos[0].insignia).toBe("drive");
      expect(estado.aviso).toContain("fuera de línea");
    }
  });

  it("si el nodo está en línea pero no hay manifiesto todavía, lo dice", () => {
    const estado = resolverEstadoCapa({ nodoEnLinea: true, driveConectado: true, entradasNodo: [], entradasDrive: [] });
    expect(estado.tipo).toBe("sin-datos");
    if (estado.tipo === "sin-datos") expect(estado.mensaje).toContain("manifiesto.json");
  });

  it("fusiona ambas fuentes y conserva el aviso cuando falta Drive", () => {
    const estado = resolverEstadoCapa({
      nodoEnLinea: true,
      driveConectado: false,
      entradasNodo: entradas,
      actualizado: "2026-12-01T00:00:00Z",
    });
    expect(estado.tipo).toBe("ok");
    if (estado.tipo === "ok") {
      expect(estado.actualizado).toBe("2026-12-01T00:00:00Z");
      expect(estado.aviso).toContain("Drive");
      expect(contarArchivos(estado.arbol)).toBe(2);
    }
  });

  it("propaga el error de lectura con su mensaje, sin árbol fingido", () => {
    const estado = resolverEstadoCapa({ nodoEnLinea: true, driveConectado: true, error: "Sesión de Drive caducada." });
    expect(estado).toEqual({ tipo: "error", mensaje: "Sesión de Drive caducada." });
  });
=======
>>>>>>> a116a4af7 (salvavidas · BIB1201Bc: trabajo del agente antes de las puertas (tsc / vitest))
});
