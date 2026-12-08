// Pruebas de la lógica pura de «Capas de mi cuenta» (BIB1201B).
// Solo se prueban funciones puras: registro, validación, fusión de manifiestos e insignias.
import { describe, it, expect } from "vitest";
import {
  CAPA_PRODUCCION_STARSEED,
  ETIQUETA_ESTADO,
  avisosDeFuentes,
  cargarCapasDeCuenta,
  fusionarManifiesto,
  normalizarManifiesto,
  normalizarRegistroCapas,
  semillaRegistroCapas,
  validarManifiesto,
  type ManifiestoCapa,
  type PunteroCapa,
  type RegistroCapas,
} from "../capas-cuenta";

function manifiesto(
  capa: string,
  archivos: { ruta: string; sha256?: string; bytes?: number }[],
): ManifiestoCapa {
  return {
    version: 1,
    capa,
    categorias: [
      {
        nombre: "peliculas",
        proyectos: [
          {
            nombre: "proyecto-uno",
            etapas: [
              {
                nombre: "01-guion",
                archivos: archivos.map((a) => ({ nombre: a.ruta.split("/").pop() ?? a.ruta, ...a })),
              },
            ],
          },
        ],
      },
    ],
  };
}

function rutas(m: ManifiestoCapa | null): string[] {
  if (!m) return [];
  return m.categorias.flatMap((c) => c.proyectos.flatMap((p) => p.etapas.flatMap((e) => e.archivos.map((a) => a.ruta))));
}

function estadoDe(m: ManifiestoCapa | null, ruta: string): string | undefined {
  if (!m) return undefined;
  for (const c of m.categorias) for (const p of c.proyectos) for (const e of p.etapas)
    for (const a of e.archivos) if (a.ruta === ruta) return a.estado;
  return undefined;
}

describe("semilla y registro de capas", () => {
  it("la semilla trae Producción StarSeed con su puntero de Maggabox y Drive", () => {
    const reg = semillaRegistroCapas();
    expect(reg.capas).toHaveLength(1);
    expect(reg.capas[0]).toMatchObject({
      id: "produccion-starseed",
      nombre: "Producción StarSeed",
      nodo: "maggabox",
      driveId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
    });
    expect(reg.capas[0].ruta).toContain("capas_privadas/maggasukha/produccion-starseed");
  });

  it("normaliza un doc vacío a la semilla", () => {
    const reg = normalizarRegistroCapas(null);
    expect(reg.capas.map((c) => c.id)).toEqual([CAPA_PRODUCCION_STARSEED.id]);
  });

  it("conserva capas publicadas, descarta basura y no duplica ids", () => {
    const reg = normalizarRegistroCapas({
      version: 2,
      capas: [
        { id: "area-x", nombre: "Área X", nodo: "maggabox", ruta: "x", driveId: "d", canal: "c" },
        { id: "area-x", nombre: "Duplicada" },
        { nombre: "sin id" },
        null,
      ],
    });
    expect(reg.version).toBe(2);
    expect(reg.capas.map((c) => c.id)).toEqual([CAPA_PRODUCCION_STARSEED.id, "area-x"]);
    expect(reg.capas[1].nombre).toBe("Área X");
  });

  it("siempre garantiza la semilla aunque el doc guardado la omita", () => {
    const reg = normalizarRegistroCapas({ capas: [{ id: "otra", nombre: "Otra" }] });
    expect(reg.capas.some((c) => c.id === CAPA_PRODUCCION_STARSEED.id)).toBe(true);
  });
});

describe("validarManifiesto", () => {
  it("acepta un árbol categorías → proyectos → etapas → archivos", () => {
    expect(validarManifiesto(manifiesto("maggabox", [{ ruta: "a/b.md" }]))).toBe(true);
  });

  it("rechaza null, objetos sin categorías y archivos sin ruta", () => {
    expect(validarManifiesto(null)).toBe(false);
    expect(validarManifiesto({ version: 1, capa: "x" })).toBe(false);
    expect(validarManifiesto({ version: 1, capa: "x", categorias: [{ nombre: "c", proyectos: [{ nombre: "p", etapas: [{ nombre: "e", archivos: [{ nombre: "sin ruta" }] }] }] }] })).toBe(false);
  });
});

