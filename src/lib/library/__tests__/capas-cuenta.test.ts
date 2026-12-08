// src/lib/library/__tests__/capas-cuenta.test.ts
import { describe, it, expect } from "vitest";
import {
  ETIQUETA_INSIGNIA,
  SEMILLA_PRODUCCION_STARSEED,
  combinarFuentes,
  construirArbol,
  contarArchivos,
  fusionarConSemilla,
  fusionarManifiestos,
  insigniaDeOrigen,
  normalizarCapas,
  urlDriveArchivo,
  validarManifiesto,
  type CapaCuenta,
  type EntradaManifiesto,
  type ManifiestoCapa,
} from "../capas-cuenta";

function entrada(parcial: Partial<EntradaManifiesto> = {}): EntradaManifiesto {
  return {
    nombre: "guion.md",
    ruta_relativa: "Peliculas/Proyecto A/01-guion/guion.md",
    drive_id: null,
    sha256: "sha-1",
    size_bytes: 10,
    mtime: "2026-12-01T00:00:00.000Z",
    origen: "maggabox",
    tipo: "archivo",
    ...parcial,
  };
}

function manifiesto(
  entradas: EntradaManifiesto[],
  extra: Partial<ManifiestoCapa> = {},
): ManifiestoCapa {
  return {
    version: 1,
    capa_id: "produccion-starseed",
    capa_nombre: "Producción StarSeed",
    actualizado: "2026-12-01T00:00:00.000Z",
    entradas,
    ...extra,
  };
}

const CAPA: CapaCuenta = {
  ...SEMILLA_PRODUCCION_STARSEED,
  id: "otra-capa",
  nombre: "Otra capa",
  ruta: "capas_privadas/maggasukha/otra-capa",
  rutaManifiesto: "capas_privadas/maggasukha/otra-capa/manifiesto.json",
};

describe("validarManifiesto", () => {
  it("acepta un manifiesto bien formado", () => {
    expect(validarManifiesto(manifiesto([entrada()]))).toBe(true);
    expect(validarManifiesto(manifiesto([]))).toBe(true);
  });

  it("rechaza versiones, entradas y orígenes inválidos", () => {
    expect(validarManifiesto(null)).toBe(false);
    expect(validarManifiesto({})).toBe(false);
    expect(validarManifiesto({ ...manifiesto([]), version: 2 })).toBe(false);
    expect(validarManifiesto({ ...manifiesto([]), entradas: "no" })).toBe(false);
    expect(
      validarManifiesto(manifiesto([entrada({ origen: "nube" as EntradaManifiesto["origen"] })])),
    ).toBe(false);
    expect(
      validarManifiesto(manifiesto([entrada({ ruta_relativa: "" })])),
    ).toBe(false);
  });
});

describe("normalizarCapas / fusionarConSemilla", () => {
  it("sin registro devuelve la semilla de Producción StarSeed", () => {
    expect(normalizarCapas(null)).toEqual([SEMILLA_PRODUCCION_STARSEED]);
    expect(normalizarCapas({})).toEqual([SEMILLA_PRODUCCION_STARSEED]);
  });

  it("acepta tanto { capas } como array y pone la semilla primero", () => {
    const lista = normalizarCapas({ capas: [CAPA] });
    expect(lista[0]).toEqual(SEMILLA_PRODUCCION_STARSEED);
    expect(lista[1]).toEqual(CAPA);
  });

  it("deduplica por id y descarta punteros inválidos", () => {
    const lista = normalizarCapas([
      CAPA,
      { ...CAPA, nombre: "Duplicada" },
      { id: "sin-ruta", nombre: "Rota" },
      null,
    ]);
    expect(lista.filter((c) => c.id === CAPA.id)).toHaveLength(1);
    expect(lista).toHaveLength(2);
  });

  it("deriva rutaManifiesto y estado por defecto", () => {
    const capa = normalizarCapas([
      { id: "x", nombre: "X", nodo: "a1", ruta: "capas/x/" },
    ]).find((c) => c.id === "x");
    expect(capa).toBeDefined();
    if (!capa) return;
    expect(capa.ruta).toBe("capas/x");
    expect(capa.rutaManifiesto).toBe("capas/x/manifiesto.json");
    expect(capa.estado).toBe("propuesta");
  });

  it("conserva la semilla guardada por la cuenta si existe", () => {
    const propia = { ...SEMILLA_PRODUCCION_STARSEED, actualizado: "2026-12-02T00:00:00.000Z" };
    expect(fusionarConSemilla([propia])[0]).toEqual(propia);
  });
});

describe("insignias y enlaces", () => {
  it("traduce cada origen a su insignia visible", () => {
    expect(insigniaDeOrigen("maggabox")).toBe("maggabox");
    expect(insigniaDeOrigen("drive")).toBe("drive");
    expect(insigniaDeOrigen("ambos")).toBe("ambos");
    expect(insigniaDeOrigen("conflicto")).toBe("difiere");
    expect(insigniaDeOrigen("ausente")).toBe("fuera-de-linea");
    expect(ETIQUETA_INSIGNIA["fuera-de-linea"]).toBe("Fuera de línea");
  });

  it("construye el enlace de Drive solo con id", () => {
    expect(urlDriveArchivo("abc")).toBe("https://drive.google.com/file/d/abc/view");
    expect(urlDriveArchivo(null)).toBeNull();
  });
});

