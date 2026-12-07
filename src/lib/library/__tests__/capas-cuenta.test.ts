// src/lib/library/__tests__/capas-cuenta.test.ts
// Pruebas puras de «Capas de mi cuenta» (BIB1201B). Sin red ni disco: las
// fuentes (nodo/Drive) se simulan con funciones inyectadas.
import { describe, it, expect } from "vitest";
import {
  CAPA_PRODUCCION_STARSEED_ID,
  ETIQUETA_INSIGNIA,
  PUNTERO_PRODUCCION_STARSEED,
  calcularInsignia,
  cargarArbolCapa,
  fusionarArboles,
  normalizarManifiesto,
  normalizarPuntero,
  normalizarRegistro,
  registroSemilla,
  validarManifiesto,
  type EntradaManifiesto,
  type FuentesCapa,
  type ManifiestoCapa,
  type PunteroCapa,
} from "../capas-cuenta";

function entrada(extra: Partial<EntradaManifiesto> = {}): EntradaManifiesto {
  return {
    nombre: "guion.md",
    rutaRelativa: "Peliculas/#3-simbolo/01-guion/guion.md",
    categoria: "Peliculas",
    proyecto: "#3-simbolo",
    etapa: "01-guion",
    driveId: null,
    sha256: "aaa",
    sizeBytes: 100,
    mtime: "2026-12-06T10:00:00.000Z",
    origen: "maggabox",
    tipo: "archivo",
    variacion: 0,
    ausenteDesde: null,
    ...extra,
  };
}

function manifiesto(
  entradas: EntradaManifiesto[],
  extra: Partial<ManifiestoCapa> = {},
): ManifiestoCapa {
  return {
    version: 1,
    capaId: CAPA_PRODUCCION_STARSEED_ID,
    capaNombre: "Producción StarSeed",
    actualizado: "2026-12-06T10:00:00.000Z",
    entradas,
    ...extra,
  };
}

const CAPA: PunteroCapa = { ...PUNTERO_PRODUCCION_STARSEED };

describe("registro por cuenta", () => {
  it("la semilla trae Producción StarSeed con su puntero de Drive y canal", () => {
    const registro = registroSemilla("2026-12-06T00:00:00.000Z");
    expect(registro.version).toBe(1);
    expect(registro.actualizado).toBe("2026-12-06T00:00:00.000Z");
    expect(registro.capas).toHaveLength(1);
    expect(registro.capas[0]).toMatchObject({
      id: CAPA_PRODUCCION_STARSEED_ID,
      nombre: "Producción StarSeed",
      nodo: "maggabox",
      driveCarpetaId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
      canal: "Producción audiovisual · diseño",
      origen: "semilla",
    });
  });

  it("sin fila guardada devuelve la semilla, nunca un registro vacío", () => {
    const registro = normalizarRegistro(null, "2026-12-06T00:00:00.000Z");
    expect(registro.capas.map((c) => c.id)).toEqual([CAPA_PRODUCCION_STARSEED_ID]);
  });

  it("conserva las capas publicadas y sobrescribe la semilla por id sin duplicarla", () => {
    const registro = normalizarRegistro(
      {
        actualizado: "2026-12-06T09:00:00.000Z",
        capas: [
          { ...PUNTERO_PRODUCCION_STARSEED, nombre: "Producción StarSeed (viva)" },
          { id: "starseed-diseno", nombre: "Diseño StarSeed", ruta: "capas_privadas/maggasukha/diseno" },
        ],
      },
      "2026-12-06T00:00:00.000Z",
    );
    expect(registro.actualizado).toBe("2026-12-06T09:00:00.000Z");
    expect(registro.capas).toHaveLength(2);
    expect(registro.capas.find((c) => c.id === CAPA_PRODUCCION_STARSEED_ID)?.nombre)
      .toBe("Producción StarSeed (viva)");
    expect(registro.capas.find((c) => c.id === "starseed-diseno")?.origen).toBe("publicada");
  });

  it("descarta punteros inválidos y acepta alias en snake_case", () => {
    const registro = normalizarRegistro({
      capas: [
        {},
        { id: "sin-ruta", nombre: "Rota" },
        {
          id: "starseed-identidad",
          nombre: "Identidad StarSeed",
          maggabox_ruta: "capas_privadas/maggasukha/identidad",
          drive_id_raiz: "drive-123",
          canal_metagenesis: "Identidad · marca",
        },
      ],
    });
    expect(registro.capas.map((c) => c.id).sort()).toEqual(
      [CAPA_PRODUCCION_STARSEED_ID, "starseed-identidad"].sort(),
    );
    expect(normalizarPuntero(null)).toBeNull();
    expect(registro.capas.find((c) => c.id === "starseed-identidad")).toMatchObject({
      ruta: "capas_privadas/maggasukha/identidad",
      driveCarpetaId: "drive-123",
      canal: "Identidad · marca",
    });
  });
});