describe("fusionarManifiesto", () => {
  it("sin ninguna fuente devuelve null (la vista avisa, no finge una lista vacía)", () => {
    expect(fusionarManifiesto(null, null)).toBeNull();
  });

  it("con una sola fuente marca la insignia de ese lado", () => {
    const soloNodo = fusionarManifiesto(manifiesto("maggabox", [{ ruta: "a/b.md" }]), null);
    expect(estadoDe(soloNodo, "a/b.md")).toBe("maggabox");
    const soloDrive = fusionarManifiesto(null, manifiesto("drive", [{ ruta: "a/b.md" }]));
    expect(estadoDe(soloDrive, "a/b.md")).toBe("drive");
  });

  it("une los archivos de ambos lados", () => {
    const m = fusionarManifiesto(
      manifiesto("maggabox", [{ ruta: "solo-nodo.md" }]),
      manifiesto("drive", [{ ruta: "solo-drive.md" }]),
    );
    expect(rutas(m).sort()).toEqual(["solo-drive.md", "solo-nodo.md"]);
    expect(estadoDe(m, "solo-nodo.md")).toBe("maggabox");
    expect(estadoDe(m, "solo-drive.md")).toBe("drive");
  });

  it("marca «ambos» si coincide el sha256 y «difiere» si no", () => {
    const m = fusionarManifiesto(
      manifiesto("maggabox", [{ ruta: "igual.md", sha256: "aa" }, { ruta: "cambia.md", sha256: "aa" }]),
      manifiesto("drive", [{ ruta: "igual.md", sha256: "aa" }, { ruta: "cambia.md", sha256: "bb" }]),
    );
    expect(estadoDe(m, "igual.md")).toBe("ambos");
    expect(estadoDe(m, "cambia.md")).toBe("difiere");
  });

  it("conserva la fecha más reciente de los dos manifiestos", () => {
    const a = { ...manifiesto("maggabox", []), actualizado: "2026-12-01T00:00:00.000Z" };
    const b = { ...manifiesto("drive", []), actualizado: "2026-12-02T00:00:00.000Z" };
    expect(fusionarManifiesto(a, b)?.actualizado).toBe("2026-12-02T00:00:00.000Z");
  });
});

describe("avisosDeFuentes e insignias", () => {
  it("avisa de la fuente que falta", () => {
    expect(avisosDeFuentes(true, true)).toEqual([]);
    expect(avisosDeFuentes(false, true).join(" ")).toContain("Maggabox no está en línea");
    expect(avisosDeFuentes(true, false).join(" ")).toContain("sesión de Drive");
  });

  it("sin nodo ni Drive dice que no se puede leer, no devuelve lista vacía callada", () => {
    const avisos = avisosDeFuentes(false, false);
    expect(avisos).toHaveLength(3);
    expect(avisos.join(" ")).toContain("No se puede leer la capa");
  });

  it("cada estado tiene etiqueta legible en español", () => {
    expect(ETIQUETA_ESTADO.maggabox).toBe("Maggabox");
    expect(ETIQUETA_ESTADO.drive).toBe("Drive");
    expect(ETIQUETA_ESTADO.ambos).toBe("En ambos");
    expect(ETIQUETA_ESTADO.difiere).toBe("Difiere");
    expect(ETIQUETA_ESTADO["fuera-de-linea"]).toBe("Fuera de línea");
  });
});