describe("fusionarManifiestos", () => {
  it("sin ninguna fuente no inventa manifiesto", () => {
    expect(fusionarManifiestos(null, null)).toBeNull();
  });

  it("marca maggabox, drive y ambos según dónde esté el archivo", () => {
    const nodo = manifiesto([
      entrada({ ruta_relativa: "A/solo-nodo.md", origen: "maggabox" }),
      entrada({ ruta_relativa: "A/en-ambos.md", sha256: "igual" }),
    ]);
    const drive = manifiesto([
      entrada({ ruta_relativa: "A/en-ambos.md", sha256: "igual", origen: "drive", drive_id: "d1" }),
      entrada({ ruta_relativa: "A/solo-drive.md", sha256: "d", origen: "drive" }),
    ]);
    const fusion = fusionarManifiestos(nodo, drive);
    const porRuta = new Map((fusion?.entradas ?? []).map((e) => [e.ruta_relativa, e]));
    expect(porRuta.get("A/solo-nodo.md")?.origen).toBe("maggabox");
    expect(porRuta.get("A/solo-drive.md")?.origen).toBe("drive");
    expect(porRuta.get("A/en-ambos.md")?.origen).toBe("ambos");
    expect(porRuta.get("A/en-ambos.md")?.drive_id).toBe("d1");
  });

  it("marca conflicto cuando el mismo archivo difiere y conserva ausente", () => {
    const nodo = manifiesto([
      entrada({ ruta_relativa: "A/difiere.md", sha256: "uno", size_bytes: 10 }),
      entrada({ ruta_relativa: "A/ido.md", origen: "ausente", ausente_desde: "2026-12-01T00:00:00.000Z" }),
    ]);
    const drive = manifiesto([
      entrada({ ruta_relativa: "A/difiere.md", sha256: "dos", size_bytes: 20, origen: "drive" }),
    ]);
    const fusion = fusionarManifiestos(nodo, drive);
    const porRuta = new Map((fusion?.entradas ?? []).map((e) => [e.ruta_relativa, e]));
    expect(porRuta.get("A/difiere.md")?.origen).toBe("conflicto");
    expect(porRuta.get("A/ido.md")?.origen).toBe("ausente");
  });

  it("elige la fecha de manifiesto más reciente", () => {
    const nodo = manifiesto([entrada()], { actualizado: "2026-12-01T00:00:00.000Z" });
    const drive = manifiesto([entrada({ origen: "drive" })], { actualizado: "2026-12-03T00:00:00.000Z" });
    expect(fusionarManifiestos(nodo, drive)?.actualizado).toBe("2026-12-03T00:00:00.000Z");
  });
});

describe("construirArbol / contarArchivos", () => {
  const manifest = manifiesto([
    entrada({ nombre: "guion.md", ruta_relativa: "peliculas/Proyecto A/01-guion/guion.md" }),
    entrada({ nombre: "ficha.md", ruta_relativa: "peliculas/Proyecto A/00-ficha/ficha.md", origen: "drive" }),
    entrada({ nombre: "raiz.md", ruta_relativa: "peliculas/Proyecto A/raiz.md", origen: "ambos" }),
    entrada({ nombre: "board.png", ruta_relativa: "explicativos/Proyecto B/02-storyboard/board.png" }),
    entrada({ nombre: "carpeta", ruta_relativa: "peliculas/carpeta", tipo: "carpeta" }),
  ]);

  it("arma categorías → proyectos → etapas → archivos y ordena", () => {
    const arbol = construirArbol(manifest);
    expect(arbol.map((c) => c.nombre)).toEqual(["explicativos", "peliculas"]);
    const proyecto = arbol[1];
    expect(proyecto.tipo).toBe("categoria");
    expect(proyecto.hijos[0].tipo).toBe("proyecto");
    expect(proyecto.hijos[0].nombre).toBe("Proyecto A");
    const etapas = proyecto.hijos[0].hijos;
    expect(etapas.map((e) => e.nombre)).toEqual(["00-ficha", "01-guion", "raiz.md"]);
    expect(etapas[2].tipo).toBe("archivo");
    expect(etapas[0].hijos[0].archivo?.insignia).toBe("drive");
    expect(etapas[2].hijos).toHaveLength(0);
  });

  it("cuenta solo archivos reales y salta carpetas", () => {
    expect(contarArchivos(construirArbol(manifest))).toBe(4);
    expect(contarArchivos(construirArbol(null))).toBe(0);
  });
});

describe("combinarFuentes", () => {
  const conArchivo = manifiesto([entrada()]);

  it("con nodo y Drive en línea no inventa aviso", () => {
    const estado = combinarFuentes(CAPA, { nodo: conArchivo, drive: conArchivo });
    expect(estado.aviso).toBeNull();
    expect(estado.nodoEnLinea).toBe(true);
    expect(estado.driveEnLinea).toBe(true);
    expect(estado.totalArchivos).toBe(1);
    expect(estado.manifiesto?.entradas[0].origen).toBe("ambos");
  });

  it("sin nodo avisa que se muestra lo que hay en Drive", () => {
    const estado = combinarFuentes(CAPA, {
      nodo: null,
      drive: manifiesto([entrada({ origen: "drive" })]),
      nodoFueraDeLinea: true,
    });
    expect(estado.nodoEnLinea).toBe(false);
    expect(estado.aviso).toContain("fuera de línea");
    expect(estado.aviso).toContain("Drive");
  });

  it("sin nodo ni sesión de Drive dice las dos causas", () => {
    const estado = combinarFuentes(CAPA, {
      nodo: null,
      drive: null,
      nodoFueraDeLinea: true,
      driveSinSesion: true,
    });
    expect(estado.manifiesto).toBeNull();
    expect(estado.aviso).toContain("fuera de línea");
    expect(estado.aviso).toContain("sesión de Drive");
  });

  it("un manifiesto vacío no finge que hay archivos", () => {
    const estado = combinarFuentes(CAPA, { nodo: manifiesto([]), drive: null });
    expect(estado.totalArchivos).toBe(0);
    expect(estado.aviso).toContain("no tiene archivos");
  });
});