describe("validarManifiesto", () => {
  it("acepta las tres formas conocidas y rechaza lo que no es manifiesto", () => {
    expect(validarManifiesto({ categorias: [] })).toBe(true);
    expect(validarManifiesto({ entradas: [] })).toBe(true);
    expect(validarManifiesto({ archivos: [] })).toBe(true);
    expect(validarManifiesto([])).toBe(true);
    expect(validarManifiesto({})).toBe(false);
    expect(validarManifiesto(null)).toBe(false);
    expect(validarManifiesto("texto")).toBe(false);
  });
});

describe("normalizarManifiesto", () => {
  it("lee las entradas de BIB1201C y reparte la ruta en categoría, proyecto y etapa", () => {
    const normalizado = normalizarManifiesto({
      version: 2,
      capa_id: "produccion-starseed",
      capa_nombre: "Producción StarSeed",
      actualizado: "2026-12-06T10:00:00.000Z",
      entradas: [
        {
          nombre: "guion.md",
          ruta_relativa: "Peliculas/#3-simbolo/01-guion/guion.md",
          drive_id: "d-1",
          sha256: "abc",
          size_bytes: 42,
          mtime: "2026-12-06T09:00:00.000Z",
          origen: "ambos",
          tipo: "archivo",
        },
      ],
    });
    expect(normalizado).not.toBeNull();
    expect(normalizado?.version).toBe(2);
    expect(normalizado?.capaId).toBe("produccion-starseed");
    const fila = normalizado?.entradas[0];
    expect(fila).toMatchObject({
      nombre: "guion.md",
      categoria: "Peliculas",
      proyecto: "#3-simbolo",
      etapa: "01-guion",
      driveId: "d-1",
      sha256: "abc",
      sizeBytes: 42,
      origen: "ambos",
    });
  });

  it("acepta el árbol estructurado de categorías y una lista plana de archivos", () => {
    const arbol = normalizarManifiesto({
      categorias: [
        {
          nombre: "Redes",
          proyectos: [
            {
              nombre: "Corto",
              etapas: [{ nombre: "02-storyboard", archivos: [{ nombre: "plano.png" }] }],
            },
          ],
        },
      ],
    });
    expect(arbol?.entradas[0]).toMatchObject({
      nombre: "plano.png",
      categoria: "Redes",
      proyecto: "Corto",
      etapa: "02-storyboard",
      rutaRelativa: "Redes/Corto/02-storyboard/plano.png",
    });

    const plano = normalizarManifiesto({ archivos: [{ ruta: "a/b/c/nota.md", sizeBytes: 7 }] });
    expect(plano?.entradas[0]).toMatchObject({ categoria: "a", proyecto: "b", etapa: "c", sizeBytes: 7 });
  });

  it("tolera campos ausentes y devuelve null cuando no hay manifiesto", () => {
    const tolerante = normalizarManifiesto({ entradas: [{ ruta_relativa: "solo/ruta/etapa/archivo.bin" }] });
    expect(tolerante?.entradas[0]).toMatchObject({
      nombre: "archivo.bin",
      sha256: "",
      sizeBytes: 0,
      origen: "maggabox",
    });
    expect(normalizarManifiesto({})).toBeNull();
    expect(normalizarManifiesto(null)).toBeNull();
    expect(normalizarManifiesto({ entradas: [{}, null, { nombre: "ok.md", ruta: "x/y/z/ok.md" }] })?.entradas)
      .toHaveLength(1);
  });
});

