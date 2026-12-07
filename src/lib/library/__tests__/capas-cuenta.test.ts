import { describe, it, expect } from "vitest";
import {
  CLAVE_CAPAS,
  SEMILLA_PRODUCCION,
  avisosDeEstado,
  contarArchivos,
  fusionarManifiestos,
  manifiestoVacio,
  normalizarManifiesto,
  normalizarRegistro,
  registroPorDefecto,
  type ManifiestoCapa,
} from "../capas-cuenta";

function manifiesto(archivos: { ruta: string; sha256?: string; enlace?: string; nombre?: string }[]): ManifiestoCapa {
  return normalizarManifiesto({ archivos });
}

describe("registro de capas de la cuenta", () => {
  it("la llave es la acordada y la semilla es un puntero puro", () => {
    expect(CLAVE_CAPAS).toBe("library-capas");
    const registro = registroPorDefecto();
    expect(registro.capas).toHaveLength(1);
    expect(registro.capas[0]).toMatchObject({
      id: SEMILLA_PRODUCCION.id,
      nombre: "Producción StarSeed",
      nodo: "maggabox",
      driveId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
    });
    // Solo punteros: ninguna clave de contenido privado.
    expect(Object.keys(registro.capas[0])).not.toContain("archivos");
    expect(Object.keys(registro.capas[0])).not.toContain("contenido");
  });

  it("normaliza un array, deduplica por id y siempre conserva la semilla", () => {
    const registro = normalizarRegistro([
      { id: "area-diseno", nombre: "Área de diseño", nodo: "a1", ruta: "capas/diseno" },
      { id: "area-diseno", nombre: "Repetida", nodo: "a1", ruta: "otra" },
      { id: "", nombre: "Sin id" },
    ]);
    expect(registro.capas.map((c) => c.id)).toEqual(["produccion-starseed", "area-diseno"]);
    expect(registro.capas.find((c) => c.id === "area-diseno")?.nombre).toBe("Área de diseño");
  });

  it("acepta { capas } y descarta valores ajenos sin lanzar", () => {
    expect(normalizarRegistro(null).capas[0].id).toBe(SEMILLA_PRODUCCION.id);
    const registro = normalizarRegistro({ capas: [{ id: "x", nombre: "Capa X", nodo: "", ruta: "x" }], actualizado: "2026-12-01" });
    expect(registro.capas.find((c) => c.id === "x")?.nodo).toBe("maggabox");
    expect(registro.actualizado).toBe("2026-12-01");
  });
});

describe("manifiesto de la capa", () => {
  it("normaliza el árbol anidado categorías → proyectos → etapas → archivos", () => {
    const m = normalizarManifiesto({
      actualizado: "2026-12-01T10:00:00Z",
      categorias: [
        {
          nombre: "Películas",
          proyectos: [
            {
              nombre: "Cortos",
              etapas: [{ nombre: "01-guion", archivos: [{ nombre: "guion.md", ruta: "guion.md", sha256: "aaa", tamano: 12 }] }],
            },
          ],
        },
      ],
    });
    expect(m.actualizado).toBe("2026-12-01T10:00:00Z");
    expect(m.categorias[0].proyectos[0].etapas[0].archivos[0]).toMatchObject({ nombre: "guion.md", sha256: "aaa", tamano: 12 });
    expect(contarArchivos(m)).toBe(1);
  });

  it("normaliza la lista plana usando la ruta categoría/proyecto/etapa/archivo", () => {
    const m = manifiesto([{ ruta: "Identidad/Personajes/06-assets/simbolo.svg", sha256: "b1", enlace: "https://drive.example/s" }]);
    const archivo = m.categorias[0].proyectos[0].etapas[0].archivos[0];
    expect(m.categorias[0].nombre).toBe("Identidad");
    expect(m.categorias[0].proyectos[0].nombre).toBe("Personajes");
    expect(archivo.nombre).toBe("simbolo.svg");
    expect(archivo.enlace).toBe("https://drive.example/s");
  });

  it("un valor inválido devuelve un manifiesto vacío, nunca lanza", () => {
    expect(normalizarManifiesto(null)).toEqual(manifiestoVacio());
    expect(contarArchivos(normalizarManifiesto("basura"))).toBe(0);
  });
});

describe("fusión y presencia", () => {
  it("marca «ambos» cuando el archivo está en los dos lados y coincide", () => {
    const m = fusionarManifiestos(manifiesto([{ ruta: "A/P/E/f.md", sha256: "1" }]), manifiesto([{ ruta: "A/P/E/f.md", sha256: "1" }]));
    expect(m.categorias[0].proyectos[0].etapas[0].archivos[0].presencia).toBe("ambos");
  });

  it("marca «difiere» cuando el sha256 no coincide (dos variaciones)", () => {
    const m = fusionarManifiestos(manifiesto([{ ruta: "A/P/E/f.md", sha256: "1" }]), manifiesto([{ ruta: "A/P/E/f.md", sha256: "2" }]));
    expect(m.categorias[0].proyectos[0].etapas[0].archivos[0].presencia).toBe("difiere");
  });

  it("distingue «maggabox» y «drive» cuando solo está en un lado", () => {
    const soloNodo = fusionarManifiestos(manifiesto([{ ruta: "A/P/E/n.md" }]), null);
    const soloDrive = fusionarManifiestos(null, manifiesto([{ ruta: "A/P/E/d.md" }]));
    expect(soloNodo.categorias[0].proyectos[0].etapas[0].archivos[0].presencia).toBe("maggabox");
    expect(soloDrive.categorias[0].proyectos[0].etapas[0].archivos[0].presencia).toBe("drive");
  });
});

describe("avisos honestos", () => {
  it("dice qué falta cuando no hay nodo ni Drive; nunca finge una lista vacía", () => {
    const avisos = avisosDeEstado({ nodoEnLinea: false, driveConectado: false });
    expect(avisos.some((a) => /fuera de línea/i.test(a))).toBe(true);
    expect(avisos.some((a) => /Drive/i.test(a))).toBe(true);
    expect(avisos.some((a) => /no hay forma de leer/i.test(a))).toBe(true);
  });

  it("sin avisos cuando ambos medios están vivos", () => {
    expect(avisosDeEstado({ nodoEnLinea: true, driveConectado: true })).toEqual([]);
  });
});