describe("manifiesto.json real de BIB1201C (entradas planas)", () => {
  const crudo = {
    version: 1,
    capa_id: "produccion-starseed",
    capa_nombre: "Producción StarSeed",
    actualizado: "2026-12-02T00:00:00.000Z",
    entradas: [
      {
        nombre: "guion.md",
        ruta_relativa: "peliculas/proyecto-uno/01-guion/guion.md",
        drive_id: "drive-1",
        sha256: "aa",
        size_bytes: 12,
        mtime: "2026-12-01T00:00:00.000Z",
        origen: "ambos",
        tipo: "archivo",
      },
      {
        nombre: "notas.md",
        ruta_relativa: "peliculas/proyecto-uno/01-guion/notas.md",
        drive_id: null,
        sha256: "bb",
        size_bytes: 5,
        origen: "maggabox",
        tipo: "archivo",
      },
      {
        nombre: "suelto.md",
        ruta_relativa: "suelto.md",
        drive_id: "drive-2",
        sha256: "cc",
        size_bytes: 3,
        origen: "drive",
        tipo: "archivo",
      },
      {
        nombre: "manifiesto.json",
        ruta_relativa: "manifiesto.json",
        drive_id: null,
        sha256: "dd",
        origen: "drive",
        tipo: "archivo",
      },
    ],
  };

  function archivoDe(m: ManifiestoCapa | null, ruta: string) {
    if (!m) return undefined;
    for (const c of m.categorias) for (const p of c.proyectos)
      for (const e of p.etapas) for (const a of e.archivos) if (a.ruta === ruta) return a;
    return undefined;
  }

  it("convierte las entradas planas en categorías → proyectos → etapas → archivos", () => {
    const m = normalizarManifiesto(crudo);
    expect(m?.capa).toBe("Producción StarSeed");
    expect(m?.actualizado).toBe("2026-12-02T00:00:00.000Z");
    const categoria = m?.categorias.find((c) => c.nombre === "peliculas");
    expect(categoria?.proyectos[0]?.nombre).toBe("proyecto-uno");
    expect(categoria?.proyectos[0]?.etapas[0]?.nombre).toBe("01-guion");
    expect(archivoDe(m, "peliculas/proyecto-uno/01-guion/guion.md")?.nombre).toBe("guion.md");
  });

  it("traduce el origen del manifiesto a la insignia y arma el enlace de Drive", () => {
    const m = normalizarManifiesto(crudo);
    const guion = archivoDe(m, "peliculas/proyecto-uno/01-guion/guion.md");
    expect(guion?.estado).toBe("ambos");
    expect(guion?.driveId).toBe("drive-1");
    expect(guion?.enlace).toContain("drive.google.com/file/d/drive-1");
    expect(archivoDe(m, "peliculas/proyecto-uno/01-guion/notas.md")?.estado).toBe("maggabox");
    expect(archivoDe(m, "suelto.md")?.estado).toBe("drive");
  });

  it("ignora el propio manifiesto.json y no pierde archivos de la raíz", () => {
    const m = normalizarManifiesto(crudo);
    expect(archivoDe(m, "manifiesto.json")).toBeUndefined();
    expect(m?.categorias.some((c) => c.nombre === "General")).toBe(true);
  });

  it("al fusionar los dos lados conserva la insignia explícita del manifiesto", () => {
    const m = normalizarManifiesto(crudo) as ManifiestoCapa;
    const fusionado = fusionarManifiesto(m, m);
    expect(archivoDe(fusionado, "peliculas/proyecto-uno/01-guion/notas.md")?.estado).toBe("maggabox");
    expect(archivoDe(fusionado, "peliculas/proyecto-uno/01-guion/guion.md")?.estado).toBe("ambos");
  });

  it("rechaza un objeto sin categorías ni entradas", () => {
    expect(normalizarManifiesto({ version: 1, capa: "x" })).toBeNull();
    expect(normalizarManifiesto(null)).toBeNull();
  });
});

describe("cargarCapasDeCuenta · conexión real de registro y fuentes", () => {
  const puntero: PunteroCapa = { ...CAPA_PRODUCCION_STARSEED, driveId: "drive-raiz" };
  const registro: RegistroCapas = { version: 1, capas: [puntero] };

  it("usa el registro de la cuenta, fusiona el manifiesto y avisa de la fuente que falta", async () => {
    const guardados: RegistroCapas[] = [];
    const capas = await cargarCapasDeCuenta("uid-1", {
      leerRegistro: async () => registro,
      guardarRegistro: async (_uid, reg) => { guardados.push(reg); },
      fuenteNodo: async () => ({ manifiesto: manifiesto("maggabox", [{ ruta: "a/b.md", sha256: "aa" }]), disponible: true }),
      fuenteDrive: async () => ({ manifiesto: null, disponible: false }),
    });

    expect(guardados).toHaveLength(1);
    expect(capas).toHaveLength(1);
    expect(capas[0].puntero.id).toBe(puntero.id);
    expect(capas[0].nodoEnLinea).toBe(true);
    expect(capas[0].driveDisponible).toBe(false);
    expect(capas[0].manifiesto?.categorias.length).toBe(1);
    expect(capas[0].avisos.join(" ")).toContain("sesión de Drive");
  });

  it("sin nodo ni Drive no finge un árbol vacío: devuelve null y los tres avisos", async () => {
    const capas = await cargarCapasDeCuenta("uid-1", {
      leerRegistro: async () => registro,
      guardarRegistro: async () => {},
      fuenteNodo: async () => ({ manifiesto: null, disponible: false }),
      fuenteDrive: async () => ({ manifiesto: null, disponible: false }),
    });
    expect(capas[0].manifiesto).toBeNull();
    expect(capas[0].avisos).toHaveLength(3);
  });

  it("si la cuenta no tiene registro guardado, siembra Producción StarSeed", async () => {
    const guardados: RegistroCapas[] = [];
    const capas = await cargarCapasDeCuenta("uid-nuevo", {
      leerRegistro: async () => ({ version: 1, capas: [] }),
      guardarRegistro: async (_uid, reg) => { guardados.push(reg); },
      fuenteNodo: async () => ({ manifiesto: null, disponible: false }),
      fuenteDrive: async () => ({ manifiesto: null, disponible: false }),
    });
    expect(guardados[0]?.capas[0]?.id).toBe(CAPA_PRODUCCION_STARSEED.id);
    expect(capas.map((c) => c.puntero.id)).toEqual([CAPA_PRODUCCION_STARSEED.id]);
  });
});