describe("calcularInsignia", () => {
  it("marca en ambos cuando las dos copias coinciden", () => {
    expect(calcularInsignia(entrada(), entrada(), true)).toBe("ambos");
    expect(ETIQUETA_INSIGNIA.ambos).toBe("En ambos");
  });

  it("marca difiere cuando cambia el sha256, el tamaño o hay conflicto", () => {
    expect(calcularInsignia(entrada(), entrada({ sha256: "bbb" }), true)).toBe("difiere");
    expect(calcularInsignia(entrada({ sha256: "" }), entrada({ sha256: "", sizeBytes: 200 }), true))
      .toBe("difiere");
    expect(calcularInsignia(entrada({ origen: "conflicto" }), entrada(), true)).toBe("difiere");
  });

  it("distingue Maggabox, Drive y fuera de línea", () => {
    expect(calcularInsignia(entrada(), null, true)).toBe("maggabox");
    expect(calcularInsignia(entrada(), null, false)).toBe("fuera-linea");
    expect(calcularInsignia(null, entrada({ origen: "drive" }), true)).toBe("drive");
    expect(calcularInsignia(null, entrada({ origen: "maggabox" }), true)).toBe("maggabox");
    expect(calcularInsignia(null, entrada({ origen: "maggabox" }), false)).toBe("fuera-linea");
    expect(calcularInsignia(entrada({ origen: "ausente" }), null, true)).toBe("fuera-linea");
    expect(calcularInsignia(entrada({ origen: "ambos" }), null, true)).toBe("ambos");
  });
});

describe("fusionarArboles", () => {
  it("funde nodo y Drive en categorías → proyectos → etapas → archivos con sus insignias", () => {
    const nodo = manifiesto([
      entrada(),
      entrada({ nombre: "ficha.md", rutaRelativa: "Peliculas/#3-simbolo/00-ficha/ficha.md", etapa: "00-ficha", sha256: "n1" }),
    ]);
    const drive = manifiesto(
      [
        entrada({ driveId: "d-1" }),
        entrada({
          nombre: "extra.png",
          rutaRelativa: "Redes/Corto/02-storyboard/extra.png",
          categoria: "Redes",
          proyecto: "Corto",
          etapa: "02-storyboard",
          origen: "drive",
          driveId: "d-2",
        }),
      ],
      { actualizado: "2026-12-05T00:00:00.000Z" },
    );

    const arbol = fusionarArboles(nodo, drive, { nodoEnLinea: true });
    expect(arbol.origen).toBe("ambos");
    expect(arbol.totalArchivos).toBe(3);
    expect(arbol.actualizado).toBe("2026-12-06T10:00:00.000Z");
    expect(arbol.categorias.map((c) => c.nombre)).toEqual(["Peliculas", "Redes"]);

    const peliculas = arbol.categorias[0];
    expect(peliculas.proyectos[0].nombre).toBe("#3-simbolo");
    expect(peliculas.proyectos[0].etapas.map((e) => e.nombre)).toEqual(["01-guion", "00-ficha"]);
    expect(peliculas.proyectos[0].etapas[0].archivos[0]).toMatchObject({
      nombre: "guion.md",
      insignia: "ambos",
      driveId: "d-1",
    });
    expect(peliculas.proyectos[0].etapas[1].archivos[0].insignia).toBe("maggabox");
    expect(arbol.categorias[1].proyectos[0].etapas[0].archivos[0].insignia).toBe("drive");
    expect(arbol.avisos).toEqual([]);
  });

  it("sin nodo usa Drive y avisa; los archivos que solo estaban en el nodo quedan fuera de línea", () => {
    const drive = manifiesto([
      entrada({ origen: "maggabox" }),
      entrada({
        nombre: "doc.md",
        rutaRelativa: "Peliculas/#3-simbolo/01-guion/doc.md",
        origen: "ambos",
        driveId: "d-3",
      }),
    ]);
    const arbol = fusionarArboles(null, drive, {
      nodoEnLinea: false,
      motivoNodo: "sin-nodo",
    });
    expect(arbol.origen).toBe("drive");
    expect(arbol.avisos[0]).toContain("fuera de línea");
    expect(arbol.categorias[0].proyectos[0].etapas[0].archivos.map((a) => a.insignia))
      .toEqual(["fuera-linea", "ambos"]);
  });

  it("sin nodo ni Drive no finge una lista vacía: dice qué falta", () => {
    const arbol = fusionarArboles(null, null, {
      motivoNodo: "sin-nodo",
      motivoDrive: "sesion-caducada",
    });
    expect(arbol.origen).toBe("ninguno");
    expect(arbol.vacio).toBe(true);
    expect(arbol.categorias).toEqual([]);
    expect(arbol.avisos.join(" ")).toContain("No hay ninguna fuente disponible");
    expect(arbol.avisos.join(" ")).toContain("sesión de Drive caducó");
  });

  it("con una sola fuente respeta el origen que trae el manifiesto", () => {
    const arbol = fusionarArboles(
      null,
      manifiesto([entrada({ origen: "conflicto" })]),
      { nodoEnLinea: true },
    );
    expect(arbol.categorias[0].proyectos[0].etapas[0].archivos[0].insignia).toBe("difiere");
    expect(arbol.avisos.length).toBe(1);
  });

  it("una capa sincronizada sin archivos se explica, no se muestra vacía sin más", () => {
    const arbol = fusionarArboles(manifiesto([]), manifiesto([]), { nodoEnLinea: true });
    expect(arbol.vacio).toBe(true);
    expect(arbol.avisos).toContain("La capa todavía no tiene archivos sincronizados.");
  });
});

