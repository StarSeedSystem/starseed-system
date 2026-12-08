// Pruebas de la lógica pura de «Capas de mi cuenta» (BIB1201B).
// Solo se prueban funciones puras: registro, validación, fusión de manifiestos e insignias.
import { describe, it, expect } from "vitest";
import {
  CAPA_PRODUCCION_STARSEED,
  ETIQUETA_ESTADO,
  avisosDeFuentes,
  fusionarManifiesto,
  normalizarRegistroCapas,
  semillaRegistroCapas,
  validarManifiesto,
  type ManifiestoCapa,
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