describe("cargarArbolCapa", () => {
  function fuentes(
    nodo: () => Promise<{ manifiesto: unknown | null; motivo?: "sin-nodo" | "error" }>,
    drive: () => Promise<{ manifiesto: unknown | null; motivo?: "sin-cuenta" | "sesion-caducada" | "error" }>,
  ): FuentesCapa {
    return {
      leerNodo: async () => nodo(),
      leerDrive: async () => drive(),
    };
  }

  it("usa el nodo y Drive cuando ambos responden", async () => {
    const arbol = await cargarArbolCapa(
      CAPA,
      fuentes(
        async () => ({ manifiesto: { entradas: [{ ruta_relativa: "A/B/C/uno.md" }] } }),
        async () => ({ manifiesto: { entradas: [{ ruta_relativa: "A/B/C/uno.md", origen: "ambos" }] } }),
      ),
    );
    expect(arbol.origen).toBe("ambos");
    expect(arbol.capaId).toBe(CAPA_PRODUCCION_STARSEED_ID);
    expect(arbol.categorias[0].proyectos[0].etapas[0].archivos[0].insignia).toBe("ambos");
  });

  it("cae a Drive si el nodo falla y lo dice", async () => {
    const arbol = await cargarArbolCapa(
      CAPA,
      fuentes(
        async () => {
          throw new Error("sin conexión");
        },
        async () => ({ manifiesto: { entradas: [{ ruta_relativa: "A/B/C/uno.md", origen: "drive" }] } }),
      ),
    );
    expect(arbol.origen).toBe("drive");
    expect(arbol.categorias[0].proyectos[0].etapas[0].archivos[0].insignia).toBe("drive");
    expect(arbol.avisos.join(" ")).toContain("No se pudo leer el manifiesto del nodo");
  });

  it("cae al nodo si Drive no tiene sesión y lo dice", async () => {
    const arbol = await cargarArbolCapa(
      CAPA,
      fuentes(
        async () => ({ manifiesto: { entradas: [{ ruta_relativa: "A/B/C/uno.md" }] } }),
        async () => ({ manifiesto: null, motivo: "sesion-caducada" }),
      ),
    );
    expect(arbol.origen).toBe("nodo");
    expect(arbol.avisos.join(" ")).toContain("sesión de Drive caducó");
  });

  it("sin ninguna fuente devuelve un árbol vacío con motivo, no una lista fingida", async () => {
    const arbol = await cargarArbolCapa(
      CAPA,
      fuentes(
        async () => ({ manifiesto: null, motivo: "sin-nodo" }),
        async () => ({ manifiesto: null, motivo: "sin-cuenta" }),
      ),
    );
    expect(arbol.origen).toBe("ninguno");
    expect(arbol.vacio).toBe(true);
    expect(arbol.avisos.length).toBeGreaterThanOrEqual(2);
  });
});
